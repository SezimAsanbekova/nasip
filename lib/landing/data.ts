import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { Locale } from "@/lib/i18n/config";

export type FaqEntry = { id: string; question: string; answer: string };
export type CounterEntry = { code: "users" | "matches" | "marriages"; value: number };
export type StoryEntry = {
  id: string;
  title: string;
  text: string;
  isAnonymous: boolean;
  marriageYear: number | null;
};

/**
 * Лендинг не должен падать, если БД недоступна: секции с данными просто
 * скрываются, а пустой результат кэшируется ненадолго, чтобы восстановиться.
 */
function onDbError(scope: string, error: unknown) {
  cacheLife("minutes");
  console.error(`[landing] ${scope}: database unavailable`, error);
}

export async function getFaq(locale: Locale): Promise<FaqEntry[]> {
  "use cache";
  cacheTag("landing-faq");
  try {
    const items = await prisma.faqItem.findMany({
      where: { isActive: true, category: { isActive: true } },
      orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }],
      select: {
        id: true,
        translations: {
          where: { languageCode: locale },
          select: { question: true, answer: true },
        },
      },
    });
    cacheLife("hours");
    return items
      .filter((item) => item.translations.length > 0)
      .map((item) => ({ id: item.id, ...item.translations[0] }));
  } catch (error) {
    onDbError("faq", error);
    return [];
  }
}

/** Публичные счётчики: показываются, только если включены и достигли порога. */
export async function getCounters(): Promise<CounterEntry[]> {
  "use cache";
  cacheTag("landing-counters");
  try {
    const settings = await prisma.landingCounterSetting.findMany({
      where: { isEnabled: true },
    });
    if (settings.length === 0) {
      cacheLife("hours");
      return [];
    }

    const counts: Record<CounterEntry["code"], () => Promise<number>> = {
      users: () =>
        prisma.profile.count({ where: { moderationStatus: "approved" } }),
      matches: () => prisma.match.count(),
      marriages: () =>
        prisma.successStory.count({ where: { marriageDate: { not: null } } }),
    };

    const result = await Promise.all(
      settings.map(async (s) => ({
        code: s.counterCode,
        value: await counts[s.counterCode](),
        threshold: s.minimumThreshold,
      })),
    );
    cacheLife("hours");
    const order: CounterEntry["code"][] = ["users", "matches", "marriages"];
    return result
      .filter((c) => c.value >= c.threshold)
      .sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code))
      .map(({ code, value }) => ({ code, value }));
  } catch (error) {
    onDbError("counters", error);
    return [];
  }
}

/** Только опубликованные истории (публикация возможна лишь при согласии обоих — триггер БД). */
export async function getStories(locale: Locale): Promise<StoryEntry[]> {
  "use cache";
  cacheTag("landing-stories");
  try {
    const stories = await prisma.successStory.findMany({
      where: { status: "published", translations: { some: { languageCode: locale } } },
      orderBy: { publishedAt: "desc" },
      take: 3,
      select: {
        id: true,
        isAnonymous: true,
        marriageDate: true,
        translations: {
          where: { languageCode: locale },
          select: { title: true, storyText: true },
        },
      },
    });
    cacheLife("hours");
    return stories.map((s) => ({
      id: s.id,
      title: s.translations[0].title,
      text: s.translations[0].storyText,
      isAnonymous: s.isAnonymous,
      marriageYear: s.marriageDate?.getUTCFullYear() ?? null,
    }));
  } catch (error) {
    onDbError("stories", error);
    return [];
  }
}
