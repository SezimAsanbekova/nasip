/**
 * Сегмент URL совпадает с languages.code в БД ('kg', 'ru'),
 * но атрибуты lang/hreflang — по ISO 639-1: кыргызский = 'ky'
 * ('kg' в ISO — язык киконго, поисковики поняли бы его неверно).
 */
export const locales = ["ru", "kg"] as const;
export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "ru";

export const htmlLang: Record<Locale, string> = {
  ru: "ru",
  kg: "ky",
};

export const ogLocale: Record<Locale, string> = {
  ru: "ru_RU",
  kg: "ky_KG",
};

export const localeLabels: Record<Locale, string> = {
  ru: "RU",
  kg: "KG",
};

export const hasLocale = (value: string): value is Locale =>
  (locales as readonly string[]).includes(value);

export const LOCALE_COOKIE = "NEXT_LOCALE";

/** Название языка на нём самом — так его узнают в любом интерфейсе. */
export const languageNames: Record<Locale, string> = {
  ru: "Русский",
  kg: "Кыргызча",
};
