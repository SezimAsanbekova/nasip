import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Строковое значение из system_settings. setting_value — JSON, поэтому
 * принимаем и строку ("123"), и число (123). Пустое значение = не настроено.
 */
export async function getSettingString(key: string): Promise<string | null> {
  const row = await prisma.systemSetting.findUnique({
    where: { settingKey: key },
    select: { settingValue: true },
  });
  const value = row?.settingValue;
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  return null;
}

export async function getSettingNumber(key: string): Promise<number | null> {
  const row = await prisma.systemSetting.findUnique({ where: { settingKey: key }, select: { settingValue: true } });
  const value = row?.settingValue;
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}

/**
 * Изменить настройку (ТЗ 4: значения меняются админом без релиза).
 * Старое и новое значение пишутся в system_setting_history.
 */
export async function saveSetting(key: string, value: Prisma.InputJsonValue, adminId: string, reason?: string) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.systemSetting.findUnique({ where: { settingKey: key }, select: { id: true, settingValue: true } });
    if (!current) throw new Error(`Unknown setting ${key}`);
    if (JSON.stringify(current.settingValue) === JSON.stringify(value)) return false;
    await tx.systemSetting.update({ where: { id: current.id }, data: { settingValue: value, updatedById: adminId } });
    await tx.systemSettingHistory.create({
      data: { settingId: current.id, oldValue: current.settingValue ?? Prisma.JsonNull, newValue: value, changedById: adminId, changeReason: reason ?? null },
    });
    return true;
  });
}
