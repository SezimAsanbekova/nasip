/**
 * Снимок анкеты, отправленный на модерацию (profile_versions.snapshot).
 * Мастер анкеты (ТЗ 3.4) пишет этот формат, модерация сравнивает версии,
 * а при одобрении поля переносятся в profiles.
 */
export type ProfileSnapshot = {
  firstName?: string;
  regionId?: string | null;
  nationalityId?: string | null;
  maritalStatus?: "never_married" | "divorced" | "widowed" | "married";
  childrenCount?: number;
  heightCm?: number | null;
  weightKg?: number | null;
  education?: string | null;
  occupation?: string | null;
  religiousPractice?: string | null;
  aboutMe?: string | null;
  readyToRelocate?: boolean;
};

/** Порядок полей при показе модератору. */
export const SNAPSHOT_FIELDS = [
  "firstName",
  "regionId",
  "nationalityId",
  "maritalStatus",
  "childrenCount",
  "heightCm",
  "weightKg",
  "education",
  "occupation",
  "religiousPractice",
  "readyToRelocate",
  "aboutMe",
] as const satisfies readonly (keyof ProfileSnapshot)[];

export type SnapshotField = (typeof SNAPSHOT_FIELDS)[number];

const MARITAL = new Set(["never_married", "divorced", "widowed", "married"]);

/** Снимок из JSON: берём только известные поля с правильными типами. */
export function parseSnapshot(value: unknown): ProfileSnapshot {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : v === null ? null : undefined);
  const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : v === null ? null : undefined);
  return {
    firstName: typeof raw.firstName === "string" ? raw.firstName : undefined,
    regionId: str(raw.regionId),
    nationalityId: str(raw.nationalityId),
    maritalStatus: typeof raw.maritalStatus === "string" && MARITAL.has(raw.maritalStatus) ? (raw.maritalStatus as ProfileSnapshot["maritalStatus"]) : undefined,
    childrenCount: typeof raw.childrenCount === "number" ? raw.childrenCount : undefined,
    heightCm: int(raw.heightCm),
    weightKg: int(raw.weightKg),
    education: str(raw.education),
    occupation: str(raw.occupation),
    religiousPractice: str(raw.religiousPractice),
    aboutMe: str(raw.aboutMe),
    readyToRelocate: typeof raw.readyToRelocate === "boolean" ? raw.readyToRelocate : undefined,
  };
}

/** Поля, которые нужно записать в profiles при одобрении (undefined — не трогаем). */
export function snapshotToProfileUpdate(snapshot: ProfileSnapshot) {
  return Object.fromEntries(Object.entries(snapshot).filter(([, v]) => v !== undefined));
}
