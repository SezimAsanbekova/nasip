import "server-only";

import type { SuccessStoryStatus } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";

/** Контент лендинга и правовых страниц на KG/RU (ТЗ 3.15 «Контент»). */

export const CONTENT_TABS = ["faq", "pages", "stories", "counters"] as const;
export type ContentTab = (typeof CONTENT_TABS)[number];
export const STORY_STATUSES = ["pending", "approved", "published", "rejected"] as const satisfies readonly SuccessStoryStatus[];

type Translated<T> = Partial<Record<"ru" | "kg", T>>;
const byLang = <T extends { languageCode: string }>(rows: T[]) => Object.fromEntries(rows.map((r) => [r.languageCode, r])) as Translated<T>;

export async function getFaqTree() {
  const categories = await prisma.faqCategory.findMany({
    orderBy: { sortOrder: "asc" },
    select: {
      id: true,
      sortOrder: true,
      isActive: true,
      translations: { select: { languageCode: true, name: true } },
      items: {
        orderBy: { sortOrder: "asc" },
        select: { id: true, sortOrder: true, isActive: true, translations: { select: { languageCode: true, question: true, answer: true } } },
      },
    },
  });
  return categories.map((c) => ({
    ...c,
    names: byLang(c.translations),
    items: c.items.map((i) => ({ ...i, text: byLang(i.translations) })),
  }));
}

export async function listPages() {
  const pages = await prisma.contentPage.findMany({
    orderBy: { slug: "asc" },
    select: { id: true, slug: true, pageType: true, isPublished: true, updatedAt: true, translations: { select: { languageCode: true, title: true } } },
  });
  return pages.map((p) => ({ ...p, titles: byLang(p.translations) }));
}

export async function getPage(id: string) {
  const page = await prisma.contentPage.findUnique({
    where: { id },
    select: {
      id: true,
      slug: true,
      pageType: true,
      isPublished: true,
      translations: { select: { languageCode: true, title: true, content: true, metaTitle: true, metaDescription: true } },
    },
  });
  return page ? { ...page, text: byLang(page.translations) } : null;
}

export async function listStories(status: SuccessStoryStatus | null) {
  const stories = await prisma.successStory.findMany({
    where: status ? { status } : {},
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      status: true,
      isAnonymous: true,
      marriageDate: true,
      publishedAt: true,
      createdAt: true,
      translations: { select: { languageCode: true, title: true, storyText: true } },
      consents: { select: { consentGiven: true, revokedAt: true } },
    },
  });
  return stories.map((s) => ({
    ...s,
    text: byLang(s.translations),
    consentCount: s.consents.filter((c) => c.consentGiven && !c.revokedAt).length,
  }));
}

export async function getCounterSettings() {
  return prisma.landingCounterSetting.findMany({ orderBy: { counterCode: "asc" } });
}
