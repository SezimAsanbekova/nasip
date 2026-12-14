import "server-only";

import { photosPrivate, PRIVACY_SELECT } from "@/lib/profile/privacy";
import { Prisma } from "@/lib/generated/prisma/client";
import { ageFrom } from "@/lib/cabinet";
import { prisma } from "@/lib/prisma";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { hasLocale } from "@/lib/i18n/config";
import { abroadName, isCountry } from "@/lib/profile/countries";

/** Вместо области у живущих за границей показываем страну («Мюнхен, Германия») */
async function placeNames(lang: string) {
  const names = (await getDictionary(hasLocale(lang) ? lang : "ru")).profileForm.options.countryCode;
  return (countryCode: string, region: string | null) => abroadName(countryCode, names) ?? (countryCode === "KG" ? region : null);
}

/**
 * Список кандидатов (ТЗ 3.8): анкеты противоположного пола, которые видны в поиске
 * (постмодерация: опубликованные), без заблокированных, скрытых и взаимно заблокированных.
 * Процент совпадения — по взаимным требованиям: подходит ли кандидат мне и я ему.
 */

export const PAGE_SIZE = 12;
const VISIBLE = ["approved", "pending", "changes_requested"] as const;
const FEMALE = 2;

export type CandidateFilters = {
  ageFrom?: number;
  ageTo?: number;
  region?: string;
  /** Страна проживания (код); область — только вместе с KG */
  country?: string;
  nationality?: string;
  marital?: string;
  children?: "yes" | "no";
  prayer?: string;
  hijab?: string;
  education?: string;
  verified?: boolean;
  online?: boolean;
  sort: "match" | "new" | "online";
  view: "all" | "favorites" | "hidden";
  page: number;
};

type Prefs = {
  minAge: number;
  maxAge: number;
  maritalStatuses: string[];
  acceptsChildren: boolean | null;
  religiosity: string | null;
  regions: { regionId: string }[];
  nationalities: { nationalityId: string }[];
} | null;

type Person = {
  age: number | null;
  regionId: string | null;
  nationalityId: string | null;
  maritalStatus: string;
  childrenCount: number;
  religiousPractice: string | null;
};

export type Criterion = "age" | "region" | "nationality" | "marital" | "children" | "religiosity";

/** Каждое требование prefs и подходит ли под него человек. Возраст — всегда; остальное — если указано. */
export function fitsDetail(prefs: Prefs, p: Person): { key: Criterion; ok: boolean }[] {
  if (!prefs) return [];
  const checks: { key: Criterion; ok: boolean }[] = [{ key: "age", ok: p.age !== null && p.age >= prefs.minAge && p.age <= prefs.maxAge }];
  if (prefs.regions.length) checks.push({ key: "region", ok: Boolean(p.regionId && prefs.regions.some((r) => r.regionId === p.regionId)) });
  if (prefs.nationalities.length) checks.push({ key: "nationality", ok: Boolean(p.nationalityId && prefs.nationalities.some((n) => n.nationalityId === p.nationalityId)) });
  if (prefs.maritalStatuses.length) checks.push({ key: "marital", ok: prefs.maritalStatuses.includes(p.maritalStatus) });
  if (prefs.acceptsChildren === false) checks.push({ key: "children", ok: p.childrenCount === 0 });
  if (prefs.religiosity === "five_times") checks.push({ key: "religiosity", ok: p.religiousPractice === "five_times" });
  if (prefs.religiosity === "sometimes") checks.push({ key: "religiosity", ok: p.religiousPractice === "five_times" || p.religiousPractice === "sometimes" });
  return checks;
}

/** Доля требований prefs, которым соответствует человек (0..1). */
function fits(prefs: Prefs, p: Person) {
  const checks = fitsDetail(prefs, p);
  return checks.length ? checks.filter((c) => c.ok).length / checks.length : 1;
}

const PREF_SELECT = {
  select: { minAge: true, maxAge: true, maritalStatuses: true, acceptsChildren: true, religiosity: true, regions: { select: { regionId: true } }, nationalities: { select: { nationalityId: true } } },
} as const;

/** Кто смотрит: своя анкета должна быть опубликована (иначе кандидатов не показываем). */
export async function getViewer(userId: string) {
  const profile = await prisma.profile.findUnique({
    where: { userId },
    select: {
      id: true,
      genderId: true,
      regionId: true,
      nationalityId: true,
      maritalStatus: true,
      childrenCount: true,
      religiousPractice: true,
      isSearchable: true,
      pausedAt: true,
      moderationStatus: true,
      user: { select: { dateOfBirth: true } },
      preferences: PREF_SELECT,
    },
  });
  if (!profile) return null;
  return {
    ...profile,
    age: ageFrom(profile.user.dateOfBirth),
    /** На паузе: анкета скрыта, листать кандидатов нельзя (чтобы не было «невидимых» наблюдателей) */
    paused: profile.pausedAt !== null,
    /** Анкета опубликована (пауза не в счёт) — можно смотреть анкеты и фото своих совпадений */
    active: profile.isSearchable && (VISIBLE as readonly string[]).includes(profile.moderationStatus),
    // Видеть кандидатов может тот, чья анкета сама видна (ТЗ 2.1: «Активный пользователь»)
    canBrowse: profile.isSearchable && profile.pausedAt === null && (VISIBLE as readonly string[]).includes(profile.moderationStatus),
  };
}

export type Viewer = NonNullable<Awaited<ReturnType<typeof getViewer>>>;

/** Базовое условие «этого человека можно показать этому зрителю» — и для списка, и для анкеты, и для фото. */
export function visibleTo(viewer: { id: string; userId: string; genderId: number; paused?: boolean }): Prisma.ProfileWhereInput {
  // С кем есть взаимная симпатия — тех видно и во время паузы (чат, анкета, аватар)
  const matched: Prisma.ProfileWhereInput = {
    user: {
      OR: [
        { matchesAsUserOne: { some: { userTwoId: viewer.userId, status: "active" } } },
        { matchesAsUserTwo: { some: { userOneId: viewer.userId, status: "active" } } },
      ],
    },
  };
  return {
    genderId: viewer.genderId === FEMALE ? 1 : FEMALE,
    isSearchable: true,
    // Зритель на паузе видит только совпадения; анкета на паузе видна только совпадениям
    AND: [viewer.paused ? matched : { OR: [{ pausedAt: null }, matched] }],
    moderationStatus: { in: [...VISIBLE] },
    userId: { not: viewer.userId },
    user: {
      status: "active",
      // Никто из двоих не заблокировал другого (ТЗ 3.13)
      blocksMade: { none: { blockedUserId: viewer.userId } },
      blocksReceived: { none: { blockerUserId: viewer.userId } },
    },
  };
}

const CARD_SELECT = {
  id: true,
  userId: true,
  firstName: true,
  city: true,
  countryCode: true,
  regionId: true,
  nationalityId: true,
  nationalityOther: true,
  maritalStatus: true,
  childrenCount: true,
  religiousPractice: true,
  isVerified: true,
  completionPercent: true,
  createdAt: true,
  user: { select: { dateOfBirth: true, lastActiveAt: true } },
  region: { select: { translations: { select: { languageCode: true, name: true } } } },
  nationality: { select: { code: true, translations: { select: { languageCode: true, name: true } } } },
  photos: { where: { deletedAt: null, status: "approved" }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1, select: { id: true } },
  preferences: PREF_SELECT,
  genderId: true,
  privacySettings: PRIVACY_SELECT,
} satisfies Prisma.ProfileSelect;

/** Дата рождения для возраста «от–до» по времени Бишкека. */
function birthBound(age: number, edge: "min" | "max") {
  const today = new Date(Date.now() + 6 * 3600_000);
  const d = new Date(Date.UTC(today.getUTCFullYear() - age - (edge === "min" ? 1 : 0), today.getUTCMonth(), today.getUTCDate()));
  if (edge === "min") d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

export async function listCandidates(viewer: Viewer, userId: string, f: CandidateFilters, lang: string) {
  const [favorites, hidden, likes, matches] = await Promise.all([
    prisma.favorite.findMany({ where: { userId }, select: { targetUserId: true } }),
    prisma.hiddenProfile.findMany({ where: { userId }, select: { targetUserId: true } }),
    prisma.profileLike.findMany({ where: { OR: [{ senderUserId: userId }, { receiverUserId: userId }], status: { in: ["pending", "accepted"] } }, select: { senderUserId: true, receiverUserId: true, status: true } }),
    prisma.match.findMany({ where: { status: "active", OR: [{ userOneId: userId }, { userTwoId: userId }] }, select: { userOneId: true, userTwoId: true } }),
  ]);
  const favoriteIds = new Set(favorites.map((x) => x.targetUserId));
  const hiddenIds = new Set(hidden.map((x) => x.targetUserId));
  const matchedIds = new Set(matches.map((m) => (m.userOneId === userId ? m.userTwoId : m.userOneId)));

  // В подборке анкет на паузе нет совсем, даже совпадений
  const and: Prisma.ProfileWhereInput[] = [visibleTo({ id: viewer.id, userId, genderId: viewer.genderId }), { pausedAt: null }];
  if (f.view === "favorites") and.push({ userId: { in: [...favoriteIds] } });
  else if (f.view === "hidden") and.push({ userId: { in: [...hiddenIds] } });
  else and.push({ userId: { notIn: [...hiddenIds] } });

  if (f.ageFrom) and.push({ user: { dateOfBirth: { lte: birthBound(f.ageFrom, "max") } } });
  if (f.ageTo) and.push({ user: { dateOfBirth: { gte: birthBound(f.ageTo, "min") } } });
  if (f.country && isCountry(f.country)) and.push({ countryCode: f.country });
  if (f.region) and.push({ regionId: f.region });
  if (f.nationality) and.push({ nationalityId: f.nationality });
  if (f.marital) and.push({ maritalStatus: f.marital as Prisma.EnumMaritalStatusFilter["equals"] });
  if (f.children === "no") and.push({ childrenCount: 0 });
  if (f.children === "yes") and.push({ childrenCount: { gt: 0 } });
  if (f.prayer) and.push({ religiousPractice: f.prayer });
  if (f.hijab && viewer.genderId !== FEMALE) and.push({ hijab: f.hijab });
  if (f.education) and.push({ education: f.education });
  if (f.verified) and.push({ isVerified: true });
  if (f.online) and.push({ user: { lastActiveAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } });

  // Совпадение считаем в приложении: подборка ограничена фильтрами, для начального объёма этого достаточно
  const [rows, place] = await Promise.all([prisma.profile.findMany({ where: { AND: and }, select: CARD_SELECT, take: 500 }), placeNames(lang)]);
  const me: Person = { age: viewer.age, regionId: viewer.regionId, nationalityId: viewer.nationalityId, maritalStatus: viewer.maritalStatus, childrenCount: viewer.childrenCount, religiousPractice: viewer.religiousPractice };

  const cards = rows.map((r) => {
    const age = ageFrom(r.user.dateOfBirth);
    const them: Person = { age, regionId: r.regionId, nationalityId: r.nationalityId, maritalStatus: r.maritalStatus, childrenCount: r.childrenCount, religiousPractice: r.religiousPractice };
    const match = Math.round(((fits(viewer.preferences, them) + fits(r.preferences, me)) / 2) * 100);
    const sent = likes.find((l) => l.senderUserId === userId && l.receiverUserId === r.userId);
    const received = likes.find((l) => l.senderUserId === r.userId && l.receiverUserId === userId);
    const name = (t: { languageCode: string; name: string }[]) => t.find((x) => x.languageCode === lang)?.name ?? t[0]?.name ?? null;
    return {
      profileId: r.id,
      userId: r.userId,
      firstName: r.firstName,
      age,
      city: r.city,
      region: place(r.countryCode, r.region ? name(r.region.translations) : null),
      nationality: r.nationality?.code === "other" ? r.nationalityOther : r.nationality ? name(r.nationality.translations) : null,
      maritalStatus: r.maritalStatus,
      isVerified: r.isVerified,
      photoId: r.photos[0]?.id ?? null,
      match,
      completion: r.completionPercent,
      createdAt: r.createdAt,
      lastActiveAt: r.user.lastActiveAt,
      favorite: favoriteIds.has(r.userId),
      hidden: hiddenIds.has(r.userId),
      matched: matchedIds.has(r.userId),
      /** Фото размыты до взаимной симпатии (женщины — всегда, мужчины — по своему выбору) */
      photosPrivate: photosPrivate(r.genderId, r.privacySettings),
      liked: Boolean(sent),
      likedMe: received?.status === "pending",
    };
  });

  cards.sort((a, b) => {
    if (f.sort === "new") return b.createdAt.getTime() - a.createdAt.getTime();
    if (f.sort === "online") return (b.lastActiveAt?.getTime() ?? 0) - (a.lastActiveAt?.getTime() ?? 0);
    // По совпадению; при равенстве — полнота анкеты (ТЗ 3.4), затем новые
    return b.match - a.match || b.completion - a.completion || b.createdAt.getTime() - a.createdAt.getTime();
  });

  const total = cards.length;
  const start = (f.page - 1) * PAGE_SIZE;
  return { cards: cards.slice(start, start + PAGE_SIZE), total, counts: { favorites: favoriteIds.size, hidden: hiddenIds.size } };
}

export type CandidateCard = Awaited<ReturnType<typeof listCandidates>>["cards"][number];

/** Полная анкета: всё, что показывается на странице кандидата (и вали — анкета подопечного). */
const DETAIL_SELECT = {
  ...CARD_SELECT,
  district: true,
  heightCm: true,
  weightKg: true,
  readyToRelocate: true,
  childrenLiveTogether: true,
  desiredChildren: true,
  madhab: true,
  madhabOther: true,
  quranReading: true,
  hijab: true,
  beard: true,
  wifeWork: true,
  education: true,
  occupation: true,
  employment: true,
  languages: true,
  languagesOther: true,
  housing: true,
  aboutMe: true,
  interests: true,
  photos: { where: { deletedAt: null, status: "approved" }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], select: { id: true } },
} satisfies Prisma.ProfileSelect;

type DetailRow = Prisma.ProfileGetPayload<{ select: typeof DETAIL_SELECT }>;

/** Возраст, «был(а) недавно» и названия региона/национальности на языке страницы. */
function withNames(profile: DetailRow, lang: string, place: (countryCode: string, region: string | null) => string | null) {
  const name = (t: { languageCode: string; name: string }[]) => t.find((x) => x.languageCode === lang)?.name ?? t[0]?.name ?? null;
  return {
    ...profile,
    age: ageFrom(profile.user.dateOfBirth),
    region: place(profile.countryCode, profile.region ? name(profile.region.translations) : null),
    nationality: profile.nationality?.code === "other" ? profile.nationalityOther : profile.nationality ? name(profile.nationality.translations) : null,
    /** Заходил(а) за последние 7 дней */
    onlineRecently: profile.user.lastActiveAt ? Date.now() - profile.user.lastActiveAt.getTime() < 7 * 86_400_000 : false,
  };
}

export type ProfileDetail = ReturnType<typeof withNames>;

/** Анкета по пользователю без проверки видимости — вызывающий сам проверяет права (вали → подопечный). */
export async function getProfileDetail(userId: string, lang: string): Promise<ProfileDetail | null> {
  const profile = await prisma.profile.findUnique({ where: { userId }, select: DETAIL_SELECT });
  return profile ? withNames(profile, lang, await placeNames(lang)) : null;
}

/** Анкета кандидата целиком (только опубликованные данные и одобренные фото). */
export async function getCandidate(viewer: Viewer, userId: string, profileId: string, lang: string) {
  const profile = await prisma.profile.findFirst({
    where: { AND: [{ id: profileId }, visibleTo({ id: viewer.id, userId, genderId: viewer.genderId, paused: viewer.paused })] },
    select: DETAIL_SELECT,
  });
  if (!profile) return null;

  const [favorite, hidden, sent, received, match] = await Promise.all([
    prisma.favorite.count({ where: { userId, targetUserId: profile.userId } }),
    prisma.hiddenProfile.count({ where: { userId, targetUserId: profile.userId } }),
    prisma.profileLike.findUnique({ where: { senderUserId_receiverUserId: { senderUserId: userId, receiverUserId: profile.userId } }, select: { status: true, cooldownUntil: true } }),
    prisma.profileLike.findUnique({ where: { senderUserId_receiverUserId: { senderUserId: profile.userId, receiverUserId: userId } }, select: { status: true, message: true } }),
    prisma.match.findFirst({ where: { status: "active", OR: [{ userOneId: userId, userTwoId: profile.userId }, { userOneId: profile.userId, userTwoId: userId }] }, select: { id: true } }),
  ]);
  const detail = withNames(profile, lang, await placeNames(lang));
  const age = detail.age;
  const me: Person = { age: viewer.age, regionId: viewer.regionId, nationalityId: viewer.nationalityId, maritalStatus: viewer.maritalStatus, childrenCount: viewer.childrenCount, religiousPractice: viewer.religiousPractice };
  const them: Person = { age, regionId: profile.regionId, nationalityId: profile.nationalityId, maritalStatus: profile.maritalStatus, childrenCount: profile.childrenCount, religiousPractice: profile.religiousPractice };

  return {
    ...detail,
    match: Math.round(((fits(viewer.preferences, them) + fits(profile.preferences, me)) / 2) * 100),
    /** Подходит ли кандидат под мои требования — по пунктам */
    fitsMe: fitsDetail(viewer.preferences, them),
    /** Подхожу ли я под требования кандидата — по пунктам */
    fitsThem: fitsDetail(profile.preferences, me),
    favorite: favorite > 0,
    hidden: hidden > 0,
    matched: Boolean(match),
    /** Моя симпатия: pending / declined (с запретом до cooldownUntil) */
    sent: sent ? { status: sent.status, cooldownUntil: sent.cooldownUntil } : null,
    /** Симпатия ко мне, ещё без ответа */
    incoming: received?.status === "pending" ? { message: received.message } : null,
  };
}

export type Candidate = NonNullable<Awaited<ReturnType<typeof getCandidate>>>;
