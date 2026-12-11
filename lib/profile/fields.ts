/**
 * Поля мастера анкеты (ТЗ 3.4): варианты ответов, обязательность, проверка и
 * процент заполненности. Модуль без серверных зависимостей — одни и те же правила
 * в браузере (подсказки) и на сервере (окончательная проверка).
 */

export const OPTIONS = {
  maritalStatus: ["never_married", "divorced", "widowed"],
  desiredChildren: ["one_two", "three_four", "many", "as_allah_wills", "none"],
  madhab: ["hanafi", "shafii", "maliki", "hanbali", "other"],
  religiousPractice: ["five_times", "sometimes", "starting"],
  quranReading: ["fluent", "learning", "no"],
  hijab: ["yes", "planning", "no"],
  beard: ["yes", "planning", "no"],
  wifeWork: ["yes", "after_children", "discuss", "no"],
  education: ["secondary", "vocational", "higher", "postgraduate", "religious"],
  employment: ["employed", "self_employed", "student", "not_working"],
  languages: ["ky", "ru", "uz", "kk", "en", "tr", "ar", "other"],
  housing: ["own", "with_parents", "rent"],
  prefReligiosity: ["any", "five_times", "sometimes"],
} as const;

export type OptionField = keyof typeof OPTIONS;

/** Ограничения чисел и текстов (совпадают с CHECK в БД, где они есть). */
export const LIMITS = {
  heightCm: [120, 250],
  weightKg: [30, 300],
  childrenCount: [0, 20],
  age: [18, 99],
  aboutMe: [100, 1000],
  interests: 500,
  city: 100,
  other: 100,
  occupation: 150,
} as const;

/** Данные мастера — тот же плоский формат, что снимок для модерации (lib/profile/snapshot.ts). */
export type ProfileData = {
  firstName?: string;
  /** Страна проживания; область (regionId) — только для Кыргызстана */
  countryCode?: string;
  regionId?: string | null;
  city?: string | null;
  district?: string | null;
  nationalityId?: string | null;
  nationalityOther?: string | null;
  heightCm?: number | null;
  weightKg?: number | null;
  readyToRelocate?: boolean;
  maritalStatus?: "never_married" | "divorced" | "widowed" | "married";
  childrenCount?: number;
  childrenLiveTogether?: boolean | null;
  desiredChildren?: string | null;
  madhab?: string | null;
  madhabOther?: string | null;
  religiousPractice?: string | null;
  quranReading?: string | null;
  hijab?: string | null;
  beard?: string | null;
  wifeWork?: string | null;
  education?: string | null;
  occupation?: string | null;
  employment?: string | null;
  languages?: string[];
  languagesOther?: string | null;
  housing?: string | null;
  aboutMe?: string | null;
  interests?: string | null;
  prefMinAge?: number;
  prefMaxAge?: number;
  prefRegionIds?: string[];
  prefNationalityIds?: string[];
  prefMaritalStatuses?: string[];
  /** null — не важно */
  prefAcceptsChildren?: boolean | null;
  prefReligiosity?: string | null;
};

/** Шаги мастера и их поля (для перехода к шагу с ошибкой). */
export const STEPS = [
  { key: "basic", fields: ["firstName", "countryCode", "regionId", "city", "district", "nationalityId", "nationalityOther", "heightCm", "weightKg", "readyToRelocate"] },
  { key: "family", fields: ["maritalStatus", "childrenCount", "childrenLiveTogether", "desiredChildren"] },
  { key: "religion", fields: ["madhab", "madhabOther", "religiousPractice", "quranReading", "hijab", "beard", "wifeWork"] },
  { key: "work", fields: ["education", "occupation", "employment", "languages", "languagesOther", "housing"] },
  { key: "about", fields: ["aboutMe", "interests", "prefMinAge", "prefMaxAge", "prefRegionIds", "prefNationalityIds", "prefMaritalStatuses", "prefAcceptsChildren", "prefReligiosity"] },
  { key: "photos", fields: [] },
] as const satisfies readonly { key: string; fields: readonly (keyof ProfileData)[] }[];

export type StepKey = (typeof STEPS)[number]["key"];

export type FieldError = "required" | "invalid" | "too_short" | "too_long" | "age_range";
export type FieldErrors = Partial<Record<keyof ProfileData, FieldError>>;

const NAME_RE = /^[\p{L}][\p{L}\s'’-]{1,49}$/u;
const isOption = (field: OptionField, value: unknown) => typeof value === "string" && (OPTIONS[field] as readonly string[]).includes(value);
const blank = (value: unknown) => value === undefined || value === null || (typeof value === "string" && value.trim() === "");

/**
 * Проверка перед отправкой на модерацию. Обязательные поля — со звёздочкой в ТЗ:
 * имя, область и город, семейное положение, дети, намаз, образование, «о себе»,
 * требования к партнёру (возраст).
 */
export function validateProfile(data: ProfileData, genderId: number): FieldErrors {
  const errors: FieldErrors = {};
  const need = (field: keyof ProfileData) => {
    if (blank(data[field])) errors[field] = "required";
  };

  if (!data.firstName || !NAME_RE.test(data.firstName.trim())) errors.firstName = data.firstName ? "invalid" : "required";
  // Область спрашиваем только у живущих в Кыргызстане; за границей достаточно города
  if (!data.countryCode) errors.countryCode = "required";
  else if (data.countryCode === "KG") need("regionId");
  need("city");
  if (data.city && data.city.length > LIMITS.city) errors.city = "too_long";
  for (const field of ["district", "nationalityOther", "madhabOther", "languagesOther"] as const) {
    if ((data[field]?.length ?? 0) > LIMITS.other) errors[field] = "too_long";
  }
  // Выбрано «Другое» — свой вариант обязателен
  if (data.madhab === "other" && blank(data.madhabOther)) errors.madhabOther = "required";
  if (data.languages?.includes("other") && blank(data.languagesOther)) errors.languagesOther = "required";
  if (!isOption("maritalStatus", data.maritalStatus)) errors.maritalStatus = "required";
  if (data.childrenCount === undefined || data.childrenCount < LIMITS.childrenCount[0] || data.childrenCount > LIMITS.childrenCount[1]) errors.childrenCount = "required";
  if (!isOption("religiousPractice", data.religiousPractice)) errors.religiousPractice = "required";
  if (!isOption("education", data.education)) errors.education = "required";

  const about = data.aboutMe?.trim() ?? "";
  if (!about) errors.aboutMe = "required";
  else if (about.length < LIMITS.aboutMe[0]) errors.aboutMe = "too_short";
  else if (about.length > LIMITS.aboutMe[1]) errors.aboutMe = "too_long";
  if ((data.interests?.length ?? 0) > LIMITS.interests) errors.interests = "too_long";

  const [minAge, maxAge] = LIMITS.age;
  if (data.prefMinAge === undefined || data.prefMaxAge === undefined) errors.prefMinAge = "required";
  else if (data.prefMinAge < minAge || data.prefMaxAge > maxAge || data.prefMinAge > data.prefMaxAge) errors.prefMinAge = "age_range";

  const range = (field: "heightCm" | "weightKg") => {
    const v = data[field];
    if (v !== null && v !== undefined && (v < LIMITS[field][0] || v > LIMITS[field][1])) errors[field] = "invalid";
  };
  range("heightCm");
  range("weightKg");

  // Хиджаб — вопрос только для женщин, борода — только для мужчин (ТЗ 3.4)
  if (genderId === 2 && data.beard) errors.beard = "invalid";
  if (genderId === 1 && data.hijab) errors.hijab = "invalid";
  return errors;
}

/** Первый шаг, на котором есть ошибка. */
export function firstStepWithError(errors: FieldErrors): StepKey | null {
  for (const step of STEPS) if (step.fields.some((f) => errors[f as keyof ProfileData])) return step.key;
  return null;
}

/**
 * Процент заполненности (ТЗ 3.4: показывается в кабинете и влияет на выдачу).
 * Учитываются поля, которые человек мог заполнить, и наличие фото.
 */
export function completionPercent(data: ProfileData, genderId: number, hasPhoto: boolean) {
  const fields: (keyof ProfileData)[] = [
    "firstName", data.countryCode && data.countryCode !== "KG" ? "countryCode" : "regionId", "city", "nationalityId", "heightCm", "weightKg",
    "maritalStatus", "desiredChildren",
    "madhab", "religiousPractice", "quranReading", genderId === 2 ? "hijab" : "beard", "wifeWork",
    "education", "occupation", "employment", "housing",
    "aboutMe", "interests",
  ];
  const filled = fields.filter((f) => !blank(data[f])).length + (data.languages?.length ? 1 : 0) + (data.childrenCount !== undefined ? 1 : 0) + (hasPhoto ? 1 : 0);
  return Math.round((filled / (fields.length + 3)) * 100);
}

const CONTACT_PATTERNS = [
  /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/gi, // e-mail
  /\b(?:https?:\/\/|www\.)\S+/gi, // ссылки
  /\b[\w-]+\.(?:com|ru|kg|kz|uz|org|net|me|io)(?:\/\S*)?\b/gi, // домены без http
  /(?:^|\s)@[\w.]{3,}/g, // @ник
  // Названия мессенджеров и соцсетей; границы слова — через \p{L}, иначе кириллица не работает
  /(?<![\p{L}\d])(?:whats\s?app|telegram|instagram|insta|tiktok|imo|viber|facebook|vk|ватсап|вотсап|ватцап|телеграм|телега|инстаграм|инста|тикток|вайбер)(?![\p{L}\d])/giu,
];

/** ТЗ 3.4: контакты в текстах анкеты запрещены — вырезаем. removed — было что вырезать. */
export function stripContacts(text: string): { text: string; removed: boolean } {
  let result = text;
  for (const pattern of CONTACT_PATTERNS) result = result.replace(pattern, (m) => (m.startsWith(" ") ? " " : ""));
  // Телефон — от 9 цифр подряд (с пробелами, скобками, дефисами); годы вроде «2010-2015» не трогаем
  result = result.replace(/\+?\d[\d\s()-]{7,}\d/g, (m) => (m.replace(/\D/g, "").length >= 9 ? "" : m));
  result = result.replace(/[ \t]{2,}/g, " ").replace(/[ \t]+([.,!?;:])/g, "$1").trim();
  return { text: result, removed: result !== text.trim() };
}

export const hasContacts = (text: string) => stripContacts(text).removed;

// ---------------------------------------------------------------------------
// «Свой вариант», который уже есть в списке: «Турецкий» в поле «Другой язык»
// ---------------------------------------------------------------------------

/** Названия вариантов на русском, кыргызском и английском (в нижнем регистре). */
const ALIASES: Partial<Record<OptionField, Record<string, string[]>>> = {
  languages: {
    ky: ["кыргызский", "киргизский", "кыргызча", "кыргыз тили", "kyrgyz"],
    ru: ["русский", "орусча", "орус тили", "russian"],
    uz: ["узбекский", "өзбекче", "озбекче", "өзбек тили", "uzbek"],
    kk: ["казахский", "казакча", "казак тили", "kazakh"],
    en: ["английский", "англисче", "англис тили", "english"],
    tr: ["турецкий", "түркчө", "туркчо", "түрк тили", "turkish"],
    ar: ["арабский", "арабча", "араб тили", "arabic"],
  },
  madhab: {
    hanafi: ["ханафитский", "ханафи", "ханафит", "ханафия", "hanafi"],
    shafii: ["шафиитский", "шафии", "шафиит", "шафиия", "shafii", "shafi"],
    maliki: ["маликитский", "малики", "маликит", "маликия", "maliki"],
    hanbali: ["ханбалитский", "ханбали", "ханбалит", "ханбалия", "hanbali"],
  },
};

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/(?<![\p{L}])(?:язык|языки|тили|мазхаб)(?![\p{L}])/gu, "")
    .replace(/[.!"«»]/g, "")
    .trim();

/**
 * Разбирает «свой вариант» на части (через запятую, «и», «/»). Части, которые уже есть
 * в списке, возвращаются кодами (их нужно отметить), остальное — текстом.
 */
export function splitKnownOptions(field: "languages" | "madhab", text: string): { codes: string[]; rest: string } {
  const aliases = ALIASES[field] ?? {};
  const codes: string[] = [];
  const rest: string[] = [];
  for (const part of text.split(/[,;/]|\s+и\s+|\s+жана\s+/u)) {
    const key = normalize(part);
    if (!key) continue;
    const code = Object.keys(aliases).find((c) => aliases[c].some((a) => normalize(a) === key));
    if (code) {
      if (!codes.includes(code)) codes.push(code);
    } else rest.push(part.trim());
  }
  return { codes, rest: rest.join(", ") };
}

/** Варианты написания названия из справочника: «Турок / турчанка» → турок, турчанка; «Кыргыз(ка)» → кыргыз, кыргызка. */
export function nameVariants(name: string): string[] {
  const variants = new Set<string>();
  for (const part of name.split("/")) {
    const p = part.trim();
    const base = p.replace(/\(.*?\)/g, "").trim();
    variants.add(normalize(base));
    const suffix = p.match(/\((.*?)\)/)?.[1];
    if (suffix) variants.add(normalize(base + suffix));
  }
  variants.delete("");
  return [...variants];
}
