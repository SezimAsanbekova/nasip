import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import type { Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";
import { getSettingNumber } from "@/lib/settings";
import { completionPercent, nameVariants, splitKnownOptions, stripContacts, validateProfile, type FieldErrors, type ProfileData } from "./fields";
import { hasForbiddenWords } from "@/lib/moderation/forbidden-words";
import { applySnapshot } from "./publish";
import { parseSnapshot } from "./snapshot";

/**
 * Мастер анкеты (ТЗ 3.4): загрузка, автосохранение черновика, отправка на модерацию.
 *
 * Одобренные данные лежат в колонках profiles; пока человек редактирует, изменения
 * копятся в profiles.draft и никому не видны. Отправка создаёт версию (profile_versions)
 * и элемент очереди модерации; при одобрении модерация переносит снимок в колонки.
 */

const PROFILE_SELECT = {
  id: true,
  genderId: true,
  firstName: true,
  countryCode: true,
  regionId: true,
  city: true,
  district: true,
  nationalityId: true,
  nationalityOther: true,
  heightCm: true,
  weightKg: true,
  readyToRelocate: true,
  maritalStatus: true,
  childrenCount: true,
  childrenLiveTogether: true,
  desiredChildren: true,
  madhab: true,
  madhabOther: true,
  religiousPractice: true,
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
  draft: true,
  moderationStatus: true,
  isSearchable: true,
  approvedAt: true,
  preferences: {
    select: {
      minAge: true,
      maxAge: true,
      maritalStatuses: true,
      acceptsChildren: true,
      religiosity: true,
      regions: { select: { regionId: true } },
      nationalities: { select: { nationalityId: true } },
    },
  },
} satisfies Prisma.ProfileSelect;

type ProfileRow = Prisma.ProfileGetPayload<{ select: typeof PROFILE_SELECT }>;

/** Одобренная (или начальная) анкета в формате мастера. */
function profileToData(p: ProfileRow): ProfileData {
  const { preferences: pref } = p;
  return parseSnapshot({
    firstName: p.firstName,
    countryCode: p.countryCode,
    regionId: p.regionId,
    city: p.city,
    district: p.district,
    nationalityId: p.nationalityId,
    nationalityOther: p.nationalityOther,
    heightCm: p.heightCm,
    weightKg: p.weightKg,
    readyToRelocate: p.readyToRelocate,
    // До первого одобрения семейное положение — значение по умолчанию из БД, а не ответ человека
    maritalStatus: p.approvedAt ? p.maritalStatus : undefined,
    childrenCount: p.approvedAt ? p.childrenCount : undefined,
    childrenLiveTogether: p.childrenLiveTogether,
    desiredChildren: p.desiredChildren,
    madhab: p.madhab,
    madhabOther: p.madhabOther,
    religiousPractice: p.religiousPractice,
    quranReading: p.quranReading,
    hijab: p.hijab,
    beard: p.beard,
    wifeWork: p.wifeWork,
    education: p.education,
    occupation: p.occupation,
    employment: p.employment,
    languages: p.languages,
    languagesOther: p.languagesOther,
    housing: p.housing,
    aboutMe: p.aboutMe,
    interests: p.interests,
    ...(pref
      ? {
          prefMinAge: pref.minAge,
          prefMaxAge: pref.maxAge,
          prefMaritalStatuses: pref.maritalStatuses,
          prefAcceptsChildren: pref.acceptsChildren,
          prefReligiosity: pref.religiosity ?? "any",
          prefRegionIds: pref.regions.map((r) => r.regionId),
          prefNationalityIds: pref.nationalities.map((n) => n.nationalityId),
        }
      : {}),
  });
}

function withCountry(data: ProfileData, countryCode: string): ProfileData {
  return { ...data, countryCode: data.countryCode ?? countryCode };
}

export type WizardPhoto = { id: string; status: "pending" | "approved" | "rejected"; isPrimary: boolean };

export async function getWizard(userId: string, lang: Locale) {
  const profile = await prisma.profile.findUnique({ where: { userId }, select: PROFILE_SELECT });
  if (!profile) return null;

  const [photos, lastVersion, regions, nationalities, slaHours] = await Promise.all([
    listPhotos(profile.id),
    prisma.profileVersion.findFirst({
      where: { profileId: profile.id },
      orderBy: { versionNumber: "desc" },
      select: { moderationStatus: true, rejectionReason: true },
    }),
    // Области — верхний уровень справочника (админ: «Настройки» → «Регионы»)
    prisma.region.findMany({
      where: { isActive: true, parentId: null },
      orderBy: { sortOrder: "asc" },
      select: { id: true, code: true, translations: { where: { languageCode: lang }, select: { name: true } } },
    }),
    prisma.nationality.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: "asc" },
      select: { id: true, code: true, translations: { where: { languageCode: lang }, select: { name: true } } },
    }),
    getSettingNumber("profile_moderation_sla_hours"),
  ]);

  return {
    genderId: profile.genderId,
    status: profile.moderationStatus,
    approved: Boolean(profile.approvedAt),
    pending: lastVersion?.moderationStatus === "pending",
    // Причина отказа или замечание модератора
    rejectionReason: lastVersion?.moderationStatus === "rejected" || lastVersion?.moderationStatus === "changes_requested" ? lastVersion.rejectionReason : null,
    visible: profile.isSearchable,
    // Черновики, сохранённые до появления поля «Страна», — страна из анкеты (по умолчанию Кыргызстан)
    data: profile.draft ? withCountry(parseSnapshot(profile.draft), profile.countryCode) : profileToData(profile),
    photos,
    regions: regions.map((r) => ({ id: r.id, code: r.code, name: r.translations[0]?.name ?? r.id })),
    nationalities: nationalities.map((n) => ({ id: n.id, code: n.code, name: n.translations[0]?.name ?? n.id })),
    slaHours: slaHours ?? 24,
  };
}

export type Wizard = NonNullable<Awaited<ReturnType<typeof getWizard>>>;

export function listPhotos(profileId: string): Promise<WizardPhoto[]> {
  return prisma.profilePhoto.findMany({
    where: { profileId, deletedAt: null },
    orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, status: true, isPrimary: true },
  });
}

/** Фото, которые идут в анкету: не удалены и не отклонены. */
const usablePhotos = (profileId: string) => prisma.profilePhoto.count({ where: { profileId, deletedAt: null, status: { not: "rejected" } } });

/** Автосохранение черновика: ничего не проверяем, только приводим к формату. */
export async function saveDraft(userId: string, raw: unknown) {
  const profile = await prisma.profile.findUnique({ where: { userId }, select: { id: true, genderId: true } });
  if (!profile) return { ok: false as const };
  const data = parseSnapshot(raw);
  const photos = await usablePhotos(profile.id);
  await prisma.profile.update({
    where: { id: profile.id },
    data: { draft: data as Prisma.InputJsonValue, completionPercent: completionPercent(data, profile.genderId, photos > 0) },
  });
  return { ok: true as const };
}

export type SubmitResult =
  | { ok: true; contactsRemoved: boolean; published: boolean; data: ProfileData }
  | { ok: false; error: "invalid"; fields: FieldErrors }
  | { ok: false; error: "no_photo" | "pending" | "not_allowed" };

/** Текстовые поля, из которых вырезаются контакты (ТЗ 3.4). */
const TEXT_FIELDS = ["aboutMe", "interests", "occupation", "city", "district", "nationalityOther", "madhabOther", "languagesOther"] as const;

export async function submitProfile(userId: string, raw: unknown): Promise<SubmitResult> {
  const profile = await prisma.profile.findUnique({ where: { userId }, select: { id: true, genderId: true, approvedAt: true, isSearchable: true, user: { select: { status: true } } } });
  if (!profile || profile.user.status !== "active") return { ok: false, error: "not_allowed" };

  const data = parseSnapshot(raw);
  if (data.firstName) data.firstName = data.firstName.trim().replace(/\s+/g, " ");
  let contactsRemoved = false;
  for (const field of TEXT_FIELDS) {
    const value = data[field];
    if (typeof value !== "string") continue;
    const clean = stripContacts(value);
    contactsRemoved ||= clean.removed;
    data[field] = clean.text || null;
  }
  // Хиджаб — только у женщин, борода — только у мужчин
  if (profile.genderId === 1) data.hijab = null;
  if (profile.genderId === 2) data.beard = null;
  if (!data.childrenCount) data.childrenLiveTogether = null;
  // Старые черновики без страны — Кыргызстан; за границей область не нужна
  data.countryCode ??= "KG";
  if (data.countryCode !== "KG") data.regionId = null;
  await resolveKnownOptions(data);
  if (data.madhab !== "other") data.madhabOther = null;
  if (!data.languages?.includes("other")) data.languagesOther = null;
  if (data.nationalityId) {
    const nationality = await prisma.nationality.findUnique({ where: { id: data.nationalityId }, select: { code: true } });
    if (nationality?.code !== "other") data.nationalityOther = null;
  }

  const fields = validateProfile(data, profile.genderId);
  if (Object.keys(fields).length) return { ok: false, error: "invalid", fields };
  const photos = await usablePhotos(profile.id);
  if (photos === 0) return { ok: false, error: "no_photo" };

  const [pending, slaHours] = await Promise.all([
    prisma.profileVersion.count({ where: { profileId: profile.id, moderationStatus: "pending" } }),
    getSettingNumber("profile_moderation_sla_hours"),
  ]);
  if (pending) return { ok: false, error: "pending" };

  const now = new Date();
  const dueAt = new Date(now.getTime() + (slaHours ?? 24) * 3600_000);
  // Автопроверка текста по словарю админки: при нарушении анкета не публикуется до решения модератора
  const flagged = await hasForbiddenWords(data.firstName, data.city, data.district, data.nationalityOther, data.madhabOther, data.languagesOther, data.occupation, data.aboutMe, data.interests);
  try {
    await prisma.$transaction(async (tx) => {
      // Блокировка анкеты: два одновременных «Отправить» не создадут две версии
      await tx.$queryRaw`SELECT 1 FROM profiles WHERE id = ${profile.id}::uuid FOR UPDATE`;
      if (await tx.profileVersion.count({ where: { profileId: profile.id, moderationStatus: "pending" } })) throw new PendingError();

      const last = await tx.profileVersion.aggregate({ where: { profileId: profile.id }, _max: { versionNumber: true } });
      const created = await tx.profileVersion.create({
        data: { profileId: profile.id, versionNumber: (last._max.versionNumber ?? 0) + 1, snapshot: data as Prisma.InputJsonValue },
        select: { id: true, versionNumber: true },
      });
      const version = { id: created.id, number: created.versionNumber };
      await tx.moderationQueue.create({
        data: {
          entityType: "profile",
          entityId: version.id,
          // Не опубликована из-за запрещённых слов — проверить в первую очередь
          source: flagged ? "forbidden_words" : profile.approvedAt ? "profile_update" : "new_profile",
          priority: flagged ? "high" : "normal",
          dueAt,
        },
      });
      // Фото, загруженные до первой отправки, уходят на проверку вместе с анкетой
      const waiting = await tx.profilePhoto.findMany({ where: { profileId: profile.id, deletedAt: null, status: "pending" }, select: { id: true } });
      if (waiting.length) {
        await tx.moderationQueue.createMany({
          data: waiting.map((p) => ({ entityType: "photo" as const, entityId: p.id, source: "new_photo", dueAt })),
          skipDuplicates: true, // у фото уже может быть открытый элемент очереди
        });
      }
      const draftFields = { draft: data as Prisma.InputJsonValue, completionPercent: completionPercent(data, profile.genderId, true) };
      if (flagged) {
        // Есть запрещённые слова — до решения модератора кандидаты видят прежнюю версию (или ничего)
        await tx.profile.update({ where: { id: profile.id }, data: { ...draftFields, ...(profile.approvedAt ? {} : { moderationStatus: "pending" as const }) } });
      } else {
        // Постмодерация: анкета видна сразу, модератор проверит позже.
        // Фото кандидаты видят только одобренные (has_photo — по одобренным).
        await applySnapshot(tx, profile.id, data, { ...draftFields, moderationStatus: "pending", isSearchable: true, currentVersion: version.number });
      }
    });
  } catch (error) {
    if (error instanceof PendingError) return { ok: false, error: "pending" };
    throw error;
  }
  return { ok: true, contactsRemoved, published: !flagged, data };
}

class PendingError extends Error {}

/**
 * «Свой вариант», который уже есть в списке («Турецкий» в «Другой язык», «Кыргыз» в
 * «Другая национальность»), превращаем в обычный выбор — чтобы поиск и фильтры работали.
 */
async function resolveKnownOptions(data: ProfileData) {
  if (data.languages?.includes("other") && data.languagesOther) {
    const { codes, rest } = splitKnownOptions("languages", data.languagesOther);
    const merged = [...new Set([...data.languages, ...codes])];
    data.languages = rest ? merged : merged.filter((l) => l !== "other");
    data.languagesOther = rest || null;
  }
  if (data.madhab === "other" && data.madhabOther) {
    const { codes, rest } = splitKnownOptions("madhab", data.madhabOther);
    if (codes.length === 1 && !rest) {
      data.madhab = codes[0];
      data.madhabOther = null;
    }
  }
  if (data.nationalityOther?.trim()) {
    const typed = nameVariants(data.nationalityOther)[0];
    const all = await prisma.nationality.findMany({ where: { isActive: true, code: { not: "other" } }, select: { id: true, translations: { select: { name: true } } } });
    const match = typed ? all.find((n) => n.translations.some((t) => nameVariants(t.name).includes(typed))) : undefined;
    if (match) {
      data.nationalityId = match.id;
      data.nationalityOther = null;
    }
  }
}

/** Есть ли у анкеты хоть одна отправленная версия — тогда новые фото сразу идут на проверку. */
export async function wasSubmitted(profileId: string) {
  return (await prisma.profileVersion.count({ where: { profileId } })) > 0;
}
