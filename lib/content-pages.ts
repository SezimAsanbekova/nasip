import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import type { Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";

export type PublicPage = { title: string; content: string; metaTitle: string | null; metaDescription: string | null; updatedAt: Date };

/**
 * Опубликованная страница (правила, политика, соглашение) — текст из админки,
 * раздел «Контент». Кэш сбрасывается тегом content-pages при сохранении.
 */
export async function getPublishedPage(slug: string, locale: Locale): Promise<PublicPage | null> {
  "use cache";
  cacheTag("content-pages");
  try {
    const page = await prisma.contentPage.findUnique({
      where: { slug },
      select: {
        isPublished: true,
        updatedAt: true,
        translations: { where: { languageCode: locale }, select: { title: true, content: true, metaTitle: true, metaDescription: true } },
      },
    });
    cacheLife("hours");
    const text = page?.isPublished ? page.translations[0] : undefined;
    return text && page ? { ...text, updatedAt: page.updatedAt } : null;
  } catch (error) {
    // Страница не должна падать без БД: показываем «текст готовится», ненадолго кэшируем
    cacheLife("minutes");
    console.error("[content] page: database unavailable", error);
    return null;
  }
}
