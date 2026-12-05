"use server";

import type { FormState } from "@/components/admin/forms";
import { REASON_ENTITIES, SECRET_SETTINGS, WORD_CATEGORIES, WORD_LANGUAGES } from "@/lib/admin/settings";
import { writeAudit } from "@/lib/audit";
import { requireAdmin, type AdminIdentity } from "@/lib/auth/admin";
import { getRequestMeta } from "@/lib/auth/request";
import { Prisma, type ForbiddenWordCategory, type ForbiddenWordSeverity, type ModerationEntityType } from "@/lib/generated/prisma/client";
import { hasLocale, locales, type Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";
import { saveSetting } from "@/lib/settings";

const localeOf = (lang: string): Locale => (hasLocale(lang) ? lang : "ru");
const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const order = (fd: FormData) => Math.min(999, Math.max(0, Number.parseInt(text(fd, "sortOrder"), 10) || 0));
const CODE_RE = /^[a-z][a-z0-9_]{1,49}$/;

const gate = (lang: string) => requireAdmin(localeOf(lang), "settings");

async function audit(admin: AdminIdentity, action: string, entityType: string, entityId: string | null, newValues?: Prisma.InputJsonValue, reason?: string) {
  await writeAudit({ actorUserId: admin.id, actorRole: admin.role, action, entityType, entityId, newValues, reason, meta: await getRequestMeta() });
}

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

// ---------------------------------------------------------------------------
// Лимиты и бизнес-правила (ТЗ 4) — с историей изменений
// ---------------------------------------------------------------------------

export async function saveSettingAction(lang: string, key: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await gate(lang);
  const setting = await prisma.systemSetting.findUnique({ where: { settingKey: key }, select: { valueType: true } });
  if (!setting) return { error: "invalid" };
  const reason = text(fd, "reason");
  if (reason.length < 3) return { error: "reason" };

  const raw = String(fd.get("value") ?? "");
  let value: Prisma.InputJsonValue;
  switch (setting.valueType) {
    case "integer": {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 0 || n > 1_000_000_000) return { error: "integer" };
      value = n;
      break;
    }
    case "boolean":
      value = fd.get("value") === "on";
      break;
    case "json":
      try {
        value = JSON.parse(raw) as Prisma.InputJsonValue;
      } catch {
        return { error: "json" };
      }
      break;
    default:
      // Секрет: пустое поле — оставить как есть
      if (SECRET_SETTINGS.has(key) && raw.trim() === "") return { error: "secretEmpty" };
      value = raw.trim();
  }

  const changed = await saveSetting(key, value, admin.id, reason);
  if (changed) await audit(admin, "setting.update", "system_setting", null, { key, value: SECRET_SETTINGS.has(key) ? "***" : value }, reason);
  return { ok: true, message: changed ? "saved" : "unchanged" };
}

// ---------------------------------------------------------------------------
// Словарь запрещённых слов (ТЗ 3.11)
// ---------------------------------------------------------------------------

export async function saveWordAction(lang: string, id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await gate(lang);
  const phrase = text(fd, "phrase").toLowerCase();
  const language = text(fd, "language") || null;
  const category = text(fd, "category") as ForbiddenWordCategory;
  const severity = (text(fd, "severity") || "gross") as ForbiddenWordSeverity;
  const isRegex = fd.get("isRegex") === "on";
  if (phrase.length < 1 || phrase.length > 200) return { error: "phrase" };
  if (language && !(WORD_LANGUAGES as readonly string[]).includes(language)) return { error: "invalid" };
  if (!WORD_CATEGORIES.includes(category) || (severity !== "gross" && severity !== "borderline")) return { error: "invalid" };
  if (isRegex) {
    try {
      new RegExp(phrase, "iu");
    } catch {
      return { error: "regex" };
    }
  }
  // NULL в уникальном индексе не сравнивается — дубликат «для всех языков» проверяем сами
  const duplicate = await prisma.forbiddenWord.findFirst({ where: { phrase, language, ...(id ? { id: { not: id } } : {}) }, select: { id: true } });
  if (duplicate) return { error: "duplicate" };

  const data = { phrase, language, category, severity, isRegex, isActive: id ? fd.get("isActive") === "on" : true };
  try {
    const word = id
      ? await prisma.forbiddenWord.update({ where: { id }, data, select: { id: true } })
      : await prisma.forbiddenWord.create({ data: { ...data, createdById: admin.id }, select: { id: true } });
    await audit(admin, id ? "forbidden_word.update" : "forbidden_word.create", "forbidden_word", word.id, { phrase, category, severity });
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "duplicate" };
    throw e;
  }
  return { ok: true, message: "saved" };
}

export async function deleteWordAction(lang: string, id: string): Promise<FormState> {
  const admin = await gate(lang);
  const word = await prisma.forbiddenWord.delete({ where: { id }, select: { phrase: true } }).catch(() => null);
  if (word) await audit(admin, "forbidden_word.delete", "forbidden_word", id, { phrase: word.phrase });
  return { ok: true, message: "deleted" };
}

// ---------------------------------------------------------------------------
// Справочники: национальности и регионы (RU/KG)
// ---------------------------------------------------------------------------

function readNames(fd: FormData) {
  const values = Object.fromEntries(locales.map((l) => [l, text(fd, `name_${l}`)]));
  return locales.every((l) => values[l].length >= 2 && values[l].length <= 150) ? values : null;
}

export async function saveNationalityAction(lang: string, id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await gate(lang);
  const code = text(fd, "code").toLowerCase();
  const nameValues = readNames(fd);
  if (!CODE_RE.test(code)) return { error: "code" };
  if (!nameValues) return { error: "translations" };
  const data = { code, sortOrder: order(fd), isActive: fd.get("isActive") === "on" };
  try {
    const savedId = await prisma.$transaction(async (tx) => {
      const row = id ? await tx.nationality.update({ where: { id }, data, select: { id: true } }) : await tx.nationality.create({ data, select: { id: true } });
      for (const languageCode of locales) {
        await tx.nationalityTranslation.upsert({
          where: { nationalityId_languageCode: { nationalityId: row.id, languageCode } },
          update: { name: nameValues[languageCode] },
          create: { nationalityId: row.id, languageCode, name: nameValues[languageCode] },
        });
      }
      return row.id;
    });
    await audit(admin, id ? "nationality.update" : "nationality.create", "nationality", savedId, { code, ...nameValues });
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "codeTaken" };
    throw e;
  }
  return { ok: true, message: "saved" };
}

export async function saveRegionAction(lang: string, id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await gate(lang);
  const code = text(fd, "code").toLowerCase();
  const parentId = text(fd, "parentId") || null;
  const nameValues = readNames(fd);
  if (!CODE_RE.test(code)) return { error: "code" };
  if (!nameValues) return { error: "translations" };
  if (parentId && (parentId === id || !(await prisma.region.count({ where: { id: parentId } })))) return { error: "invalid" };
  const data = { code, parentId, sortOrder: order(fd), isActive: fd.get("isActive") === "on" };
  try {
    const savedId = await prisma.$transaction(async (tx) => {
      const row = id ? await tx.region.update({ where: { id }, data, select: { id: true } }) : await tx.region.create({ data, select: { id: true } });
      for (const languageCode of locales) {
        await tx.regionTranslation.upsert({
          where: { regionId_languageCode: { regionId: row.id, languageCode } },
          update: { name: nameValues[languageCode] },
          create: { regionId: row.id, languageCode, name: nameValues[languageCode] },
        });
      }
      return row.id;
    });
    await audit(admin, id ? "region.update" : "region.create", "region", savedId, { code, ...nameValues });
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "codeTaken" };
    throw e;
  }
  return { ok: true, message: "saved" };
}

// ---------------------------------------------------------------------------
// Причины отказа модерации
// ---------------------------------------------------------------------------

export async function saveReasonAction(lang: string, id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await gate(lang);
  const code = text(fd, "code").toLowerCase();
  const nameValues = Object.fromEntries(locales.map((l) => [l, text(fd, `name_${l}`)]));
  const entityTypes = fd.getAll("entityTypes").map(String).filter((e): e is ModerationEntityType => (REASON_ENTITIES as readonly string[]).includes(e));
  if (!CODE_RE.test(code)) return { error: "code" };
  if (locales.some((l) => nameValues[l].length < 2 || nameValues[l].length > 200)) return { error: "translations" };
  if (entityTypes.length === 0) return { error: "entities" };
  const data = { code, entityTypes, sortOrder: order(fd), isActive: fd.get("isActive") === "on" };
  try {
    const savedId = await prisma.$transaction(async (tx) => {
      const row = id ? await tx.rejectionReason.update({ where: { id }, data, select: { id: true } }) : await tx.rejectionReason.create({ data, select: { id: true } });
      for (const languageCode of locales) {
        await tx.rejectionReasonTranslation.upsert({
          where: { reasonId_languageCode: { reasonId: row.id, languageCode } },
          update: { name: nameValues[languageCode] },
          create: { reasonId: row.id, languageCode, name: nameValues[languageCode] },
        });
      }
      return row.id;
    });
    await audit(admin, id ? "rejection_reason.update" : "rejection_reason.create", "rejection_reason", savedId, { code, entityTypes });
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "codeTaken" };
    throw e;
  }
  return { ok: true, message: "saved" };
}

// ---------------------------------------------------------------------------
// Feature flags
// ---------------------------------------------------------------------------

export async function toggleFlagAction(lang: string, id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await gate(lang);
  const isEnabled = text(fd, "enabled") === "1";
  const flag = await prisma.featureFlag.update({ where: { id }, data: { isEnabled, updatedById: admin.id }, select: { featureKey: true } });
  await audit(admin, "feature_flag.update", "feature_flag", id, { key: flag.featureKey, isEnabled });
  return { ok: true, message: "saved" };
}
