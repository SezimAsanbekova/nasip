"use server";

import { updateTag } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/admin/forms";
import { writeAudit } from "@/lib/audit";
import { requireAdmin, type AdminIdentity } from "@/lib/auth/admin";
import { getRequestMeta } from "@/lib/auth/request";
import { Prisma, type LandingCounterCode, type SuccessStoryStatus } from "@/lib/generated/prisma/client";
import { hasLocale, locales, type Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";

const localeOf = (lang: string): Locale => (hasLocale(lang) ? lang : "ru");
const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const order = (fd: FormData) => Math.min(999, Math.max(0, Number.parseInt(text(fd, "sortOrder"), 10) || 0));
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

async function gate(lang: string) {
  return requireAdmin(localeOf(lang), "content");
}

async function audit(admin: AdminIdentity, action: string, entityType: string, entityId: string, newValues?: Prisma.InputJsonValue) {
  await writeAudit({ actorUserId: admin.id, actorRole: admin.role, action, entityType, entityId, newValues, meta: await getRequestMeta() });
}

// ---------------------------------------------------------------------------
// FAQ
// ---------------------------------------------------------------------------

export async function saveFaqCategoryAction(lang: string, id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await gate(lang);
  const names = Object.fromEntries(locales.map((l) => [l, text(fd, `name_${l}`)]));
  if (locales.some((l) => names[l].length < 2 || names[l].length > 255)) return { error: "translations" };
  const data = { sortOrder: order(fd), isActive: fd.get("isActive") === "on" };

  const categoryId = await prisma.$transaction(async (tx) => {
    const category = id ? await tx.faqCategory.update({ where: { id }, data, select: { id: true } }) : await tx.faqCategory.create({ data, select: { id: true } });
    for (const languageCode of locales) {
      await tx.faqCategoryTranslation.upsert({
        where: { categoryId_languageCode: { categoryId: category.id, languageCode } },
        update: { name: names[languageCode] },
        create: { categoryId: category.id, languageCode, name: names[languageCode] },
      });
    }
    return category.id;
  });
  updateTag("landing-faq");
  await audit(admin, id ? "faq_category.update" : "faq_category.create", "faq_category", categoryId, names);
  return { ok: true, message: "saved" };
}

export async function saveFaqItemAction(lang: string, id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await gate(lang);
  const categoryId = text(fd, "categoryId");
  const content = Object.fromEntries(locales.map((l) => [l, { question: text(fd, `question_${l}`), answer: text(fd, `answer_${l}`) }]));
  if (locales.some((l) => content[l].question.length < 3 || content[l].question.length > 500 || content[l].answer.length < 3)) return { error: "translations" };
  if (!(await prisma.faqCategory.count({ where: { id: categoryId } }))) return { error: "invalid" };
  const data = { categoryId, sortOrder: order(fd), isActive: fd.get("isActive") === "on" };

  const itemId = await prisma.$transaction(async (tx) => {
    const item = id ? await tx.faqItem.update({ where: { id }, data, select: { id: true } }) : await tx.faqItem.create({ data, select: { id: true } });
    for (const languageCode of locales) {
      await tx.faqTranslation.upsert({
        where: { faqItemId_languageCode: { faqItemId: item.id, languageCode } },
        update: content[languageCode],
        create: { faqItemId: item.id, languageCode, ...content[languageCode] },
      });
    }
    return item.id;
  });
  updateTag("landing-faq");
  await audit(admin, id ? "faq.update" : "faq.create", "faq_item", itemId);
  return { ok: true, message: "saved" };
}

export async function deleteFaqItemAction(lang: string, id: string): Promise<FormState> {
  const admin = await gate(lang);
  await prisma.faqItem.deleteMany({ where: { id } });
  updateTag("landing-faq");
  await audit(admin, "faq.delete", "faq_item", id);
  return { ok: true, message: "deleted" };
}

// ---------------------------------------------------------------------------
// Страницы (правила, политика конфиденциальности, соглашение…)
// ---------------------------------------------------------------------------

export async function savePageAction(lang: string, id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(lang);
  const admin = await gate(lang);
  const slug = text(fd, "slug").toLowerCase();
  const pageType = text(fd, "pageType").toLowerCase();
  if (!SLUG_RE.test(slug) || slug.length > 150) return { error: "slug" };
  if (!SLUG_RE.test(pageType) || pageType.length > 50) return { error: "pageType" };
  const content = Object.fromEntries(
    locales.map((l) => [
      l,
      {
        title: text(fd, `title_${l}`),
        content: text(fd, `content_${l}`),
        metaTitle: text(fd, `metaTitle_${l}`) || null,
        metaDescription: text(fd, `metaDescription_${l}`) || null,
      },
    ]),
  );
  if (locales.some((l) => content[l].title.length < 2 || content[l].title.length > 255 || content[l].content.length < 10)) return { error: "translations" };
  const data = { slug, pageType, isPublished: fd.get("isPublished") === "on" };

  let pageId: string;
  try {
    pageId = await prisma.$transaction(async (tx) => {
      const page = id
        ? await tx.contentPage.update({ where: { id }, data, select: { id: true } })
        : await tx.contentPage.create({ data: { ...data, createdById: admin.id }, select: { id: true } });
      for (const languageCode of locales) {
        await tx.contentPageTranslation.upsert({
          where: { pageId_languageCode: { pageId: page.id, languageCode } },
          update: content[languageCode],
          create: { pageId: page.id, languageCode, ...content[languageCode] },
        });
      }
      return page.id;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "slugTaken" };
    throw error;
  }
  updateTag("content-pages");
  await audit(admin, id ? "page.update" : "page.create", "content_page", pageId, { slug, isPublished: data.isPublished });
  if (!id) redirect(`/${locale}/admin/content/pages/${pageId}?saved=1`);
  return { ok: true, message: "saved" };
}

// ---------------------------------------------------------------------------
// Истории успеха (только с согласия обоих — триггер БД)
// ---------------------------------------------------------------------------

const STORY_TRANSITIONS: Record<string, SuccessStoryStatus> = { approve: "approved", publish: "published", unpublish: "approved", reject: "rejected" };

export async function storyStatusAction(lang: string, id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await gate(lang);
  const status = STORY_TRANSITIONS[text(fd, "transition")];
  if (!status) return { error: "invalid" };
  try {
    await prisma.successStory.update({
      where: { id },
      data: { status, publishedAt: status === "published" ? new Date() : status === "approved" ? null : undefined },
    });
  } catch (error) {
    // Триггер success_stories_require_consent: без согласия обоих публиковать нельзя
    if (error instanceof Error && error.message.includes("success_stories_consent_chk")) return { error: "consent" };
    if (error instanceof Error && /consent|participants/.test(error.message)) return { error: "consent" };
    throw error;
  }
  updateTag("landing-stories");
  await audit(admin, `story.${text(fd, "transition")}`, "success_story", id, { status });
  return { ok: true, message: "saved" };
}

export async function saveStoryTextAction(lang: string, id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await gate(lang);
  const content = Object.fromEntries(locales.map((l) => [l, { title: text(fd, `title_${l}`), storyText: text(fd, `text_${l}`) }]));
  if (locales.some((l) => content[l].title.length < 2 || content[l].title.length > 255 || content[l].storyText.length < 10)) return { error: "translations" };
  await prisma.$transaction(async (tx) => {
    for (const languageCode of locales) {
      await tx.successStoryTranslation.upsert({
        where: { storyId_languageCode: { storyId: id, languageCode } },
        update: content[languageCode],
        create: { storyId: id, languageCode, ...content[languageCode] },
      });
    }
  });
  updateTag("landing-stories");
  await audit(admin, "story.update_text", "success_story", id);
  return { ok: true, message: "saved" };
}

// ---------------------------------------------------------------------------
// Счётчики лендинга (ТЗ 3.1: показываются после порога, заданного админом)
// ---------------------------------------------------------------------------

export async function saveCountersAction(lang: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await gate(lang);
  const codes: LandingCounterCode[] = ["users", "matches", "marriages"];
  const values = codes.map((code) => ({
    code,
    isEnabled: fd.get(`enabled_${code}`) === "on",
    minimumThreshold: Math.max(0, Math.min(1_000_000, Number.parseInt(text(fd, `threshold_${code}`), 10) || 0)),
  }));
  await prisma.$transaction(
    values.map((v) =>
      prisma.landingCounterSetting.upsert({
        where: { counterCode: v.code },
        update: { isEnabled: v.isEnabled, minimumThreshold: v.minimumThreshold },
        create: { counterCode: v.code, isEnabled: v.isEnabled, minimumThreshold: v.minimumThreshold },
      }),
    ),
  );
  updateTag("landing-counters");
  await audit(admin, "landing_counters.update", "landing_counters", admin.id, values);
  return { ok: true, message: "saved" };
}
