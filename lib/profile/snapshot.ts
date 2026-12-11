/**
 * Снимок анкеты, отправленный на модерацию (profile_versions.snapshot).
 * Мастер анкеты (ТЗ 3.4) пишет этот формат, модерация сравнивает версии,
 * а при одобрении поля переносятся в profiles (pref* — в profile_preferences).
 */
import { isCountry } from "./countries";
import { LIMITS, OPTIONS, type ProfileData } from "./fields";

export type ProfileSnapshot = ProfileData;

/** Порядок полей при показе модератору. */
export const SNAPSHOT_FIELDS = [
  "firstName",
  "countryCode",
  "regionId",
  "city",
  "district",
  "nationalityId",
  "nationalityOther",
  "heightCm",
  "weightKg",
  "readyToRelocate",
  "maritalStatus",
  "childrenCount",
  "childrenLiveTogether",
  "desiredChildren",
  "madhab",
  "madhabOther",
  "religiousPractice",
  "quranReading",
  "hijab",
  "beard",
  "wifeWork",
  "education",
  "occupation",
  "employment",
  "languages",
  "languagesOther",
  "housing",
  "aboutMe",
  "interests",
  "prefMinAge",
  "prefMaxAge",
  "prefRegionIds",
  "prefNationalityIds",
  "prefMaritalStatuses",
  "prefAcceptsChildren",
  "prefReligiosity",
] as const satisfies readonly (keyof ProfileSnapshot)[];

export type SnapshotField = (typeof SNAPSHOT_FIELDS)[number];

const MARITAL = new Set(["never_married", "divorced", "widowed", "married"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const str = (v: unknown, max = 1000) => (typeof v === "string" ? v.slice(0, max) : v === null ? null : undefined);
const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : v === null ? null : undefined);
const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
const nullableBool = (v: unknown) => (typeof v === "boolean" ? v : v === null ? null : undefined);
const id = (v: unknown) => (typeof v === "string" && UUID_RE.test(v) ? v : v === null ? null : undefined);
const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && UUID_RE.test(x)))].slice(0, 20) : undefined);
/** Значение из списка вариантов поля; пустая строка — «не указано» */
const option = (field: keyof typeof OPTIONS, v: unknown) =>
  typeof v === "string" && (OPTIONS[field] as readonly string[]).includes(v) ? v : v === null || v === "" ? null : undefined;
const options = (field: keyof typeof OPTIONS, v: unknown) =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && (OPTIONS[field] as readonly string[]).includes(x)))] : undefined;

/** Снимок из JSON (или данных формы): берём только известные поля с правильными типами. */
export function parseSnapshot(value: unknown): ProfileSnapshot {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const snapshot: ProfileSnapshot = {
    firstName: typeof raw.firstName === "string" ? raw.firstName.slice(0, 100) : undefined,
    countryCode: isCountry(raw.countryCode) ? raw.countryCode : undefined,
    regionId: id(raw.regionId),
    city: str(raw.city, LIMITS.city),
    district: str(raw.district, LIMITS.other),
    nationalityId: id(raw.nationalityId),
    nationalityOther: str(raw.nationalityOther, LIMITS.other),
    heightCm: int(raw.heightCm),
    weightKg: int(raw.weightKg),
    readyToRelocate: bool(raw.readyToRelocate),
    maritalStatus: typeof raw.maritalStatus === "string" && MARITAL.has(raw.maritalStatus) ? (raw.maritalStatus as ProfileSnapshot["maritalStatus"]) : undefined,
    childrenCount: typeof raw.childrenCount === "number" && Number.isInteger(raw.childrenCount) ? raw.childrenCount : undefined,
    childrenLiveTogether: nullableBool(raw.childrenLiveTogether),
    desiredChildren: option("desiredChildren", raw.desiredChildren),
    madhab: option("madhab", raw.madhab),
    madhabOther: str(raw.madhabOther, LIMITS.other),
    religiousPractice: option("religiousPractice", raw.religiousPractice) ?? str(raw.religiousPractice, 50),
    quranReading: option("quranReading", raw.quranReading),
    hijab: option("hijab", raw.hijab),
    beard: option("beard", raw.beard),
    wifeWork: option("wifeWork", raw.wifeWork),
    education: option("education", raw.education) ?? str(raw.education, 100),
    occupation: str(raw.occupation, LIMITS.occupation),
    employment: option("employment", raw.employment),
    languages: options("languages", raw.languages),
    languagesOther: str(raw.languagesOther, LIMITS.other),
    housing: option("housing", raw.housing),
    aboutMe: str(raw.aboutMe, 2000),
    interests: str(raw.interests, LIMITS.interests),
    prefMinAge: typeof raw.prefMinAge === "number" && Number.isInteger(raw.prefMinAge) ? raw.prefMinAge : undefined,
    prefMaxAge: typeof raw.prefMaxAge === "number" && Number.isInteger(raw.prefMaxAge) ? raw.prefMaxAge : undefined,
    prefRegionIds: ids(raw.prefRegionIds),
    prefNationalityIds: ids(raw.prefNationalityIds),
    prefMaritalStatuses: options("maritalStatus", raw.prefMaritalStatuses),
    prefAcceptsChildren: nullableBool(raw.prefAcceptsChildren),
    prefReligiosity: option("prefReligiosity", raw.prefReligiosity),
  };
  return Object.fromEntries(Object.entries(snapshot).filter(([, v]) => v !== undefined)) as ProfileSnapshot;
}

const PREF_KEYS = new Set<string>(["prefMinAge", "prefMaxAge", "prefRegionIds", "prefNationalityIds", "prefMaritalStatuses", "prefAcceptsChildren", "prefReligiosity"]);

/** Поля, которые нужно записать в profiles при одобрении (undefined — не трогаем). */
export function snapshotToProfileUpdate(snapshot: ProfileSnapshot) {
  return Object.fromEntries(Object.entries(snapshot).filter(([k, v]) => v !== undefined && !PREF_KEYS.has(k)));
}

/** Требования к партнёру из снимка — для profile_preferences. null — в снимке их нет. */
export function snapshotToPreferences(snapshot: ProfileSnapshot) {
  if (!Object.keys(snapshot).some((k) => PREF_KEYS.has(k))) return null;
  return {
    minAge: snapshot.prefMinAge ?? 18,
    maxAge: snapshot.prefMaxAge ?? 60,
    maritalStatuses: (snapshot.prefMaritalStatuses ?? []) as ("never_married" | "divorced" | "widowed" | "married")[],
    acceptsChildren: snapshot.prefAcceptsChildren ?? null,
    religiosity: snapshot.prefReligiosity && snapshot.prefReligiosity !== "any" ? snapshot.prefReligiosity : null,
    regionIds: snapshot.prefRegionIds ?? [],
    nationalityIds: snapshot.prefNationalityIds ?? [],
  };
}
