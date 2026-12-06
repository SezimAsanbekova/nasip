import "server-only";

import { prisma } from "@/lib/prisma";

/**
 * Словарь запрещённых слов (ТЗ 3.11, редактирует админ: «Настройки» → «Запрещённые слова»).
 * Быстрая проверка без AI: слово целиком или регулярное выражение для обходов («х@рам»).
 */

type Rule = { test: (text: string) => boolean };

let cache: { rules: Rule[]; at: number } | null = null;
const CACHE_MS = 60_000;

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function rules(): Promise<Rule[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.rules;
  const words = await prisma.forbiddenWord.findMany({ where: { isActive: true }, select: { phrase: true, isRegex: true } });
  const list: Rule[] = [];
  for (const w of words) {
    try {
      // Слово целиком: границы — не буква и не цифра (\b не работает с кириллицей)
      const source = w.isRegex ? w.phrase : `(?<![\\p{L}\\d])${escape(w.phrase.trim())}(?![\\p{L}\\d])`;
      const re = new RegExp(source, "iu");
      list.push({ test: (text) => re.test(text) });
    } catch {
      // Ошибка в регулярном выражении админа не должна ломать проверку остальных слов
    }
  }
  cache = { rules: list, at: Date.now() };
  return list;
}

/** Есть ли в тексте слова из словаря. */
export async function hasForbiddenWords(...texts: (string | null | undefined)[]) {
  const list = await rules();
  const text = texts.filter(Boolean).join("\n").replace(/ё/gi, "е");
  return text ? list.some((r) => r.test(text)) : false;
}
