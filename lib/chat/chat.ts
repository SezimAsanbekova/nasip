import "server-only";

import { createHash } from "node:crypto";
import { banUser } from "@/lib/admin/sanctions";
import { ageFrom } from "@/lib/cabinet";
import { Prisma } from "@/lib/generated/prisma/client";
import { checkMessage } from "@/lib/moderation/forbidden-words";
import { prisma } from "@/lib/prisma";
import { completesPhone, isFragment, stripContacts, stripNumbers } from "@/lib/moderation/contacts";
import { chatApprovers, waliWatches } from "@/lib/wali/wali";
import { getSettingNumber } from "@/lib/settings";
import { notifyMessage } from "@/lib/notifications/notify";

/**
 * Чат (ТЗ 3.10, 3.11). Открывается только при взаимной симпатии (активная пара).
 * Только текст и эмодзи, до 1000 символов, не больше 30 сообщений в минуту.
 * Каждое сообщение проверяется до доставки: словарь запрещённых слов (грубое — не доставляется,
 * автор блокируется на 3 суток; пограничное — задерживается до решения модератора),
 * контакты вырезаются. Языковая модель (второй этап проверки) пока не подключена.
 * Обновление — опросом раз в несколько секунд; WebSocket — следующим шагом.
 */

const MAX_LENGTH_DEFAULT = 1000;
const RATE_DEFAULT = { count: 30, windowSeconds: 60 };

/** Активная пара этих двоих (user_one_id < user_two_id). */
async function activeMatch(a: string, b: string) {
  const [userOneId, userTwoId] = [a, b].sort();
  return prisma.match.findFirst({ where: { userOneId, userTwoId, status: "active" }, select: { id: true, userOneId: true, userTwoId: true } });
}

/** Чат пары: создаётся при первом открытии. */
async function ensureChat(match: { id: string; userOneId: string; userTwoId: string }) {
  const existing = await prisma.chat.findUnique({ where: { matchId: match.id }, select: { id: true, status: true } });
  if (existing) return existing;
  // Режим «одобрение вали» (ТЗ 3.9): если у кого-то из пары он включён — чат закрыт до согласия вали
  const approvers = await chatApprovers([match.userOneId, match.userTwoId]);
  try {
    return await prisma.$transaction(async (tx) => {
      const chat = await tx.chat.create({
        data: {
          matchId: match.id,
          status: approvers.length ? "locked" : "open",
          openedAt: approvers.length ? null : new Date(),
          participants: { create: [{ userId: match.userOneId }, { userId: match.userTwoId }] },
        },
        select: { id: true, status: true },
      });
      for (const a of approvers) {
        await tx.waliApprovalRequest.create({ data: { relationshipId: a.id, type: "chat_open", matchId: match.id } });
        await tx.notification.create({
          data: { userId: a.waliUserId, notificationType: "wali_request", titleKey: "notifications.wali.request.title", bodyKey: "notifications.wali.request.body", data: { matchId: match.id, wardUserId: a.wardUserId } },
        });
      }
      return chat;
    });
  } catch (error) {
    // Второй участник открыл чат одновременно
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return prisma.chat.findUniqueOrThrow({ where: { matchId: match.id }, select: { id: true, status: true } });
    }
    throw error;
  }
}

/** Открыть (или создать) чат с человеком по ID его анкеты. null — пары нет. */
export async function openChatWith(userId: string, profileId: string) {
  const other = await prisma.profile.findUnique({ where: { id: profileId }, select: { userId: true } });
  if (!other) return null;
  const match = await activeMatch(userId, other.userId);
  if (!match) return null;
  return (await ensureChat(match)).id;
}

const OTHER_SELECT = {
  id: true,
  userId: true,
  firstName: true,
  genderId: true,
  isVerified: true,
  city: true,
  user: { select: { dateOfBirth: true, lastActiveAt: true, status: true } },
  photos: { where: { deletedAt: null, status: "approved" as const }, orderBy: [{ isPrimary: "desc" as const }, { sortOrder: "asc" as const }], take: 1, select: { id: true } },
};

/** Чат, в котором этот человек — участник; вместе с собеседником. */
export async function getChat(userId: string, chatId: string) {
  const chat = await prisma.chat.findFirst({
    where: { id: chatId, participants: { some: { userId, leftAt: null } } },
    select: {
      id: true,
      status: true,
      match: { select: { status: true, userOneId: true, userTwoId: true } },
      participants: { select: { userId: true, lastReadSequence: true, typingUntil: true, wallpaper: true } },
    },
  });
  if (!chat) return null;
  const otherUserId = chat.match.userOneId === userId ? chat.match.userTwoId : chat.match.userOneId;
  const other = await prisma.profile.findUnique({ where: { userId: otherUserId }, select: OTHER_SELECT });
  if (!other) return null;
  const blockRows = await prisma.userBlock.findMany({ where: { OR: [{ blockerUserId: userId, blockedUserId: otherUserId }, { blockerUserId: otherUserId, blockedUserId: userId }] }, select: { blockerUserId: true } });
  const blocked = blockRows.length;
  return {
    id: chat.id,
    /** Чат ждёт одобрения вали */
    waitingWali: chat.status === "locked" && chat.match.status === "active",
    /** В чате присутствует вали (видит переписку) — плашка для обоих (ТЗ 3.10) */
    waliPresent: await waliWatches([userId, otherUserId]),
    /** Писать можно: чат открыт, пара активна, никто никого не заблокировал, собеседник не заблокирован модерацией */
    canWrite: chat.status === "open" && chat.match.status === "active" && !blocked && other.user.status === "active",
    closed: chat.status === "closed" || chat.match.status !== "active",
    /** Личная блокировка (ТЗ 3.13): я заблокировал(а) / меня заблокировали */
    blockedByMe: blockRows.some((b) => b.blockerUserId === userId),
    blockedByOther: blockRows.some((b) => b.blockerUserId === otherUserId),
    other: {
      profileId: other.id,
      userId: other.userId,
      firstName: other.firstName,
      age: ageFrom(other.user.dateOfBirth),
      city: other.city,
      isVerified: other.isVerified,
      photoId: other.photos[0]?.id ?? null,
      lastActiveAt: other.user.lastActiveAt,
    },
    /** До какого номера сообщения собеседник прочитал — для отметки «прочитано» */
    otherReadSequence: Number(chat.participants.find((p) => p.userId === otherUserId)?.lastReadSequence ?? 0),
    /** Мой фон переписки */
    wallpaper: chat.participants.find((p) => p.userId === userId)?.wallpaper ?? null,
    /** Собеседник сейчас печатает */
    otherTyping: (chat.participants.find((p) => p.userId === otherUserId)?.typingUntil?.getTime() ?? 0) > Date.now(),
  };
}

export type ChatView = NonNullable<Awaited<ReturnType<typeof getChat>>>;

export type ChatMessage = {
  id: string;
  seq: number;
  mine: boolean;
  body: string;
  /** approved — доставлено; flagged — задержано на проверку; blocked — не доставлено */
  status: "approved" | "flagged" | "blocked" | "pending";
  createdAt: string;
  /** system — служебное событие (например «изменил(а) фон чата»), body — код события */
  kind: "text" | "system";
};

/**
 * Сообщения чата. Собеседнику — только доставленные; автору — ещё и свои задержанные/недоставленные
 * (чтобы он видел, что произошло). after — номер последнего известного сообщения (для опроса).
 */
export async function listMessages(userId: string, chatId: string, after = 0, limit = 100): Promise<ChatMessage[]> {
  const rows = await prisma.message.findMany({
    where: {
      chatId,
      deletedAt: null,
      ...(after ? { sequenceNumber: { gt: BigInt(after) } } : {}),
      OR: [{ moderationStatus: "approved" }, { senderUserId: userId }],
    },
    orderBy: { sequenceNumber: after ? "asc" : "desc" },
    take: limit,
    select: { id: true, sequenceNumber: true, senderUserId: true, body: true, moderationStatus: true, createdAt: true, type: true },
  });
  const ordered = after ? rows : rows.reverse();
  return ordered.map((m) => ({
    id: m.id,
    seq: Number(m.sequenceNumber),
    mine: m.senderUserId === userId,
    body: m.body,
    status: m.moderationStatus,
    createdAt: m.createdAt.toISOString(),
    kind: m.type,
  }));
}

/** Прочитано до номера seq (не уменьшается). */
export async function markRead(userId: string, chatId: string, seq: number) {
  await prisma.chatParticipant.updateMany({
    where: { chatId, userId, lastReadSequence: { lt: BigInt(seq) } },
    data: { lastReadSequence: BigInt(seq) },
  });
}

export type SendError = "not_found" | "closed" | "empty" | "too_long" | "rate" | "blocked_gross";
export type SendResult =
  | { ok: true; message: ChatMessage; contactsRemoved: boolean; held: boolean }
  | { ok: false; error: SendError; message?: ChatMessage };

/** Число блокировок за нарушения в чате — для «2-я блокировка — 7 суток» (ТЗ 3.11) */
const chatBans = (userId: string) => prisma.userViolation.count({ where: { userId, detectedBy: "ai", entityType: "message", sanctionId: { not: null } } });

/** Сколько раз за сутки автор пытался передать контакты (вырезанные сообщения) */
const contactAttempts = (userId: string) =>
  prisma.messageModerationResult.count({
    where: { createdAt: { gte: new Date(Date.now() - 86_400_000) }, categories: { array_contains: ["contacts"] }, message: { senderUserId: userId } },
  });

export async function sendMessage(userId: string, chatId: string, rawBody: string, clientMessageId: string | null): Promise<SendResult> {
  const chat = await getChat(userId, chatId);
  if (!chat) return { ok: false, error: "not_found" };
  if (!chat.canWrite) return { ok: false, error: "closed" };

  const [maxLength, rate] = await Promise.all([
    getSettingNumber("message_max_length"),
    prisma.systemSetting.findUnique({ where: { settingKey: "message_rate_limit" }, select: { settingValue: true } }),
  ]);
  const limit = (rate?.settingValue as { count?: number; windowSeconds?: number } | null) ?? RATE_DEFAULT;

  let body = rawBody.replace(/\r\n/g, "\n").trim();
  if (!body) return { ok: false, error: "empty" };
  if (body.length > (maxLength ?? MAX_LENGTH_DEFAULT)) return { ok: false, error: "too_long" };

  // Повторная отправка того же сообщения (обрыв сети) — возвращаем уже сохранённое
  if (clientMessageId) {
    const dup = await prisma.message.findUnique({ where: { senderUserId_clientMessageId: { senderUserId: userId, clientMessageId } }, select: { id: true } });
    if (dup) {
      const [m] = await prisma.message.findMany({ where: { id: dup.id }, select: { id: true, sequenceNumber: true, body: true, moderationStatus: true, createdAt: true } });
      return { ok: true, message: { id: m.id, seq: Number(m.sequenceNumber), mine: true, body: m.body, status: m.moderationStatus, createdAt: m.createdAt.toISOString(), kind: "text" }, contactsRemoved: false, held: m.moderationStatus === "flagged" };
    }
  }

  // Антиспам: не больше N сообщений за окно
  const since = new Date(Date.now() - (limit.windowSeconds ?? 60) * 1000);
  if ((await prisma.message.count({ where: { senderUserId: userId, createdAt: { gte: since } } })) >= (limit.count ?? 30)) return { ok: false, error: "rate" };

  // Контакты вырезаем (ТЗ 3.11), автор получит предупреждение
  const stripped = stripContacts(body);
  let contactsRemoved = stripped.removed;
  body = stripped.text;
  // Номер по частям: «0555», потом «123456» — смотрим последние сообщения автора за 10 минут
  if (!contactsRemoved && isFragment(body)) {
    const recent = await prisma.message.findMany({
      where: { chatId, senderUserId: userId, type: "text", createdAt: { gte: new Date(Date.now() - 10 * 60_000) } },
      orderBy: { sequenceNumber: "desc" },
      take: 4,
      select: { body: true },
    });
    if (completesPhone(recent.map((m) => m.body).reverse(), body)) {
      body = stripNumbers(body);
      contactsRemoved = true;
    }
  }
  body = body || "…";

  const started = Date.now();
  const verdict = await checkMessage(body);
  // Третья попытка передать контакты за сутки — сообщение задерживается, решает модератор
  const contactRepeat = contactsRemoved && !verdict && (await contactAttempts(userId)) >= 2;
  const categories = [...(verdict?.categories ?? []), ...(contactsRemoved ? ["contacts"] : [])];
  const status = verdict?.severity === "gross" ? "blocked" : verdict?.severity === "borderline" || contactRepeat ? "flagged" : "approved";
  const bodyHash = createHash("sha256").update(body.toLowerCase().replace(/\s+/g, " ")).digest("hex");
  const previousBans = verdict?.severity === "gross" ? await chatBans(userId) : 0;

  const message = await prisma.$transaction(async (tx) => {
    // Номер сообщения в чате — атомарно
    const [{ seq }] = await tx.$queryRaw<{ seq: bigint }[]>`UPDATE chats SET last_sequence_number = last_sequence_number + 1, last_message_at = now() WHERE id = ${chatId}::uuid RETURNING last_sequence_number AS seq`;
    const created = await tx.message.create({
      data: { chatId, senderUserId: userId, sequenceNumber: seq, clientMessageId, body, bodyHash, moderationStatus: status },
      select: { id: true, sequenceNumber: true, body: true, moderationStatus: true, createdAt: true },
    });
    await tx.messageModerationResult.create({
      data: { messageId: created.id, source: "dictionary", verdict: status, categories, processingMs: Date.now() - started },
    });
    // Своё сообщение — прочитано автором; «печатает…» снимается
    await tx.chatParticipant.updateMany({ where: { chatId, userId }, data: { typingUntil: null } });
    await tx.chatParticipant.updateMany({ where: { chatId, userId, lastReadSequence: { lt: seq } }, data: { lastReadSequence: seq } });

    if (status === "flagged") {
      // Пограничный случай — модератору (вкладка «Сообщения»)
      await tx.moderationQueue.create({ data: { entityType: "message", entityId: created.id, source: contactRepeat ? "contacts_repeat" : "ai_flag", priority: "high", dueAt: new Date(Date.now() + 3600_000) } });
    }
    if (status === "blocked") {
      // Грубое нарушение: блокировка 3 суток, повторное — 7 суток; третье — решает модератор (ТЗ 3.11)
      if (previousBans >= 2) {
        await tx.moderationQueue.create({ data: { entityType: "message", entityId: created.id, source: "repeat_violation", priority: "urgent", dueAt: new Date(Date.now() + 3600_000) } });
        await tx.userViolation.create({ data: { userId, violationType: verdict!.categories[0] ?? "profanity", severity: 5, detectedBy: "ai", entityType: "message", entityId: created.id } });
      } else {
        const sanctionId = await banUser(tx, { userId, type: "temporary_ban", days: previousBans === 0 ? 3 : 7, reason: "Нарушение правил общения в чате", issuedById: null });
        await tx.userViolation.create({ data: { userId, sanctionId, violationType: verdict!.categories[0] ?? "profanity", severity: 4, detectedBy: "ai", entityType: "message", entityId: created.id } });
      }
    }
    return created;
  });

  const view: ChatMessage = { id: message.id, seq: Number(message.sequenceNumber), mine: true, body: message.body, status: message.moderationStatus, createdAt: message.createdAt.toISOString(), kind: "text" };
  if (status === "blocked") return { ok: false, error: "blocked_gross", message: view };
  // Собеседнику — уведомление (письмо/push; не чаще раза в 10 минут на чат)
  if (status === "approved") await notifyMessage(chat.other.userId, userId, chatId).catch(() => {});
  return { ok: true, message: view, contactsRemoved, held: status === "flagged" };
}

/** Список чатов: собеседник, последнее сообщение, непрочитанные. */
export async function listChats(userId: string) {
  const matches = await prisma.match.findMany({
    where: { status: "active", OR: [{ userOneId: userId }, { userTwoId: userId }] },
    orderBy: { matchedAt: "desc" },
    select: { id: true, userOneId: true, userTwoId: true, matchedAt: true, chat: { select: { id: true, lastMessageAt: true, participants: { where: { userId }, select: { lastReadSequence: true } } } } },
  });
  if (!matches.length) return [];
  const otherIds = matches.map((m) => (m.userOneId === userId ? m.userTwoId : m.userOneId));
  const profiles = await prisma.profile.findMany({ where: { userId: { in: otherIds } }, select: OTHER_SELECT });
  const byUser = new Map(profiles.map((p) => [p.userId, p]));

  const items = await Promise.all(
    matches.map(async (m) => {
      const otherId = m.userOneId === userId ? m.userTwoId : m.userOneId;
      const p = byUser.get(otherId);
      if (!p) return null;
      const chatId = m.chat?.id ?? null;
      const readSeq = m.chat?.participants[0]?.lastReadSequence ?? BigInt(0);
      const [last, unread] = chatId
        ? await Promise.all([
            prisma.message.findFirst({
              where: { chatId, deletedAt: null, OR: [{ moderationStatus: "approved" }, { senderUserId: userId }] },
              orderBy: { sequenceNumber: "desc" },
              select: { body: true, senderUserId: true, createdAt: true, type: true },
            }),
            prisma.message.count({ where: { chatId, deletedAt: null, moderationStatus: "approved", type: "text", senderUserId: { not: userId }, sequenceNumber: { gt: readSeq } } }),
          ])
        : [null, 0];
      return {
        profileId: p.id,
        chatId,
        firstName: p.firstName,
        age: ageFrom(p.user.dateOfBirth),
        photoId: p.photos[0]?.id ?? null,
        isVerified: p.isVerified,
        lastBody: last?.body ?? null,
        lastSystem: last?.type === "system",
        lastMine: last?.senderUserId === userId,
        at: last?.createdAt ?? m.matchedAt,
        unread,
      };
    }),
  );
  return items.filter((x): x is NonNullable<typeof x> => Boolean(x)).sort((a, b) => b.at.getTime() - a.at.getTime());
}

export async function unreadTotal(userId: string) {
  const parts = await prisma.chatParticipant.findMany({
    where: { userId, leftAt: null, chat: { status: "open", match: { status: "active" } } },
    select: { chatId: true, lastReadSequence: true },
  });
  if (!parts.length) return 0;
  const counts = await Promise.all(
    parts.map((p) => prisma.message.count({ where: { chatId: p.chatId, deletedAt: null, moderationStatus: "approved", type: "text", senderUserId: { not: userId }, sequenceNumber: { gt: p.lastReadSequence } } })),
  );
  return counts.reduce((a, b) => a + b, 0);
}

/**
 * Завершить знакомство (ТЗ 3.10: при отмене симпатии чат закрывается для обоих).
 * Пара закрывается, переписка остаётся только для чтения.
 */
export async function closeChat(userId: string, chatId: string) {
  const chat = await prisma.chat.findFirst({ where: { id: chatId, participants: { some: { userId } } }, select: { id: true, matchId: true } });
  if (!chat) return { ok: false };
  const now = new Date();
  await prisma.$transaction([
    prisma.match.update({ where: { id: chat.matchId }, data: { status: "closed", closedAt: now, closedById: userId, closeReason: "user_closed" } }),
    prisma.chat.update({ where: { id: chat.id }, data: { status: "closed", closedAt: now } }),
  ]);
  return { ok: true };
}

/** «Печатает…» (как в мессенджерах): отметка живёт несколько секунд, клиент обновляет её, пока человек набирает. */
export async function setTyping(userId: string, chatId: string, typing: boolean) {
  await prisma.chatParticipant.updateMany({
    where: { chatId, userId, leftAt: null },
    data: { typingUntil: typing ? new Date(Date.now() + 6000) : null },
  });
}

/** Фон переписки — свой у каждого участника. */
/**
 * Фон переписки. forBoth — сразу у обоих: в переписке появляется служебное сообщение
 * «… изменил(а) фон чата», и собеседник может убрать его у себя.
 */
export async function setWallpaper(userId: string, chatId: string, wallpaper: string, forBoth: boolean) {
  if (!forBoth) {
    await prisma.chatParticipant.updateMany({ where: { chatId, userId }, data: { wallpaper } });
    return;
  }
  await prisma.$transaction(async (tx) => {
    await tx.chatParticipant.updateMany({ where: { chatId, leftAt: null }, data: { wallpaper } });
    const [{ seq }] = await tx.$queryRaw<{ seq: bigint }[]>`UPDATE chats SET last_sequence_number = last_sequence_number + 1, last_message_at = now() WHERE id = ${chatId}::uuid RETURNING last_sequence_number AS seq`;
    await tx.message.create({ data: { chatId, senderUserId: userId, sequenceNumber: seq, type: "system", body: `wallpaper:${wallpaper}`, moderationStatus: "approved" } });
  });
}

/**
 * Последнее непрочитанное входящее сообщение — для звука и всплывающей плашки на сайте.
 * Текст обрезан; заблокированные модерацией и служебные сообщения не попадают.
 */
export async function latestIncoming(userId: string) {
  const m = await prisma.message.findFirst({
    where: { senderUserId: { not: userId }, type: "text", moderationStatus: "approved", deletedAt: null, chat: { status: "open", participants: { some: { userId, leftAt: null } } } },
    orderBy: { createdAt: "desc" },
    select: { id: true, chatId: true, body: true, sequenceNumber: true, senderUserId: true, chat: { select: { participants: { where: { userId }, select: { lastReadSequence: true } } } } },
  });
  if (!m || m.sequenceNumber <= (m.chat.participants[0]?.lastReadSequence ?? BigInt(0))) return null;
  const sender = await prisma.profile.findUnique({ where: { userId: m.senderUserId! }, select: { firstName: true, photos: { where: { deletedAt: null, status: "approved" }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1, select: { id: true } } } });
  return { id: m.id, chatId: m.chatId, name: sender?.firstName ?? "", photoId: sender?.photos[0]?.id ?? null, text: m.body.length > 90 ? `${m.body.slice(0, 90)}…` : m.body };
}
