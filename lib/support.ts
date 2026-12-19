import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { getSettingString } from "@/lib/settings";

export type SupportContacts = { email: string | null; telegram: string | null };

/** «@nasip_support», «nasip_support», «t.me/nasip_support» → https://t.me/nasip_support */
function telegramUrl(value: string | null) {
  if (!value) return null;
  const name = value.trim().replace(/^https?:\/\//, "").replace(/^(t\.me|telegram\.me)\//, "").replace(/^@/, "");
  return /^[A-Za-z0-9_]{4,32}$/.test(name) ? `https://t.me/${name}` : null;
}

/**
 * Контакты поддержки — настройки support_email / support_telegram (Админка → Настройки).
 * Кэш на несколько минут: после правки в админке страница обновится сама.
 */
export async function getSupportContacts(): Promise<SupportContacts> {
  "use cache";
  cacheTag("support-contacts");
  cacheLife("minutes");
  try {
    const [email, telegram] = await Promise.all([getSettingString("support_email"), getSettingString("support_telegram")]);
    return { email: email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null, telegram: telegramUrl(telegram) };
  } catch (error) {
    console.error("[support] contacts: database unavailable", error);
    return { email: null, telegram: null };
  }
}
