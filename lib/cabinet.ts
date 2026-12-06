import "server-only";

import { prisma } from "@/lib/prisma";
import { getSettingNumber } from "@/lib/settings";

/** Данные личного кабинета (ТЗ 3.7). */

/** Сегодняшняя дата по Бишкеку (UTC+6) — лимиты сбрасываются в 00:00. */
const bishkekToday = () => new Date(new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10) + "T00:00:00Z");

export async function getCabinetHome(userId: string) {
  const [profile, callLimit, usage, newLikes] = await Promise.all([
    prisma.profile.findUnique({
      where: { userId },
      select: { moderationStatus: true, completionPercent: true, isSearchable: true, hasPhoto: true, approvedAt: true },
    }),
    getSettingNumber("daily_video_calls_limit"),
    prisma.videoCallDailyUsage.findUnique({ where: { userId_usageDate: { userId, usageDate: bishkekToday() } }, select: { distinctPartnersCount: true } }),
    prisma.profileLike.count({ where: { receiverUserId: userId, status: "pending" } }),
  ]);
  const limit = callLimit ?? 5;
  return {
    profileStatus: profile?.moderationStatus ?? "draft",
    /** Анкету видят кандидаты (постмодерация: сразу после отправки) */
    visible: profile?.isSearchable ?? false,
    completion: profile?.completionPercent ?? 0,
    hasPhoto: profile?.hasPhoto ?? false,
    callsLeft: Math.max(limit - (usage?.distinctPartnersCount ?? 0), 0),
    callLimit: limit,
    newLikes,
  };
}

export type CabinetHome = Awaited<ReturnType<typeof getCabinetHome>>;

/** Активные устройства (ТЗ 3.2): незавершённые и неистёкшие сессии. */
export async function listActiveSessions(userId: string, now: Date) {
  return prisma.userSession.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: now } },
    orderBy: { lastUsedAt: "desc" },
    select: { id: true, userAgent: true, ipAddress: true, lastUsedAt: true, createdAt: true },
  });
}

export async function getAccountSettings(userId: string) {
  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { phone: true, email: true, preferredLanguageCode: true, passwordChangedAt: true, phoneVerifiedAt: true, emailVerifiedAt: true },
  });
}
