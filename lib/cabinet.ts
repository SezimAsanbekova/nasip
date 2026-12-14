import "server-only";

import { prisma } from "@/lib/prisma";
import { getSettingNumber } from "@/lib/settings";

/** Данные личного кабинета (ТЗ 3.7). */

/** Сегодняшняя дата по Бишкеку (UTC+6) — лимиты сбрасываются в 00:00. */
const bishkekToday = () => new Date(new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10) + "T00:00:00Z");

export async function getCabinetHome(userId: string) {
  const [profile, callLimit, usage, newLikes, matches, calls] = await Promise.all([
    prisma.profile.findUnique({
      where: { userId },
      select: { moderationStatus: true, completionPercent: true, isSearchable: true, hasPhoto: true, approvedAt: true, pausedAt: true },
    }),
    getSettingNumber("daily_video_calls_limit"),
    prisma.videoCallDailyUsage.findUnique({ where: { userId_usageDate: { userId, usageDate: bishkekToday() } }, select: { distinctPartnersCount: true } }),
    prisma.profileLike.count({ where: { receiverUserId: userId, status: "pending" } }),
    // Для «Пути к никаху»: была ли взаимная симпатия и состоявшийся видеозвонок
    prisma.match.count({ where: { OR: [{ userOneId: userId }, { userTwoId: userId }] } }),
    prisma.videoCall.count({ where: { status: "completed", OR: [{ initiatorUserId: userId }, { receiverUserId: userId }] } }),
  ]);
  const limit = callLimit ?? 5;
  return {
    profileStatus: profile?.moderationStatus ?? "draft",
    /** Анкету видят кандидаты (постмодерация: сразу после отправки) */
    visible: profile?.isSearchable ?? false,
    paused: profile?.pausedAt != null,
    completion: profile?.completionPercent ?? 0,
    hasPhoto: profile?.hasPhoto ?? false,
    callsLeft: Math.max(limit - (usage?.distinctPartnersCount ?? 0), 0),
    callLimit: limit,
    newLikes,
    hasMatch: matches > 0,
    hasCall: calls > 0,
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
    select: { phone: true, email: true, preferredLanguageCode: true, passwordChangedAt: true, phoneVerifiedAt: true, emailVerifiedAt: true, profile: { select: { pausedAt: true, currentVersion: true, genderId: true, privacySettings: { select: { photoVisibility: true } } } } },
  });
}

/** Возраст в полных годах по времени Бишкека. */
export function ageFrom(dateOfBirth: Date | null) {
  if (!dateOfBirth) return null;
  const today = new Date(Date.now() + 6 * 3600_000);
  let age = today.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  if (today.getUTCMonth() < dateOfBirth.getUTCMonth() || (today.getUTCMonth() === dateOfBirth.getUTCMonth() && today.getUTCDate() < dateOfBirth.getUTCDate())) age -= 1;
  return age;
}

/**
 * Страница «Профиль» (ТЗ 3.7): карточка «как меня видят другие» — опубликованные данные
 * и одобренные фото, статус проверки, заполненность, все фото со статусами.
 */
export async function getProfileOverview(userId: string, lang: string) {
  const profile = await prisma.profile.findUnique({
    where: { userId },
    select: {
      id: true,
      genderId: true,
      firstName: true,
      city: true,
      district: true,
      heightCm: true,
      occupation: true,
      education: true,
      religiousPractice: true,
      maritalStatus: true,
      aboutMe: true,
      isVerified: true,
      isSearchable: true,
      privacySettings: { select: { photoVisibility: true } },
      moderationStatus: true,
      completionPercent: true,
      approvedAt: true,
      currentVersion: true,
      user: { select: { dateOfBirth: true } },
      region: { select: { translations: { where: { languageCode: lang }, select: { name: true } } } },
      nationality: { select: { code: true, translations: { where: { languageCode: lang }, select: { name: true } } } },
      nationalityOther: true,
      photos: { where: { deletedAt: null }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], select: { id: true, status: true, isPrimary: true } },
      versions: { orderBy: { versionNumber: "desc" }, take: 1, select: { moderationStatus: true, rejectionReason: true } },
    },
  });
  if (!profile) return null;
  const last = profile.versions[0];
  return {
    genderId: profile.genderId,
    firstName: profile.firstName,
    age: ageFrom(profile.user.dateOfBirth),
    region: profile.region?.translations[0]?.name ?? null,
    city: profile.city,
    district: profile.district,
    nationality: profile.nationality?.code === "other" ? profile.nationalityOther : (profile.nationality?.translations[0]?.name ?? null),
    heightCm: profile.heightCm,
    occupation: profile.occupation,
    education: profile.education,
    religiousPractice: profile.religiousPractice,
    maritalStatus: profile.maritalStatus,
    aboutMe: profile.aboutMe,
    isVerified: profile.isVerified,
    /** Мужчина включил размытие фото до взаимной симпатии */
    photosBlurred: profile.privacySettings?.photoVisibility === "blurred",
    visible: profile.isSearchable,
    status: profile.moderationStatus,
    /** Анкету ни разу не отправляли — показываем приглашение заполнить */
    submitted: profile.currentVersion > 0 || Boolean(last),
    completion: profile.completionPercent,
    remark: last && (last.moderationStatus === "rejected" || last.moderationStatus === "changes_requested") ? last.rejectionReason : null,
    photos: profile.photos,
  };
}

export type ProfileOverview = NonNullable<Awaited<ReturnType<typeof getProfileOverview>>>;

/**
 * Экран блокировки в кабинете (ТЗ 3.11): причина, срок, апелляция — одна на блокировку,
 * ответ модератора в течение 24 часов.
 */
export async function getBlockState(userId: string) {
  const ban = await prisma.userSanction.findFirst({
    where: { userId, revokedAt: null, type: { in: ["temporary_ban", "permanent_ban"] }, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
    orderBy: { startsAt: "desc" },
    select: { id: true, type: true, reason: true, startsAt: true, endsAt: true },
  });
  const appeal = ban
    ? await prisma.moderationAppeal.findFirst({
        where: { userId, sanctionId: ban.id },
        orderBy: { createdAt: "desc" },
        select: { status: true, decision: true, createdAt: true },
      })
    : null;
  return { ban, appeal };
}
