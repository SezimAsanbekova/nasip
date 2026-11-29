import "server-only";

import type { Locale } from "./config";
import type { Dictionary } from "./dictionaries/ru";

const dictionaries: Record<Locale, () => Promise<Dictionary>> = {
  ru: () => import("./dictionaries/ru").then((m) => m.default),
  kg: () => import("./dictionaries/kg").then((m) => m.default),
};

export const getDictionary = (locale: Locale) => dictionaries[locale]();
export type { Dictionary };
