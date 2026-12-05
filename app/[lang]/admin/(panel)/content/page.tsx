import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { Badge, buttonClass, Card, EmptyState, Field, FilterBar, FilterGroup, fill, inputClass, PageHeader, PanelSkeleton } from "@/components/admin/ui";
import { CONTENT_TABS, getCounterSettings, getFaqTree, listPages, listStories, STORY_STATUSES, type ContentTab } from "@/lib/admin/content";
import { requireAdmin } from "@/lib/auth/admin";
import type { SuccessStoryStatus } from "@/lib/generated/prisma/client";
import { hasLocale, htmlLang, locales, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { deleteFaqItemAction, saveCountersAction, saveFaqCategoryAction, saveFaqItemAction, saveStoryTextAction, storyStatusAction } from "./actions";

type Search = Record<string, string | string[] | undefined>;
type T = Dictionary["admin"]["content"];

/** Раскрывающаяся форма (без JS — на <details>). */
function Disclosure({ summary, children, open = false }: { summary: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details className="group rounded-2xl border border-line bg-white" open={open}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-navy">
        {summary}
        <span className="text-rose transition-transform group-open:rotate-45" aria-hidden="true">+</span>
      </summary>
      <div className="border-t border-line px-4 py-4">{children}</div>
    </details>
  );
}

function LangPair({ children }: { children: (l: Locale) => ReactNode }) {
  return <div className="grid gap-4 md:grid-cols-2">{locales.map((l) => <div key={l} className="space-y-3">{children(l)}</div>)}</div>;
}

async function FaqTab({ lang, t, messages, save }: { lang: Locale; t: T; messages: Record<string, string>; save: string }) {
  const tree = await getFaqTree();
  const categoryName = (names: Partial<Record<"ru" | "kg", { name: string }>>) => names[lang]?.name ?? names.ru?.name ?? "—";

  return (
    <div className="space-y-5">
      <Disclosure summary={t.faq.newCategory}>
        <ActionForm action={saveFaqCategoryAction.bind(null, lang, null)} messages={messages} className="space-y-3" resetOnSuccess>
          <LangPair>{(l) => <Field label={`${t.faq.categoryName} · ${t.langs[l]}`}><input name={`name_${l}`} required maxLength={255} className={inputClass} /></Field>}</LangPair>
          <div className="flex flex-wrap items-end gap-4">
            <Field label={t.sortOrder}><input name="sortOrder" type="number" min={0} max={999} defaultValue={tree.length + 1} className={`${inputClass} w-28`} /></Field>
            <label className="flex items-center gap-2 pb-2.5 text-sm text-navy"><input type="checkbox" name="isActive" defaultChecked className="accent-rose" /> {t.active}</label>
            <SubmitButton className={buttonClass.primary}>{save}</SubmitButton>
          </div>
        </ActionForm>
      </Disclosure>

      {tree.length === 0 ? <EmptyState>{t.faq.noCategories}</EmptyState> : null}

      {tree.map((category) => (
        <Card
          key={category.id}
          title={categoryName(category.names)}
          actions={!category.isActive ? <Badge>{t.hidden}</Badge> : null}
        >
          <div className="space-y-2">
            <Disclosure summary={<span className="text-muted">{t.edit}: {t.faq.categoryName.toLowerCase()}</span>}>
              <ActionForm action={saveFaqCategoryAction.bind(null, lang, category.id)} messages={messages} className="space-y-3">
                <LangPair>{(l) => <Field label={`${t.faq.categoryName} · ${t.langs[l]}`}><input name={`name_${l}`} required maxLength={255} defaultValue={category.names[l]?.name ?? ""} className={inputClass} /></Field>}</LangPair>
                <div className="flex flex-wrap items-end gap-4">
                  <Field label={t.sortOrder}><input name="sortOrder" type="number" min={0} max={999} defaultValue={category.sortOrder} className={`${inputClass} w-28`} /></Field>
                  <label className="flex items-center gap-2 pb-2.5 text-sm text-navy"><input type="checkbox" name="isActive" defaultChecked={category.isActive} className="accent-rose" /> {t.active}</label>
                  <SubmitButton className={buttonClass.primary}>{save}</SubmitButton>
                </div>
              </ActionForm>
            </Disclosure>

            {category.items.length === 0 ? <p className="px-1 py-2 text-sm text-muted">{t.faq.empty}</p> : null}
            {category.items.map((item) => (
              <Disclosure key={item.id} summary={<span className="flex flex-wrap items-center gap-2">{item.text[lang]?.question ?? item.text.ru?.question ?? "—"}{!item.isActive ? <Badge>{t.hidden}</Badge> : null}</span>}>
                <ActionForm action={saveFaqItemAction.bind(null, lang, item.id)} messages={messages} className="space-y-3">
                  <input type="hidden" name="categoryId" value={category.id} />
                  <LangPair>
                    {(l) => (
                      <>
                        <Field label={`${t.faq.question} · ${t.langs[l]}`}><input name={`question_${l}`} required maxLength={500} defaultValue={item.text[l]?.question ?? ""} className={inputClass} /></Field>
                        <Field label={`${t.faq.answer} · ${t.langs[l]}`}><textarea name={`answer_${l}`} required rows={4} defaultValue={item.text[l]?.answer ?? ""} className={inputClass} /></Field>
                      </>
                    )}
                  </LangPair>
                  <div className="flex flex-wrap items-end gap-4">
                    <Field label={t.sortOrder}><input name="sortOrder" type="number" min={0} max={999} defaultValue={item.sortOrder} className={`${inputClass} w-28`} /></Field>
                    <label className="flex items-center gap-2 pb-2.5 text-sm text-navy"><input type="checkbox" name="isActive" defaultChecked={item.isActive} className="accent-rose" /> {t.active}</label>
                    <SubmitButton className={buttonClass.primary}>{save}</SubmitButton>
                  </div>
                </ActionForm>
                <ActionForm action={deleteFaqItemAction.bind(null, lang, item.id)} messages={messages} className="mt-3">
                  <SubmitButton className={buttonClass.danger} confirm={t.faq.deleteConfirm}>{t.faq.delete}</SubmitButton>
                </ActionForm>
              </Disclosure>
            ))}

            <Disclosure summary={<span className="text-rose">+ {t.faq.newItem}</span>}>
              <ActionForm action={saveFaqItemAction.bind(null, lang, null)} messages={messages} className="space-y-3" resetOnSuccess>
                <input type="hidden" name="categoryId" value={category.id} />
                <LangPair>
                  {(l) => (
                    <>
                      <Field label={`${t.faq.question} · ${t.langs[l]}`}><input name={`question_${l}`} required maxLength={500} className={inputClass} /></Field>
                      <Field label={`${t.faq.answer} · ${t.langs[l]}`}><textarea name={`answer_${l}`} required rows={4} className={inputClass} /></Field>
                    </>
                  )}
                </LangPair>
                <div className="flex flex-wrap items-end gap-4">
                  <Field label={t.sortOrder}><input name="sortOrder" type="number" min={0} max={999} defaultValue={category.items.length + 1} className={`${inputClass} w-28`} /></Field>
                  <label className="flex items-center gap-2 pb-2.5 text-sm text-navy"><input type="checkbox" name="isActive" defaultChecked className="accent-rose" /> {t.active}</label>
                  <SubmitButton className={buttonClass.primary}>{save}</SubmitButton>
                </div>
              </ActionForm>
            </Disclosure>
          </div>
        </Card>
      ))}
    </div>
  );
}

async function PagesTab({ lang, t }: { lang: Locale; t: T }) {
  const pages = await listPages();
  const date = new Intl.DateTimeFormat(htmlLang[lang], { dateStyle: "medium", timeZone: "Asia/Bishkek" });
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Link href={`/${lang}/admin/content/pages/new`} className={buttonClass.primary}>{t.pages.newPage}</Link>
      </div>
      {pages.length === 0 ? (
        <EmptyState>{t.pages.empty}</EmptyState>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white">
          {pages.map((p) => (
            <li key={p.id}>
              <Link href={`/${lang}/admin/content/pages/${p.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-blush/60">
                <span>
                  <span className="block font-semibold text-navy">{p.titles[lang]?.title ?? p.titles.ru?.title ?? p.slug}</span>
                  <span className="text-xs text-muted">/{p.slug} · {p.pageType}</span>
                </span>
                <span className="flex items-center gap-3 text-xs text-muted">
                  {fill(t.pages.updated, { date: date.format(p.updatedAt) })}
                  <Badge tone={p.isPublished ? "success" : "neutral"}>{p.isPublished ? t.pages.published : t.pages.draft}</Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

async function StoriesTab({ lang, t, status, messages, save, allLabel }: { lang: Locale; t: T; status: SuccessStoryStatus | null; messages: Record<string, string>; save: string; allLabel: string }) {
  const stories = await listStories(status);
  const date = new Intl.DateTimeFormat(htmlLang[lang], { dateStyle: "medium", timeZone: "Asia/Bishkek" });
  const transitions = (s: SuccessStoryStatus) =>
    s === "pending" ? (["approve", "reject"] as const) : s === "approved" ? (["publish", "reject"] as const) : s === "published" ? (["unpublish"] as const) : (["approve"] as const);

  return (
    <div className="space-y-4">
      <FilterBar>
        <FilterGroup
          label={t.tabs.stories}
          options={[
            { href: `/${lang}/admin/content?tab=stories`, label: allLabel, active: !status },
            ...STORY_STATUSES.map((s) => ({ href: `/${lang}/admin/content?tab=stories&status=${s}`, label: t.stories.status[s], active: status === s })),
          ]}
        />
      </FilterBar>
      {stories.length === 0 ? <EmptyState>{t.stories.empty}</EmptyState> : null}
      {stories.map((s) => (
        <Card
          key={s.id}
          title={s.text[lang]?.title ?? s.text.ru?.title ?? "—"}
          actions={<Badge tone={s.status === "published" ? "success" : s.status === "rejected" ? "neutral" : "warning"}>{t.stories.status[s.status]}</Badge>}
        >
          <p className="text-sm whitespace-pre-line text-navy/85">{s.text[lang]?.storyText ?? s.text.ru?.storyText ?? ""}</p>
          <p className="mt-3 text-xs text-muted">
            {date.format(s.createdAt)} · {fill(t.stories.consents, { n: s.consentCount })}
            {s.isAnonymous ? ` · ${t.stories.anonymous}` : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {transitions(s.status).map((tr) => (
              <ActionForm key={tr} action={storyStatusAction.bind(null, lang, s.id)} messages={messages}>
                <input type="hidden" name="transition" value={tr} />
                <SubmitButton className={tr === "reject" || tr === "unpublish" ? buttonClass.danger : tr === "publish" ? buttonClass.success : buttonClass.secondary}>{t.stories[tr]}</SubmitButton>
              </ActionForm>
            ))}
          </div>
          <div className="mt-3">
            <Disclosure summary={t.stories.editText}>
              <ActionForm action={saveStoryTextAction.bind(null, lang, s.id)} messages={messages} className="space-y-3">
                <LangPair>
                  {(l) => (
                    <>
                      <Field label={`${t.stories.storyTitle} · ${t.langs[l]}`}><input name={`title_${l}`} required maxLength={255} defaultValue={s.text[l]?.title ?? ""} className={inputClass} /></Field>
                      <Field label={`${t.stories.storyText} · ${t.langs[l]}`}><textarea name={`text_${l}`} required rows={5} defaultValue={s.text[l]?.storyText ?? ""} className={inputClass} /></Field>
                    </>
                  )}
                </LangPair>
                <SubmitButton className={buttonClass.primary}>{save}</SubmitButton>
              </ActionForm>
            </Disclosure>
          </div>
        </Card>
      ))}
    </div>
  );
}

async function CountersTab({ lang, t, messages, save }: { lang: Locale; t: T; messages: Record<string, string>; save: string }) {
  const settings = await getCounterSettings();
  const byCode = Object.fromEntries(settings.map((s) => [s.counterCode, s]));
  return (
    <Card>
      <p className="mb-4 text-sm text-muted">{t.counters.hint}</p>
      <ActionForm action={saveCountersAction.bind(null, lang)} messages={messages} className="space-y-3">
        {(["users", "matches", "marriages"] as const).map((code) => (
          <div key={code} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-blush px-4 py-3">
            <span className="font-semibold text-navy">{t.counters.names[code]}</span>
            <span className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm text-navy">
                <input type="checkbox" name={`enabled_${code}`} defaultChecked={byCode[code]?.isEnabled ?? false} className="accent-rose" /> {t.counters.enabled}
              </label>
              <label className="flex items-center gap-2 text-sm text-navy">
                {t.counters.threshold}
                <input name={`threshold_${code}`} type="number" min={0} max={1000000} defaultValue={byCode[code]?.minimumThreshold ?? 100} className={`${inputClass} w-28`} />
              </label>
            </span>
          </div>
        ))}
        <SubmitButton className={buttonClass.primary}>{save}</SubmitButton>
      </ActionForm>
    </Card>
  );
}

async function Content({ lang, searchParams, dict }: { lang: Locale; searchParams: Promise<Search>; dict: Dictionary["admin"] }) {
  await requireAdmin(lang, "content");
  const sp = await searchParams;
  const tab: ContentTab = CONTENT_TABS.find((x) => x === sp.tab) ?? "faq";
  const status = STORY_STATUSES.find((s) => s === sp.status) ?? null;
  const t = dict.content;
  const messages = { ...dict.common.errors, ...t.messages };
  const save = dict.common.save;

  return (
    <div className="space-y-5">
      <PageHeader title={t.title} subtitle={t.subtitle} />
      <nav aria-label={t.title} className="flex gap-1.5 overflow-x-auto pb-1">
        {CONTENT_TABS.map((x) => (
          <Link
            key={x}
            href={`/${lang}/admin/content?tab=${x}`}
            aria-current={x === tab ? "page" : undefined}
            className={`shrink-0 rounded-2xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors ${x === tab ? "bg-white text-rose shadow-[0_8px_24px_-12px_rgba(236,106,156,0.45)]" : "text-navy/75 hover:bg-white/70 hover:text-rose"}`}
          >
            {t.tabs[x]}
          </Link>
        ))}
      </nav>
      {tab === "faq" ? <FaqTab lang={lang} t={t} messages={messages} save={save} /> : null}
      {tab === "pages" ? <PagesTab lang={lang} t={t} /> : null}
      {tab === "stories" ? <StoriesTab lang={lang} t={t} status={status} messages={messages} save={save} allLabel={dict.common.all} /> : null}
      {tab === "counters" ? <CountersTab lang={lang} t={t} messages={messages} save={save} /> : null}
    </div>
  );
}

export default async function ContentPage({ params, searchParams }: PageProps<"/[lang]/admin/content">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Content lang={lang} searchParams={searchParams} dict={dict.admin} />
    </Suspense>
  );
}
