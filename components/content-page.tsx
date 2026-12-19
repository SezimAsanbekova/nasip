import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminLangSwitch } from "@/components/admin/lang-switch";
import { LogoMark } from "@/components/landing/header";
import { getPublishedPage } from "@/lib/content-pages";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

/** Правила, политика конфиденциальности, соглашение, оферта — текст публикует администратор (раздел «Контент»). */
export type ContentSlug = "rules" | "privacy" | "terms" | "offer";

export async function contentPageMetadata(slug: ContentSlug, langParam: string): Promise<Metadata> {
  if (!hasLocale(langParam)) return {};
  const [dict, page] = await Promise.all([getDictionary(langParam), getPublishedPage(slug, langParam)]);
  return {
    title: `${page?.metaTitle ?? page?.title ?? dict.footer.links[slug]} — Nasip`,
    description: page?.metaDescription ?? undefined,
    alternates: { canonical: `/${langParam}/${slug}`, languages: { ru: `/ru/${slug}`, ky: `/kg/${slug}` } },
  };
}

export async function ContentPage({ slug, langParam }: { slug: ContentSlug; langParam: string }) {
  if (!hasLocale(langParam)) notFound();
  const lang = langParam;
  const [dict, page] = await Promise.all([getDictionary(lang), getPublishedPage(slug, lang)]);
  const t = dict.contentPage;
  const paragraphs = page?.content.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) ?? [];
  const updated = page ? new Intl.DateTimeFormat(htmlLang[lang], { dateStyle: "long", timeZone: "Asia/Bishkek" }).format(page.updatedAt) : null;

  return (
    <main className="min-h-screen bg-cream">
      <PublicPageHeader lang={lang} path={`/${slug}`} backLabel={t.back} langLabel={dict.nav.langLabel} />
      <article className="mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-14">
        <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{page?.title ?? dict.footer.links[slug]}</h1>
        {updated ? <p className="mt-2 text-sm text-muted">{t.updated.replace("{date}", updated)}</p> : null}
        <div className="mt-8 space-y-4 leading-relaxed text-navy/85">
          {paragraphs.length ? (
            paragraphs.map((p, i) =>
              // «## Заголовок» в тексте из админки — заголовок раздела
              p.startsWith("## ") ? (
                <h2 key={i} className="pt-4 font-display text-xl font-bold text-navy">{p.slice(3)}</h2>
              ) : (
                <p key={i} className="whitespace-pre-line">{p}</p>
              ),
            )
          ) : (
            <p className="rounded-2xl bg-blush px-5 py-4 text-muted">{t.empty}</p>
          )}
        </div>
        <p className="mt-10">
          <Link href={`/${lang}`} className="text-sm font-semibold text-rose hover:text-rose-dark">← {t.back}</Link>
        </p>
      </article>
    </main>
  );
}

/** Шапка публичных страниц (правила, документы, поддержка): логотип → главная, переключатель языка. */
export function PublicPageHeader({ lang, path, backLabel, langLabel }: { lang: Locale; path: string; backLabel: string; langLabel: string }) {
  return (
    <header className="border-b border-line bg-white/70 backdrop-blur">
      <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4 sm:px-8">
        <Link href={`/${lang}`} className="flex items-center gap-2.5" aria-label={backLabel}>
          <LogoMark className="h-9 w-9 rounded-xl shadow-md shadow-rose/25" />
          <span className="font-display text-[1.5rem] leading-none font-bold tracking-[-0.02em] text-navy-2">Nasip</span>
        </Link>
        <AdminLangSwitch lang={lang} path={path} label={langLabel} />
      </div>
    </header>
  );
}
