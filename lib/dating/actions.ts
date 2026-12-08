import "server-only";

import { Prisma, type ReportReason } from "@/lib/generated/prisma/client";
import { hasForbiddenWords } from "@/lib/moderation/forbidden-words";
import { prisma } from "@/lib/prisma";
import { stripContacts } from "@/lib/profile/fields";
import { getSettingNumber } from "@/lib/settings";
import { openChatWith } from "@/lib/chat/chat";
import { getViewer, visibleTo } from "./candidates";

/** Действия с кандидатом (ТЗ 3.8, 3.9, 3.13). Каждое проверяет, что кандидат виден этому человеку. */

const MESSAGE_MAX = 300;

/** Начало суток по Бишкеку (UTC+6) — лимиты сбрасываются в 00:00 (ТЗ 4). */
function bishkekDayStart() {
  const shifted = new Date(Date.now() + 6 * 3600_000);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - 6 * 3600_000);
}

/** Кандидат по ID анкеты, если зритель может его видеть. */
async function target(userId: string, profileId: string) {
  const viewer = await getViewer(userId);
  if (!viewer?.canBrowse) return null;
  const profile = await prisma.profile.findFirst({
    where: { AND: [{ id: profileId }, visibleTo({ id: viewer.id, userId, genderId: viewer.genderId })] },
    select: { userId: true, firstName: true },
  });
  return profile ? { viewer, ...profile } : null;
}

export type InterestResult =
  | { ok: true; status: "sent" | "matched" }
  | { ok: false; error: "not_found" | "already" | "cooldown" | "limit" | "message_blocked" | "too_long" };

/**
 * «Проявить интерес» (ТЗ 3.9): до N в сутки, с текстом до 300 символов. Если человек уже
 * проявил интерес ко мне — это взаимная симпатия: создаётся пара (match), откроется чат.
 */
export async function sendInterest(userId: string, profileId: string, rawMessage: string): Promise<InterestResult> {
  const t = await target(userId, profileId);
  if (!t) return { ok: false, error: "not_found" };
  const receiverUserId = t.userId;

  let message: string | null = rawMessage.trim() || null;
  if (message && message.length > MESSAGE_MAX) return { ok: false, error: "too_long" };
  if (message) {
    message = stripContacts(message).text || null;
    if (message && (await hasForbiddenWords(message))) return { ok: false, error: "message_blocked" };
  }

  const [limit, expirationDays] = await Promise.all([getSettingNumber("daily_likes_limit"), getSettingNumber("like_expiration_days")]);
  // Ответ взаимностью на чужой интерес лимитом не ограничиваем — лимит только на новые симпатии
  const answering = await prisma.profileLike.count({ where: { senderUserId: receiverUserId, receiverUserId: userId, status: "pending" } });
  if (!answering) {
    const sentToday = await prisma.profileLike.count({ where: { senderUserId: userId, updatedAt: { gte: bishkekDayStart() }, status: { in: ["pending", "accepted"] } } });
    if (sentToday >= (limit ?? 20)) return { ok: false, error: "limit" };
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + (expirationDays ?? 30) * 86_400_000);

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.profileLike.findUnique({
      where: { senderUserId_receiverUserId: { senderUserId: userId, receiverUserId } },
      select: { id: true, status: true, cooldownUntil: true },
    });
    if (existing && (existing.status === "pending" || existing.status === "accepted")) return { ok: false as const, error: "already" as const };
    if (existing?.status === "declined" && existing.cooldownUntil && existing.cooldownUntil > now) return { ok: false as const, error: "cooldown" as const };

    const reverse = await tx.profileLike.findUnique({
      where: { senderUserId_receiverUserId: { senderUserId: receiverUserId, receiverUserId: userId } },
      select: { id: true, status: true },
    });
    const mutual = reverse?.status === "pending";
    const status = mutual ? ("accepted" as const) : ("pending" as const);
    const data = { status, message, expiresAt: mutual ? null : expiresAt, respondedAt: mutual ? now : null, cooldownUntil: null };

    if (existing) await tx.profileLike.update({ where: { id: existing.id }, data: { ...data, attemptsCount: { increment: 1 } } });
    else await tx.profileLike.create({ data: { senderUserId: userId, receiverUserId, ...data } });

    if (mutual) {
      await tx.profileLike.update({ where: { id: reverse.id }, data: { status: "accepted", respondedAt: now, expiresAt: null } });
      // Пара хранится упорядоченно: user_one_id < user_two_id
      const [userOneId, userTwoId] = [userId, receiverUserId].sort();
      await tx.match.upsert({
        where: { userOneId_userTwoId: { userOneId, userTwoId } },
        create: { userOneId, userTwoId },
        update: { status: "active", closedAt: null, closedById: null, closeReason: null, reopenedAt: now },
      });
      await tx.notification.createMany({
        data: [userId, receiverUserId].map((uid) => ({
          userId: uid,
          notificationType: "match_created",
          titleKey: "notifications.match.created.title",
          bodyKey: "notifications.match.created.body",
          data: { withUserId: uid === userId ? receiverUserId : userId },
        })),
      });
      return { ok: true as const, status: "matched" as const };
    }

    await tx.notification.create({
      data: { userId: receiverUserId, notificationType: "like_received", titleKey: "notifications.like.received.title", bodyKey: "notifications.like.received.body", data: { fromUserId: userId } },
    });
    return { ok: true as const, status: "sent" as const };
  });
  // Взаимная симпатия — сразу создаём чат: если включено «одобрение вали», вали получит заявку
  if (result.ok && result.status === "matched") await openChatWith(userId, profileId);
  return result;
}

export async function setFavorite(userId: string, profileId: string, on: boolean) {
  const t = await target(userId, profileId);
  if (!t) return { ok: false as const };
  if (on) {
    await prisma.favorite.upsert({ where: { userId_targetUserId: { userId, targetUserId: t.userId } }, create: { userId, targetUserId: t.userId }, update: {} });
  } else {
    await prisma.favorite.deleteMany({ where: { userId, targetUserId: t.userId } });
  }
  return { ok: true as const };
}

/** «Скрыть»: анкета пропадает из моего списка (её можно вернуть во вкладке «Скрытые»). */
export async function setHidden(userId: string, profileId: string, on: boolean) {
  const t = await target(userId, profileId);
  if (!t) return { ok: false as const };
  if (on) {
    await prisma.$transaction([
      prisma.hiddenProfile.upsert({ where: { userId_targetUserId: { userId, targetUserId: t.userId } }, create: { userId, targetUserId: t.userId }, update: {} }),
      prisma.favorite.deleteMany({ where: { userId, targetUserId: t.userId } }),
    ]);
  } else {
    await prisma.hiddenProfile.deleteMany({ where: { userId, targetUserId: t.userId } });
  }
  return { ok: true as const };
}

export const REPORT_REASONS = ["fake_profile", "inappropriate_content", "scam", "married_person", "underage", "offensive_language", "other"] as const satisfies readonly ReportReason[];
export type ReportError = "not_found" | "reason" | "description" | "already";

/**
 * Жалоба на анкету (ТЗ 3.13): в очередь модерации со снимком анкеты. 3 жалобы от разных
 * людей за 7 дней — анкета временно скрывается до решения модератора.
 */
export async function reportProfile(userId: string, profileId: string, reason: string, rawDescription: string): Promise<{ ok: true } | { ok: false; error: ReportError }> {
  const t = await target(userId, profileId);
  if (!t) return { ok: false, error: "not_found" };
  if (!(REPORT_REASONS as readonly string[]).includes(reason)) return { ok: false, error: "reason" };
  const description = rawDescription.trim();
  if (reason === "other" && description.length < 5) return { ok: false, error: "description" };
  if (description.length > 1000) return { ok: false, error: "description" };

  // Одна открытая жалоба от человека на анкету
  const open = await prisma.userReport.count({ where: { reporterUserId: userId, reportedUserId: t.userId, status: { in: ["open", "in_review"] } } });
  if (open) return { ok: false, error: "already" };

  const [threshold, periodDays, snapshot] = await Promise.all([
    getSettingNumber("report_auto_hide_threshold"),
    getSettingNumber("report_auto_hide_period_days"),
    prisma.profile.findUnique({ where: { userId: t.userId }, select: { firstName: true, city: true, occupation: true, aboutMe: true, interests: true } }),
  ]);
  const priority = reason === "underage" || reason === "scam" ? ("high" as const) : ("normal" as const);

  await prisma.$transaction(async (tx) => {
    const report = await tx.userReport.create({
      data: { reporterUserId: userId, reportedUserId: t.userId, reason: reason as ReportReason, description: description || null, priority, contextType: "profile", contextId: profileId },
      select: { id: true },
    });
    await tx.reportEvidence.create({ data: { reportId: report.id, evidenceType: "profile_snapshot", snapshot: (snapshot ?? {}) as Prisma.InputJsonValue } });
    await tx.moderationQueue.create({ data: { entityType: "report", entityId: report.id, source: "user_report", priority, dueAt: new Date(Date.now() + 24 * 3600_000) } });

    const since = new Date(Date.now() - (periodDays ?? 7) * 86_400_000);
    const reporters = await tx.userReport.findMany({
      where: { reportedUserId: t.userId, createdAt: { gte: since }, status: { in: ["open", "in_review"] } },
      distinct: ["reporterUserId"],
      select: { reporterUserId: true },
    });
    if (reporters.length >= (threshold ?? 3)) {
      await tx.profile.update({ where: { userId: t.userId }, data: { isSearchable: false } });
      await tx.userReport.updateMany({ where: { reportedUserId: t.userId, status: "open" }, data: { priority: "urgent" } });
    }
  });
  return { ok: true };
}

/**
 * Вежливый анонимный отказ (ТЗ 3.9): отправитель увидит нейтральное «сейчас не готов(а)
 * к знакомству» и не сможет повторить симпатию до конца запрета (like_decline_cooldown_days).
 */
export async function declineInterest(userId: string, senderUserId: string) {
  const cooldownDays = (await getSettingNumber("like_decline_cooldown_days")) ?? 90;
  const now = new Date();
  const updated = await prisma.profileLike.updateMany({
    where: { senderUserId, receiverUserId: userId, status: "pending" },
    data: { status: "declined", respondedAt: now, cooldownUntil: new Date(now.getTime() + cooldownDays * 86_400_000), expiresAt: null },
  });
  return { ok: updated.count === 1 };
}

/** Отозвать свою симпатию, пока на неё не ответили. */
export async function withdrawInterest(userId: string, receiverUserId: string) {
  const updated = await prisma.profileLike.updateMany({
    where: { senderUserId: userId, receiverUserId, status: "pending" },
    data: { status: "withdrawn", expiresAt: null },
  });
  return { ok: updated.count === 1 };
}
