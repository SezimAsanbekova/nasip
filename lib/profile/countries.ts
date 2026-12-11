/**
 * Страна проживания (profiles.country_code). Кыргызстан — первым: для него в анкете
 * спрашивается область; для остальных стран — только город. «ZZ» — другая страна
 * (город и страну человек пишет в поле «Город»). Названия — в словарях
 * (profileForm.options.countryCode). Модуль без серверных зависимостей.
 */

export const HOME_COUNTRY = "KG";
export const OTHER_COUNTRY = "ZZ";

export const COUNTRIES = ["KG", "KZ", "RU", "UZ", "TJ", "TR", "AE", "SA", "KR", "DE", "PL", "CZ", "GB", "IT", "US", "CA", OTHER_COUNTRY] as const;

export type CountryCode = (typeof COUNTRIES)[number];

export const isCountry = (v: unknown): v is CountryCode => typeof v === "string" && (COUNTRIES as readonly string[]).includes(v);

/** Название страны для карточек; Кыргызстан и «другая страна» не показываем (город уже говорит сам за себя) */
export function abroadName(code: string | null | undefined, names: Record<CountryCode, string>) {
  return isCountry(code) && code !== HOME_COUNTRY && code !== OTHER_COUNTRY ? names[code] : null;
}
