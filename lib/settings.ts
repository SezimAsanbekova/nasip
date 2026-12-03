import "server-only";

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
