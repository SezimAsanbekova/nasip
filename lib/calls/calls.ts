import "server-only";
import { randomUUID } from "node:crypto";
import type { CallEndReason, VideoCallStatus } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getSettingNumber } from "@/lib/settings";
import { notify } from "@/lib/notifications/notify";
import { callPrice, captureCallHold, EARLY_DROP_REFUND_SECONDS, holdForCall, refundCall, releaseCallHold } from "@/lib/wallet/wallet";
import { closeRoom, createRoom, joinToken, livekitConfigured, livekitUrl, roomIdentities } from "./livekit";

/**
 * Видеозвонки (ТЗ 3.12, раздел 4). Пока бесплатно: цена 0, без резерва на балансе.
 * Всё решает сервер: кто может звонить, лимиты, ожидание ответа, длительность, переподключение.
 * Клиенты лишь опрашивают состояние — каждый опрос продвигает звонок по шагам (refreshCall),
 * поэтому закрытая вкладка не останавливает серверный таймер.
 */

export type CallError = "balance" | "rules" | "unavailable" | "notAllowed" | "busy" | "otherBusy" | "dailyLimit" | "otherDailyLimit" | "partnerLimit" | "noWali" | "otherNoWali";

const ACTIVE: VideoCallStatus[] = ["initiated", "ringing", "connected"];
/** Сколько ждать вали, если звонок «только при вали» */
const WALI_WAIT_SECONDS = 120;

async function limits() {
  const [daily, perPartner, duration, wait, reconnect] = await Promise.all([
    getSettingNumber("daily_video_calls_limit"),
    getSettingNumber("video_call_per_partner_daily_limit"),
    getSettingNumber("video_call_duration_seconds"),
    getSettingNumber("video_call_wait_seconds"),
    getSettingNumber("video_call_reconnect_seconds"),
  ]);
  return { daily: daily ?? 5, perPartner: perPartner ?? 1, duration: duration ?? 300, wait: wait ?? 30, reconnect: reconnect ?? 60 };
}

/** Сутки по Бишкеку (UTC+6): звонок в 23:58 считается в день начала. */
function bishkekDate(at = new Date()) {
  const d = new Date(at.getTime() + 6 * 3600_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Активные вали пользователя, которым разрешено видеть переписку (они же могут войти в звонок). */
async function waliIdsOf(userId: string) {
  const rels = await prisma.waliRelationship.findMany({
    where: { wardUserId: userId, status: "active", permissions: { some: { permission: "view_chat", isGranted: true } } },
    select: { waliUserId: true },
  });
  return rels.map((r) => r.waliUserId);
}

/** Сколько разных собеседников уже было сегодня (засчитываются только состоявшиеся звонки). */
export async function callsToday(userId: string) {
  const { daily } = await limits();
  const used = await prisma.videoCallDailyPartner.count({ where: { userId, usageDate: bishkekDate() } });
  return { used, limit: daily, left: Math.max(0, daily - used) };
}

export async function hasAcceptedRules(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { callRulesAcceptedAt: true } });
  return Boolean(u?.callRulesAcceptedAt);
}

export async function acceptRules(userId: string) {
  await prisma.user.update({ where: { id: userId }, data: { callRulesAcceptedAt: new Date() } });
}

export async function setWaliOnly(userId: string, on: boolean) {
  await prisma.user.update({ where: { id: userId }, data: { callsWithWaliOnly: on } });
}

/** Звонить можно только внутри открытого чата взаимной симпатии, оба активны и не заблокировали друг друга. */
async function chatPair(userId: string, chatId: string) {
  const chat = await prisma.chat.findFirst({
    where: { id: chatId, status: "open", participants: { some: { userId, leftAt: null } }, match: { status: "active" } },
    select: { matchId: true, match: { select: { userOneId: true, userTwoId: true } } },
  });
  if (!chat) return null;
  const otherId = chat.match.userOneId === userId ? chat.match.userTwoId : chat.match.userOneId;
  const [users, blocks] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: [userId, otherId] } }, select: { id: true, status: true, callsWithWaliOnly: true } }),
    prisma.userBlock.count({ where: { OR: [{ blockerUserId: userId, blockedUserId: otherId }, { blockerUserId: otherId, blockedUserId: userId }] } }),
  ]);
  if (blocks || users.length !== 2 || users.some((u) => u.status !== "active")) return null;
  return { matchId: chat.matchId, otherId, waliOnly: new Map(users.map((u) => [u.id, u.callsWithWaliOnly])) };
}

/** Позвонить собеседнику из чата. */
export async function startCall(userId: string, chatId: string): Promise<{ ok: true; callId: string } | { ok: false; error: CallError }> {
  if (!livekitConfigured()) return { ok: false, error: "unavailable" };
  if (!(await hasAcceptedRules(userId))) return { ok: false, error: "rules" };
  const pair = await chatPair(userId, chatId);
  if (!pair) return { ok: false, error: "notAllowed" };
  const { otherId } = pair;

  // Зависшие звонки обоих сначала доводим до конца
  const open = await prisma.videoCall.findMany({ where: { status: { in: ACTIVE }, OR: [{ initiatorUserId: { in: [userId, otherId] } }, { receiverUserId: { in: [userId, otherId] } }] }, select: { id: true } });
  for (const c of open) await refreshCall(c.id);
  const busy = await prisma.videoCall.findMany({ where: { status: { in: ACTIVE }, OR: [{ initiatorUserId: { in: [userId, otherId] } }, { receiverUserId: { in: [userId, otherId] } }] }, select: { initiatorUserId: true, receiverUserId: true } });
  if (busy.some((c) => c.initiatorUserId === userId || c.receiverUserId === userId)) return { ok: false, error: "busy" };
  if (busy.length) return { ok: false, error: "otherBusy" };

  // Лимиты (окончательно — атомарно в момент соединения)
  const L = await limits();
  const today = bishkekDate();
  const [mine, theirs, samePartner] = await Promise.all([
    prisma.videoCallDailyPartner.count({ where: { userId, usageDate: today } }),
    prisma.videoCallDailyPartner.count({ where: { userId: otherId, usageDate: today } }),
    prisma.videoCall.count({ where: { matchId: pair.matchId, usageDate: today, connectedAt: { not: null } } }),
  ]);
  if (samePartner >= L.perPartner) return { ok: false, error: "partnerLimit" };
  if (mine >= L.daily) return { ok: false, error: "dailyLimit" };
  if (theirs >= L.daily) return { ok: false, error: "otherDailyLimit" };

  // «Только при вали»: у того, кто этого требует, должен быть вали с доступом к переписке
  if (pair.waliOnly.get(userId) && !(await waliIdsOf(userId)).length) return { ok: false, error: "noWali" };
  if (pair.waliOnly.get(otherId) && !(await waliIdsOf(otherId)).length) return { ok: false, error: "otherNoWali" };

  const roomName = `call_${randomUUID()}`;
  try {
    await createRoom(roomName);
  } catch {
    return { ok: false, error: "unavailable" };
  }
  const now = new Date();
  // Платит тот, кто звонит: 200 сом резервируются на время ожидания ответа (ТЗ 3.16)
  const price = await callPrice();
  const holdUntil = new Date(now.getTime() + (L.wait + WALI_WAIT_SECONDS + 60) * 1000);
  const callId = await prisma.$transaction(async (tx) => {
    const call = await tx.videoCall.create({
      data: {
        matchId: pair.matchId,
        initiatorUserId: userId,
        receiverUserId: otherId,
        status: "ringing",
        roomName,
        priceAmount: price,
        usageDate: today,
        ringingStartedAt: now,
        participants: { create: [{ userId, role: "initiator", joinedAt: now }, { userId: otherId, role: "receiver" }] },
      },
      select: { id: true },
    });
    if (price > BigInt(0) && !(await holdForCall(tx, userId, call.id, price, holdUntil))) throw new Error("balance");
    return call.id;
  }).catch((e: Error) => (e.message === "balance" ? null : Promise.reject(e)));
  if (!callId) {
    await closeRoom(roomName);
    return { ok: false, error: "balance" };
  }
  // Push «звонит по видео» — если вкладка с сайтом закрыта или свёрнута
  await notify(prisma, otherId, "call_incoming", { callId, fromUserId: userId }, { read: true }).catch(() => {});
  return { ok: true, callId };
}

type Party = { role: "initiator" | "receiver" | "wali"; wardId?: string };

/** Кем этот человек приходится звонку (или null — не его звонок). */
async function partyOf(userId: string, call: { initiatorUserId: string; receiverUserId: string }): Promise<Party | null> {
  if (call.initiatorUserId === userId) return { role: "initiator" };
  if (call.receiverUserId === userId) return { role: "receiver" };
  const rel = await prisma.waliRelationship.findFirst({
    where: { waliUserId: userId, status: "active", wardUserId: { in: [call.initiatorUserId, call.receiverUserId] }, permissions: { some: { permission: "view_chat", isGranted: true } } },
    select: { wardUserId: true },
  });
  return rel ? { role: "wali", wardId: rel.wardUserId } : null;
}

/** Ответить на звонок. */
export async function acceptCall(userId: string, callId: string) {
  await refreshCall(callId);
  const done = await prisma.videoCallParticipant.updateMany({
    where: { callId, userId, role: "receiver", joinedAt: null, call: { status: "ringing" } },
    data: { joinedAt: new Date() },
  });
  return done.count === 1;
}

/** Отклонить входящий / отменить исходящий / положить трубку. */
export async function hangUp(userId: string, callId: string) {
  const call = await prisma.videoCall.findUnique({ where: { id: callId }, select: { initiatorUserId: true, receiverUserId: true, status: true, connectedAt: true } });
  if (!call || !ACTIVE.includes(call.status)) return;
  const party = await partyOf(userId, call);
  if (!party) return;
  if (party.role === "wali") {
    // Вали просто выходит; звонок продолжается
    await prisma.videoCallParticipant.updateMany({ where: { callId, userId }, data: { leftAt: new Date() } });
    return;
  }
  if (call.connectedAt) await endCall(callId, "completed", "completed", userId);
  else if (party.role === "receiver") await endCall(callId, "declined", "declined", userId);
  else await endCall(callId, "cancelled", "cancelled", userId);
}

/** Пожаловаться во время звонка: звонок сразу завершается, жалоба — с высоким приоритетом (ТЗ 3.12). */
export async function reportDuringCall(userId: string, callId: string) {
  const call = await prisma.videoCall.findUnique({ where: { id: callId }, select: { initiatorUserId: true, receiverUserId: true, status: true } });
  if (!call) return false;
  if (call.initiatorUserId !== userId && call.receiverUserId !== userId) return false;
  const reportedUserId = call.initiatorUserId === userId ? call.receiverUserId : call.initiatorUserId;
  if (ACTIVE.includes(call.status)) await endCall(callId, "completed", "emergency_report", userId);
  await prisma.userReport.create({
    data: { reporterUserId: userId, reportedUserId, reason: "inappropriate_content", priority: "urgent", isEmergency: true, contextType: "video_call", contextId: callId, videoCallId: callId },
  });
  return true;
}

/** Токен входа в комнату — только своему звонку, пока он идёт. */
export async function callToken(userId: string, callId: string) {
  const call = await prisma.videoCall.findUnique({
    where: { id: callId },
    select: { roomName: true, status: true, initiatorUserId: true, receiverUserId: true, participants: { select: { userId: true, joinedAt: true } } },
  });
  if (!call || !ACTIVE.includes(call.status)) return null;
  const party = await partyOf(userId, call);
  if (!party) return null;
  if (party.role === "receiver" && !call.participants.find((p) => p.userId === userId)?.joinedAt) return null;
  if (party.role === "wali") {
    // Вали входит, когда собеседник уже ответил
    if (!call.participants.find((p) => p.userId === call.receiverUserId)?.joinedAt) return null;
    await prisma.videoCallParticipant.upsert({ where: { callId_userId: { callId, userId } }, create: { callId, userId, role: "wali", joinedAt: new Date() }, update: { joinedAt: new Date(), leftAt: null } });
    await prisma.waliAccessLog.create({ data: { relationship: { connect: { id: (await prisma.waliRelationship.findFirstOrThrow({ where: { waliUserId: userId, wardUserId: party.wardId!, status: "active" }, select: { id: true } })).id } }, action: "join_call", entityType: "video_call", entityId: callId } });
  }
  const L = await limits();
  const name = (await prisma.profile.findUnique({ where: { userId }, select: { firstName: true } }))?.firstName ?? (await prisma.user.findUnique({ where: { id: userId }, select: { waliName: true } }))?.waliName ?? "";
  const token = await joinToken(call.roomName, userId, name, L.duration + L.reconnect + L.wait + WALI_WAIT_SECONDS);
  return { url: livekitUrl(), token, role: party.role };
}

/**
 * Соединение: статус «соединён», лимиты обоих и списание резерва — одной транзакцией БД (ТЗ 3.16, раздел 4).
 * Шестой звонок за сутки не пройдёт; повторный опрос в ту же секунду ничего не посчитает дважды.
 */
async function connectCall(callId: string, a: string, b: string, date: Date): Promise<"connected" | "already" | "limit"> {
  const L = await limits();
  try {
    return await prisma.$transaction(async (tx) => {
      const moved = await tx.$executeRaw`UPDATE video_calls SET status = 'connected', connected_at = now(), last_full_at = now() WHERE id = ${callId}::uuid AND status = 'ringing' AND connected_at IS NULL`;
      if (moved === 0) return "already" as const;
      for (const [user, partner] of [
        [a, b],
        [b, a],
      ]) {
        const inserted = await tx.$executeRaw`INSERT INTO video_call_daily_partners (id, user_id, partner_user_id, usage_date, first_call_id) VALUES (gen_random_uuid(), ${user}::uuid, ${partner}::uuid, ${date}::date, ${callId}::uuid) ON CONFLICT (user_id, partner_user_id, usage_date) DO NOTHING`;
        if (inserted === 0 && L.perPartner <= 1) throw new Error("limit");
        const counted = inserted
          ? await tx.$executeRaw`INSERT INTO video_call_daily_usage (id, user_id, usage_date, distinct_partners_count, calls_count, updated_at) VALUES (gen_random_uuid(), ${user}::uuid, ${date}::date, 1, 1, now()) ON CONFLICT (user_id, usage_date) DO UPDATE SET distinct_partners_count = video_call_daily_usage.distinct_partners_count + 1, calls_count = video_call_daily_usage.calls_count + 1, updated_at = now() WHERE video_call_daily_usage.distinct_partners_count < ${L.daily}`
          : await tx.$executeRaw`UPDATE video_call_daily_usage SET calls_count = calls_count + 1, updated_at = now() WHERE user_id = ${user}::uuid AND usage_date = ${date}::date`;
        if (counted === 0) throw new Error("limit");
      }
      // Собеседник ответил — резерв списывается
      await captureCallHold(tx, callId);
      return "connected" as const;
    });
  } catch (e) {
    if ((e as Error).message === "limit") return "limit";
    throw e;
  }
}

/** Завершить звонок: статус, длительность, комната закрыта, отметка в переписке. */
async function endCall(callId: string, status: VideoCallStatus, reason: CallEndReason, endedById?: string) {
  const now = new Date();
  const call = await prisma.videoCall.findUnique({ where: { id: callId }, select: { connectedAt: true, lastFullAt: true, roomName: true, matchId: true, initiatorUserId: true, receiverUserId: true } });
  if (!call) return;
  const L = await limits();
  const duration = call.connectedAt ? Math.min(L.duration, Math.max(0, Math.round((now.getTime() - call.connectedAt.getTime()) / 1000))) : null;
  const done = await prisma.videoCall.updateMany({
    where: { id: callId, status: { in: ACTIVE } },
    data: { status, endReason: reason, endedAt: now, durationSeconds: duration, endedById: endedById ?? null },
  });
  if (done.count !== 1) return;
  await prisma.videoCallParticipant.updateMany({ where: { callId, leftAt: null, joinedAt: { not: null } }, data: { leftAt: now } });
  await closeRoom(call.roomName);
  // Деньги: не соединились — резерв возвращается; обрыв связи в первые 30 секунд — возврат (ТЗ 3.16)
  if (!call.connectedAt) await releaseCallHold(callId);
  else if (reason === "network_error") {
    // Сколько успели поговорить до обрыва (окно переподключения сюда не входит)
    const talked = ((call.lastFullAt ?? call.connectedAt).getTime() - call.connectedAt.getTime()) / 1000;
    if (talked < EARLY_DROP_REFUND_SECONDS) await refundCall(callId, "Возврат: звонок оборвался в первые 30 секунд");
  }
  // Служебная отметка в переписке: «Видеозвонок · 3:12» / «Пропущенный звонок»
  const chat = await prisma.chat.findUnique({ where: { matchId: call.matchId }, select: { id: true } });
  if (status === "missed") await notify(prisma, call.receiverUserId, "call_missed", { chatId: chat?.id ?? null, fromUserId: call.initiatorUserId }).catch(() => {});
  if (chat) {
    await prisma.$transaction(async (tx) => {
      const [{ seq }] = await tx.$queryRaw<{ seq: bigint }[]>`UPDATE chats SET last_sequence_number = last_sequence_number + 1, last_message_at = now() WHERE id = ${chat.id}::uuid RETURNING last_sequence_number AS seq`;
      await tx.message.create({ data: { chatId: chat.id, senderUserId: call.initiatorUserId, sequenceNumber: seq, type: "system", body: `call:${status}:${duration ?? 0}`, moderationStatus: "approved" } });
    });
  }
}

/**
 * Продвинуть звонок по шагам: нет ответа 30 с → пропущен; все в комнате → соединён (лимиты);
 * 5 минут → сервер закрывает комнату; обрыв дольше 60 с → завершён; блокировка → завершён.
 */
export async function refreshCall(callId: string) {
  const call = await prisma.videoCall.findUnique({
    where: { id: callId },
    select: {
      id: true,
      status: true,
      roomName: true,
      usageDate: true,
      initiatorUserId: true,
      receiverUserId: true,
      ringingStartedAt: true,
      connectedAt: true,
      lastFullAt: true,
      initiator: { select: { status: true, callsWithWaliOnly: true } },
      receiver: { select: { status: true, callsWithWaliOnly: true } },
      participants: { select: { userId: true, role: true, joinedAt: true } },
    },
  });
  if (!call || !ACTIVE.includes(call.status)) return;
  const L = await limits();
  const now = Date.now();
  const started = (call.ringingStartedAt ?? new Date()).getTime();

  // Блокировка во время звонка сразу его завершает (ТЗ 4)
  if (call.initiator.status !== "active" || call.receiver.status !== "active") return endCall(call.id, call.connectedAt ? "completed" : "failed", "moderation");

  if (call.connectedAt) {
    if (now >= call.connectedAt.getTime() + L.duration * 1000) return endCall(call.id, "completed", "duration_limit");
    const ids = await roomIdentities(call.roomName);
    if (ids === null) return;
    const both = ids.includes(call.initiatorUserId) && ids.includes(call.receiverUserId);
    if (both) {
      if (!call.lastFullAt || now - call.lastFullAt.getTime() > 5000) await prisma.videoCall.update({ where: { id: call.id }, data: { lastFullAt: new Date() } });
    } else if (now - (call.lastFullAt ?? call.connectedAt).getTime() > L.reconnect * 1000) {
      return endCall(call.id, "completed", "network_error");
    }
    return;
  }

  const accepted = Boolean(call.participants.find((p) => p.role === "receiver")?.joinedAt);
  if (!accepted) {
    if (now - started > L.wait * 1000) return endCall(call.id, "missed", "timeout");
    return;
  }

  // Ответили — ждём, пока оба (и вали, если нужно) окажутся в комнате
  const ids = await roomIdentities(call.roomName);
  if (ids === null) return;
  const need = [call.initiatorUserId, call.receiverUserId];
  let wardsNeedingWali: string[] = [];
  if (call.initiator.callsWithWaliOnly) wardsNeedingWali.push(call.initiatorUserId);
  if (call.receiver.callsWithWaliOnly) wardsNeedingWali.push(call.receiverUserId);
  if (wardsNeedingWali.length) {
    const present = await Promise.all(wardsNeedingWali.map(async (w) => (await waliIdsOf(w)).some((id) => ids.includes(id))));
    wardsNeedingWali = wardsNeedingWali.filter((_, i) => !present[i]);
  }
  const allIn = need.every((id) => ids.includes(id)) && wardsNeedingWali.length === 0;
  if (allIn) {
    const result = await connectCall(call.id, call.initiatorUserId, call.receiverUserId, call.usageDate);
    if (result === "limit") return endCall(call.id, "failed", "cancelled");
    // Страховка на случай, если никто не опрашивает: сервер сам закроет комнату в 5:00
    if (result === "connected") setTimeout(() => void refreshCall(call.id), L.duration * 1000 + 500).unref?.();
    return;
  }
  const extra = call.initiator.callsWithWaliOnly || call.receiver.callsWithWaliOnly ? WALI_WAIT_SECONDS : L.wait;
  if (now - started > (L.wait + extra) * 1000) return endCall(call.id, "failed", "network_error");
}

/** Личная блокировка или удаление аккаунта: идущие звонки между ними сразу завершаются. */
export async function endCallsBetween(a: string, b?: string) {
  const calls = await prisma.videoCall.findMany({
    where: { status: { in: ACTIVE }, OR: b ? [{ initiatorUserId: a, receiverUserId: b }, { initiatorUserId: b, receiverUserId: a }] : [{ initiatorUserId: a }, { receiverUserId: a }] },
    select: { id: true, connectedAt: true },
  });
  for (const c of calls) await endCall(c.id, c.connectedAt ? "completed" : "cancelled", "moderation");
}

/** Состояние звонка для экрана звонка. */
export async function callState(userId: string, callId: string) {
  await refreshCall(callId);
  const call = await prisma.videoCall.findUnique({
    where: { id: callId },
    select: {
      id: true,
      status: true,
      endReason: true,
      connectedAt: true,
      durationSeconds: true,
      initiatorUserId: true,
      receiverUserId: true,
      ringingStartedAt: true,
      matchId: true,
      priceAmount: true,
      hold: { select: { status: true } },
      initiator: { select: { callsWithWaliOnly: true } },
      receiver: { select: { callsWithWaliOnly: true } },
      participants: { select: { userId: true, role: true, joinedAt: true } },
    },
  });
  if (!call) return null;
  const party = await partyOf(userId, call);
  if (!party) return null;
  const L = await limits();
  const [chat, profiles] = await Promise.all([
    prisma.chat.findUnique({ where: { matchId: call.matchId }, select: { id: true } }),
    prisma.profile.findMany({ where: { userId: { in: [call.initiatorUserId, call.receiverUserId] } }, select: { userId: true, firstName: true, photos: { where: { deletedAt: null, status: "approved" }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1, select: { id: true } } } }),
  ]);
  const person = (id: string) => {
    const p = profiles.find((x) => x.userId === id);
    return { id, name: p?.firstName ?? "", photoId: p?.photos[0]?.id ?? null };
  };
  return {
    id: call.id,
    role: party.role,
    status: call.status,
    endReason: call.endReason,
    accepted: Boolean(call.participants.find((p) => p.role === "receiver")?.joinedAt),
    /** Конец звонка по часам сервера (мс) — таймер у всех одинаковый */
    endsAt: call.connectedAt ? call.connectedAt.getTime() + L.duration * 1000 : null,
    ringUntil: (call.ringingStartedAt?.getTime() ?? 0) + L.wait * 1000,
    durationSeconds: call.durationSeconds,
    waliRequired: call.initiator.callsWithWaliOnly || call.receiver.callsWithWaliOnly,
    chatId: chat?.id ?? null,
    initiator: person(call.initiatorUserId),
    receiver: person(call.receiverUserId),
    me: userId,
    /** Цена (сом) и что стало с деньгами — только для звонящего */
    price: party.role === "initiator" ? Number(call.priceAmount) / 100 : 0,
    money:
      party.role !== "initiator" || !call.hold
        ? null
        : (await prisma.walletTransaction.count({ where: { videoCallId: call.id, type: "refund" } }))
          ? ("refunded" as const)
          : call.hold.status === "captured"
            ? ("charged" as const)
            : call.hold.status === "released"
              ? ("released" as const)
              : null,
    serverNow: Date.now(),
  };
}

export type CallState = NonNullable<Awaited<ReturnType<typeof callState>>>;

/** Для значка в кабинете: входящий звонок, мой идущий звонок; вали — звонки подопечных. */
export async function myCalls(userId: string) {
  const L = await limits();
  const mine = await prisma.videoCall.findMany({
    where: { status: { in: ACTIVE }, OR: [{ initiatorUserId: userId }, { receiverUserId: userId }] },
    select: { id: true },
  });
  for (const c of mine) await refreshCall(c.id);

  const wardIds = (await prisma.waliRelationship.findMany({ where: { waliUserId: userId, status: "active", permissions: { some: { permission: "view_chat", isGranted: true } } }, select: { wardUserId: true } })).map((r) => r.wardUserId);
  const calls = await prisma.videoCall.findMany({
    where: { status: { in: ACTIVE }, OR: [{ initiatorUserId: userId }, { receiverUserId: userId }, ...(wardIds.length ? [{ initiatorUserId: { in: wardIds } }, { receiverUserId: { in: wardIds } }] : [])] },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true, initiatorUserId: true, receiverUserId: true, ringingStartedAt: true, participants: { select: { userId: true, role: true, joinedAt: true, leftAt: true } } },
  });
  if (wardIds.length) for (const c of calls.filter((c) => c.initiatorUserId !== userId && c.receiverUserId !== userId)) await refreshCall(c.id);

  const names = async (ids: string[]) => new Map((await prisma.profile.findMany({ where: { userId: { in: ids } }, select: { userId: true, firstName: true, photos: { where: { deletedAt: null, status: "approved" }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1, select: { id: true } } } })).map((p) => [p.userId, p]));
  const people = await names(calls.flatMap((c) => [c.initiatorUserId, c.receiverUserId]));

  const incoming = calls.find((c) => c.receiverUserId === userId && c.status === "ringing" && !c.participants.find((p) => p.role === "receiver")?.joinedAt && (c.ringingStartedAt?.getTime() ?? 0) + L.wait * 1000 > Date.now());
  const active = calls.find((c) => (c.initiatorUserId === userId || (c.receiverUserId === userId && c.participants.find((p) => p.role === "receiver")?.joinedAt)) && c.status !== "initiated");
  const wardCalls = calls.filter((c) => c.initiatorUserId !== userId && c.receiverUserId !== userId && c.participants.find((p) => p.role === "receiver")?.joinedAt);

  return {
    incoming: incoming ? { id: incoming.id, name: people.get(incoming.initiatorUserId)?.firstName ?? "", photoId: people.get(incoming.initiatorUserId)?.photos[0]?.id ?? null } : null,
    active: active ? { id: active.id, name: people.get(active.initiatorUserId === userId ? active.receiverUserId : active.initiatorUserId)?.firstName ?? "" } : null,
    /** Вали: подопечный в звонке — можно присоединиться */
    ward: wardCalls.map((c) => {
      const wardId = wardIds.includes(c.initiatorUserId) ? c.initiatorUserId : c.receiverUserId;
      const otherId = wardId === c.initiatorUserId ? c.receiverUserId : c.initiatorUserId;
      const inCall = c.participants.some((p) => p.userId === userId && p.joinedAt && !p.leftAt);
      return { id: c.id, ward: people.get(wardId)?.firstName ?? "", other: people.get(otherId)?.firstName ?? "", joined: inCall };
    }),
  };
}
