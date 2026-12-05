import "server-only";

import type { ForbiddenWordCategory, ModerationEntityType } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export const SETTINGS_TABS = ["limits", "words", "nationalities", "regions", "reasons", "flags"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];
export const WORD_CATEGORIES = ["profanity", "sexual", "insult", "nationalism", "scam", "contacts"] as const satisfies readonly ForbiddenWordCategory[];
export const WORD_LANGUAGES = ["ky", "ru", "uz", "translit"] as const;
export const REASON_ENTITIES = ["profile", "photo", "verification"] as const satisfies readonly ModerationEntityType[];
/** Секреты не показываются в интерфейсе — только «задано / не задано». */
export const SECRET_SETTINGS = new Set(["ADMIN_TELEGRAM_BOT_TOKEN"]);

type Named = { languageCode: string; name: string };
const names = (rows: Named[]) => Object.fromEntries(rows.map((r) => [r.languageCode, r.name])) as Partial<Record<"ru" | "kg", string>>;

export async function listSettings() {
  const rows = await prisma.systemSetting.findMany({
    orderBy: { settingKey: "asc" },
    select: {
      id: true,
      settingKey: true,
      settingValue: true,
      valueType: true,
      description: true,
      updatedAt: true,
      updatedBy: { select: { email: true, staffProfile: { select: { displayName: true } } } },
      history: {
        orderBy: { changedAt: "desc" },
        take: 5,
        select: { oldValue: true, newValue: true, changeReason: true, changedAt: true, changedBy: { select: { email: true, staffProfile: { select: { displayName: true } } } } },
      },
    },
  });
  return rows.map((r) =>
    SECRET_SETTINGS.has(r.settingKey)
      ? { ...r, secret: true, isSet: typeof r.settingValue === "string" && r.settingValue.length > 0, settingValue: null, history: [] }
      : { ...r, secret: false, isSet: true },
  );
}

export async function listWords(category: ForbiddenWordCategory | null, q: string) {
  return prisma.forbiddenWord.findMany({
    where: { ...(category ? { category } : {}), ...(q ? { phrase: { contains: q.toLowerCase(), mode: "insensitive" } } : {}) },
    orderBy: [{ category: "asc" }, { phrase: "asc" }],
    take: 300,
    select: { id: true, phrase: true, language: true, category: true, severity: true, isRegex: true, isActive: true },
  });
}

export async function listNationalities() {
  const rows = await prisma.nationality.findMany({
    orderBy: { sortOrder: "asc" },
    select: { id: true, code: true, isActive: true, sortOrder: true, translations: { select: { languageCode: true, name: true } }, _count: { select: { profiles: true } } },
  });
  return rows.map((r) => ({ ...r, names: names(r.translations) }));
}

export async function listRegions() {
  const rows = await prisma.region.findMany({
    orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }],
    select: { id: true, code: true, parentId: true, isActive: true, sortOrder: true, translations: { select: { languageCode: true, name: true } }, _count: { select: { profiles: true } } },
  });
  return rows.map((r) => ({ ...r, names: names(r.translations) }));
}

export async function listReasons() {
  const rows = await prisma.rejectionReason.findMany({
    orderBy: { sortOrder: "asc" },
    select: { id: true, code: true, entityTypes: true, isActive: true, sortOrder: true, translations: { select: { languageCode: true, name: true } }, _count: { select: { decisions: true } } },
  });
  return rows.map((r) => ({ ...r, names: names(r.translations) }));
}

export async function listFlags() {
  return prisma.featureFlag.findMany({ orderBy: { featureKey: "asc" }, select: { id: true, featureKey: true, name: true, isEnabled: true, updatedAt: true } });
}
