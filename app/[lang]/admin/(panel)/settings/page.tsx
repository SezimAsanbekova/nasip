import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { Badge, buttonClass, Card, EmptyState, Field, FilterBar, FilterGroup, fill, inputClass, PageHeader, PanelSkeleton } from "@/components/admin/ui";
import { Select } from "@/components/ui/select";
import { listFlags, listNationalities, listReasons, listRegions, listSettings, listWords, REASON_ENTITIES, SETTINGS_TABS, WORD_CATEGORIES, WORD_LANGUAGES, type SettingsTab } from "@/lib/admin/settings";
import { requireAdmin } from "@/lib/auth/admin";
import { hasLocale, htmlLang, locales, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import {
  deleteWordAction,
  saveNationalityAction,
  saveReasonAction,
  saveRegionAction,
  saveSettingAction,
  saveWordAction,
  toggleFlagAction,
} from "./actions";

type Search = Record<string, string | string[] | undefined>;
type T = Dictionary["admin"]["settings"];
type Ctx = { lang: Locale; t: T; messages: Record<string, string>; save: string; langNames: Record<Locale, string>; all: string; search: string };

function Disclosure({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <details className="group rounded-2xl border border-line bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-navy">
        {summary}
        <span className="text-rose transition-transform group-open:rotate-45" aria-hidden="true">+</span>
      </summary>
      <div className="border-t border-line px-4 py-4">{children}</div>
    </details>
  );
}

const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

async function LimitsTab({ lang, t, messages }: Ctx) {
  const settings = await listSettings();
  const dateTime = new Intl.DateTimeFormat(htmlLang[lang], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bishkek" });
  const who = (u: { email: string | null; staffProfile: { displayName: string } | null } | null) => u?.staffProfile?.displayName ?? u?.email ?? "—";

  return (
    <div className="space-y-2">
      {settings.map((s) => (
        <Disclosure
          key={s.id}
          summary={
            <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
              <span className="min-w-0">
                <span className="block font-mono text-[13px] text-navy">{s.settingKey}</span>
                {s.description ? <span className="block text-xs font-normal text-muted">{s.description}</span> : null}
              </span>
              <span className="font-mono text-[13px] font-semibold text-rose">
                {s.secret ? (s.isSet ? t.limits.secretSet : t.limits.secretNotSet) : s.valueType === "boolean" ? (s.settingValue ? t.limits.enabled : "—") : show(s.settingValue)}
              </span>
            </span>
          }
        >
          <ActionForm action={saveSettingAction.bind(null, lang, s.settingKey)} messages={messages} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label={t.limits.value}>
              {s.valueType === "boolean" ? (
                <label className="flex items-center gap-2 py-2.5 text-sm text-navy"><input type="checkbox" name="value" defaultChecked={Boolean(s.settingValue)} className="accent-rose" /> {t.limits.enabled}</label>
              ) : s.valueType === "json" ? (
                <textarea name="value" rows={3} defaultValue={JSON.stringify(s.settingValue, null, 2)} className={`${inputClass} font-mono text-[13px]`} />
              ) : s.secret ? (
                <input name="value" type="password" autoComplete="off" placeholder={t.limits.secretPlaceholder} className={inputClass} />
              ) : (
                <input name="value" type={s.valueType === "integer" ? "number" : "text"} min={0} defaultValue={show(s.settingValue)} className={inputClass} />
              )}
            </Field>
            <Field label={t.limits.reason}><input name="reason" required minLength={3} maxLength={300} className={inputClass} /></Field>
            <SubmitButton className={buttonClass.primary}>{t.limits.save}</SubmitButton>
          </ActionForm>
          <p className="mt-3 text-xs text-muted">{fill(t.limits.updated, { date: dateTime.format(s.updatedAt), name: who(s.updatedBy) })}</p>
          {!s.secret ? (
            <div className="mt-3">
              <p className="text-xs font-bold tracking-wide text-muted uppercase">{t.limits.history}</p>
              {s.history.length === 0 ? (
                <p className="mt-1 text-xs text-muted">{t.limits.noHistory}</p>
              ) : (
                <ul className="mt-1 space-y-1 text-xs text-navy/80">
                  {s.history.map((h, i) => (
                    <li key={i}>
                      {dateTime.format(h.changedAt)} · {who(h.changedBy)}: <span className="font-mono">{show(h.oldValue)} → {show(h.newValue)}</span>
                      {h.changeReason ? ` · ${h.changeReason}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </Disclosure>
      ))}
    </div>
  );
}

function WordFields({ t, word }: { t: T; word?: { phrase: string; language: string | null; category: string; severity: string; isRegex: boolean; isActive: boolean } }) {
  return (
    <>
      <Field label={t.words.phrase}><input name="phrase" required maxLength={200} defaultValue={word?.phrase ?? ""} className={inputClass} /></Field>
      <Field label={t.words.language}>
        <Select name="language" defaultValue={word?.language ?? ""} className={inputClass} aria-label={t.words.language} options={[{ value: "", label: t.words.anyLanguage }, ...WORD_LANGUAGES.map((l) => ({ value: l, label: t.words.languages[l] }))]} />
      </Field>
      <Field label={t.words.category}>
        <Select name="category" required defaultValue={word?.category ?? "profanity"} className={inputClass} aria-label={t.words.category} options={WORD_CATEGORIES.map((c) => ({ value: c, label: t.words.categories[c] }))} />
      </Field>
      <Field label={t.words.severity}>
        <Select name="severity" defaultValue={word?.severity ?? "gross"} className={inputClass} aria-label={t.words.severity} options={[{ value: "gross", label: t.words.severities.gross }, { value: "borderline", label: t.words.severities.borderline }]} />
      </Field>
      <label className="flex items-center gap-2 text-sm text-navy" title={t.words.regexHint}><input type="checkbox" name="isRegex" defaultChecked={word?.isRegex ?? false} className="accent-rose" /> {t.words.regex}</label>
      {word ? <label className="flex items-center gap-2 text-sm text-navy"><input type="checkbox" name="isActive" defaultChecked={word.isActive} className="accent-rose" /> {t.words.active}</label> : null}
    </>
  );
}

async function WordsTab({ lang, t, messages, save, all, search, category, q }: Ctx & { category: (typeof WORD_CATEGORIES)[number] | null; q: string }) {
  const words = await listWords(category, q);
  const base = `/${lang}/admin/settings?tab=words`;
  return (
    <div className="space-y-4">
      <Disclosure summary={<span className="text-rose">+ {t.words.add}</span>}>
        <ActionForm action={saveWordAction.bind(null, lang, null)} messages={messages} className="grid gap-3 sm:grid-cols-2" resetOnSuccess>
          <WordFields t={t} />
          <div className="sm:col-span-2"><SubmitButton className={buttonClass.primary}>{save}</SubmitButton></div>
        </ActionForm>
      </Disclosure>
      <form action={`/${lang}/admin/settings`} className="flex gap-2" role="search">
        <input type="hidden" name="tab" value="words" />
        {category ? <input type="hidden" name="category" value={category} /> : null}
        <input name="q" defaultValue={q} placeholder={t.words.search} aria-label={t.words.search} className={inputClass} />
        <button type="submit" className={buttonClass.secondary}>{search}</button>
      </form>
      <FilterBar>
        <FilterGroup
          label={t.words.category}
          options={[{ href: base, label: all, active: !category }, ...WORD_CATEGORIES.map((c) => ({ href: `${base}&category=${c}`, label: t.words.categories[c], active: category === c }))]}
        />
      </FilterBar>
      <p className="text-sm text-muted">{fill(t.words.count, { n: words.length })}</p>
      {words.length === 0 ? <EmptyState>{t.words.empty}</EmptyState> : null}
      <div className="space-y-2">
        {words.map((w) => (
          <Disclosure
            key={w.id}
            summary={
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono">{w.phrase}</span>
                <Badge tone={w.severity === "gross" ? "danger" : "warning"}>{t.words.categories[w.category]}</Badge>
                {w.language ? <Badge>{t.words.languages[w.language as keyof T["words"]["languages"]] ?? w.language}</Badge> : null}
                {w.isRegex ? <Badge tone="info">regex</Badge> : null}
                {!w.isActive ? <Badge>{t.refs.inactive}</Badge> : null}
              </span>
            }
          >
            <ActionForm action={saveWordAction.bind(null, lang, w.id)} messages={messages} className="grid gap-3 sm:grid-cols-2">
              <WordFields t={t} word={w} />
              <div className="sm:col-span-2"><SubmitButton className={buttonClass.primary}>{save}</SubmitButton></div>
            </ActionForm>
            <ActionForm action={deleteWordAction.bind(null, lang, w.id)} messages={messages} className="mt-3">
              <SubmitButton className={buttonClass.danger} confirm={t.words.deleteConfirm}>{t.words.delete}</SubmitButton>
            </ActionForm>
          </Disclosure>
        ))}
      </div>
    </div>
  );
}

type RefRow = { id: string; code: string; isActive: boolean; sortOrder: number; names: Partial<Record<"ru" | "kg", string>> };

function RefFields({ t, row, langNames, extra }: { t: T; row?: RefRow; langNames: Record<Locale, string>; extra?: ReactNode }) {
  return (
    <>
      <Field label={t.refs.code} hint={t.refs.codeHint}><input name="code" required pattern="[a-z][a-z0-9_]{1,49}" defaultValue={row?.code ?? ""} className={inputClass} /></Field>
      {locales.map((l) => <Field key={l} label={`${t.refs.name} · ${langNames[l]}`}><input name={`name_${l}`} required maxLength={200} defaultValue={row?.names[l] ?? ""} className={inputClass} /></Field>)}
      {extra}
      <Field label={t.refs.sortOrder}><input name="sortOrder" type="number" min={0} max={999} defaultValue={row?.sortOrder ?? 0} className={inputClass} /></Field>
      <label className="flex items-center gap-2 self-end pb-2.5 text-sm text-navy"><input type="checkbox" name="isActive" defaultChecked={row?.isActive ?? true} className="accent-rose" /> {t.refs.active}</label>
    </>
  );
}

function RefList<R extends RefRow>({ rows, lang, t, messages, save, langNames, action, meta, extra }: Ctx & {
  rows: R[];
  action: (id: string | null) => (prev: { ok?: boolean; error?: string; message?: string }, fd: FormData) => Promise<{ ok?: boolean; error?: string; message?: string }>;
  meta: (r: R) => ReactNode;
  extra?: (r?: R) => ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Disclosure summary={<span className="text-rose">+ {t.refs.add}</span>}>
        <ActionForm action={action(null)} messages={messages} className="grid gap-3 sm:grid-cols-2" resetOnSuccess>
          <RefFields t={t} langNames={langNames} extra={extra?.()} />
          <div className="sm:col-span-2"><SubmitButton className={buttonClass.primary}>{save}</SubmitButton></div>
        </ActionForm>
      </Disclosure>
      {rows.map((r) => (
        <Disclosure
          key={r.id}
          summary={
            <span className="flex flex-wrap items-center gap-2">
              {r.names[lang] ?? r.names.ru ?? r.code}
              <span className="font-mono text-xs font-normal text-muted">{r.code}</span>
              {!r.isActive ? <Badge>{t.refs.inactive}</Badge> : null}
              <span className="text-xs font-normal text-muted">{meta(r)}</span>
            </span>
          }
        >
          <ActionForm action={action(r.id)} messages={messages} className="grid gap-3 sm:grid-cols-2">
            <RefFields t={t} row={r} langNames={langNames} extra={extra?.(r)} />
            <div className="sm:col-span-2"><SubmitButton className={buttonClass.primary}>{save}</SubmitButton></div>
          </ActionForm>
        </Disclosure>
      ))}
    </div>
  );
}

async function NationalitiesTab(ctx: Ctx) {
  const rows = await listNationalities();
  return <RefList {...ctx} rows={rows} action={(id) => saveNationalityAction.bind(null, ctx.lang, id)} meta={(r) => fill(ctx.t.refs.usage, { n: r._count.profiles })} />;
}

async function RegionsTab(ctx: Ctx) {
  const rows = await listRegions();
  const top = rows.filter((r) => !r.parentId);
  return (
    <RefList
      {...ctx}
      rows={rows}
      action={(id) => saveRegionAction.bind(null, ctx.lang, id)}
      meta={(r) => fill(ctx.t.refs.usage, { n: r._count.profiles })}
      extra={(r) => (
        <Field label={ctx.t.refs.parent}>
          <Select
            name="parentId"
            defaultValue={r?.parentId ?? ""}
            className={inputClass}
            aria-label={ctx.t.refs.parent}
            options={[{ value: "", label: ctx.t.refs.noParent }, ...top.filter((p) => p.id !== r?.id).map((p) => ({ value: p.id, label: p.names[ctx.lang] ?? p.code }))]}
          />
        </Field>
      )}
    />
  );
}

async function ReasonsTab(ctx: Ctx) {
  const rows = await listReasons();
  return (
    <RefList
      {...ctx}
      rows={rows}
      action={(id) => saveReasonAction.bind(null, ctx.lang, id)}
      meta={(r) => `${r.entityTypes.map((e) => ctx.t.refs.entityNames[e as keyof T["refs"]["entityNames"]] ?? e).join(", ")} · ${fill(ctx.t.refs.uses, { n: r._count.decisions })}`}
      extra={(r) => (
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-sm font-semibold text-navy">{ctx.t.refs.entities}</legend>
          <div className="flex flex-wrap gap-4">
            {REASON_ENTITIES.map((e) => (
              <label key={e} className="flex items-center gap-2 text-sm text-navy">
                <input type="checkbox" name="entityTypes" value={e} defaultChecked={r?.entityTypes.includes(e) ?? false} className="accent-rose" /> {ctx.t.refs.entityNames[e]}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    />
  );
}

async function FlagsTab({ lang, t, messages }: Ctx) {
  const flags = await listFlags();
  if (flags.length === 0) return <EmptyState>{t.flags.empty}</EmptyState>;
  return (
    <Card>
      <p className="mb-4 text-sm text-muted">{t.flags.hint}</p>
      <ul className="divide-y divide-line">
        {flags.map((f) => (
          <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span>
              <span className="block font-semibold text-navy">{f.name}</span>
              <span className="font-mono text-xs text-muted">{f.featureKey}</span>
            </span>
            <span className="flex items-center gap-3">
              <Badge tone={f.isEnabled ? "success" : "neutral"}>{f.isEnabled ? t.flags.on : t.flags.off}</Badge>
              <ActionForm action={toggleFlagAction.bind(null, lang, f.id)} messages={messages}>
                <input type="hidden" name="enabled" value={f.isEnabled ? "0" : "1"} />
                <SubmitButton className={f.isEnabled ? buttonClass.danger : buttonClass.success}>{f.isEnabled ? t.flags.disable : t.flags.enable}</SubmitButton>
              </ActionForm>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

async function Settings({ lang, searchParams, dict }: { lang: Locale; searchParams: Promise<Search>; dict: Dictionary["admin"] }) {
  await requireAdmin(lang, "settings");
  const sp = await searchParams;
  const tab: SettingsTab = SETTINGS_TABS.find((x) => x === sp.tab) ?? "limits";
  const t = dict.settings;
  const ctx: Ctx = { lang, t, messages: { ...dict.common.errors, ...t.messages }, save: dict.common.save, langNames: dict.content.langs, all: dict.common.all, search: dict.common.search };
  const category = WORD_CATEGORIES.find((c) => c === sp.category) ?? null;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";

  return (
    <div className="space-y-5">
      <PageHeader title={t.title} subtitle={t.subtitle} />
      <nav aria-label={t.title} className="flex gap-1.5 overflow-x-auto pb-1">
        {SETTINGS_TABS.map((x) => (
          <Link
            key={x}
            href={`/${lang}/admin/settings?tab=${x}`}
            aria-current={x === tab ? "page" : undefined}
            className={`shrink-0 rounded-2xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors ${x === tab ? "bg-white text-rose shadow-[0_8px_24px_-12px_rgba(236,106,156,0.45)]" : "text-navy/75 hover:bg-white/70 hover:text-rose"}`}
          >
            {t.tabs[x]}
          </Link>
        ))}
      </nav>
      {tab === "limits" ? <LimitsTab {...ctx} /> : null}
      {tab === "words" ? <WordsTab {...ctx} category={category} q={q} /> : null}
      {tab === "nationalities" ? <NationalitiesTab {...ctx} /> : null}
      {tab === "regions" ? <RegionsTab {...ctx} /> : null}
      {tab === "reasons" ? <ReasonsTab {...ctx} /> : null}
      {tab === "flags" ? <FlagsTab {...ctx} /> : null}
    </div>
  );
}

export default async function SettingsPage({ params, searchParams }: PageProps<"/[lang]/admin/settings">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Settings lang={lang} searchParams={searchParams} dict={dict.admin} />
    </Suspense>
  );
}
