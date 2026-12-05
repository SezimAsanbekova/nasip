import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { Badge, buttonClass, Card, DataTable, EmptyState, Field, FilterBar, FilterGroup, inputClass, PageHeader, Pagination, PanelSkeleton, type Tone } from "@/components/admin/ui";
import { FINANCE_PAGE_SIZE, FINANCE_TABS, listPayments, listTransactions, revenueReport, toSom, TX_STATUSES, TX_TYPES, type FinanceTab, type RevenueRow, type TxFilters } from "@/lib/admin/finance";
import { requireAdmin } from "@/lib/auth/admin";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { refundChargeAction, savePriceAction } from "./actions";

type Search = Record<string, string | string[] | undefined>;
type T = Dictionary["admin"]["finance"];

const TX_TONE: Record<string, Tone> = { completed: "success", pending: "warning", failed: "danger", reversed: "neutral" };
const PAY_TONE: Record<string, Tone> = { succeeded: "success", pending: "warning", failed: "danger", cancelled: "neutral", refunded: "info", partially_refunded: "info" };

function parse(sp: Search): TxFilters & { tab: FinanceTab } {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const date = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(one(k)) ? one(k) : null);
  return {
    tab: FINANCE_TABS.find((x) => x === one("tab")) ?? "overview",
    type: TX_TYPES.find((x) => x === one("type")) ?? null,
    status: TX_STATUSES.find((x) => x === one("status")) ?? null,
    q: one("q").slice(0, 100),
    from: date("from"),
    to: date("to"),
    page: Math.max(1, Number.parseInt(one("page"), 10) || 1),
  };
}

function hrefFor(lang: Locale, f: ReturnType<typeof parse>, patch: Partial<ReturnType<typeof parse>>) {
  const n = { ...f, page: 1, ...patch };
  const p = new URLSearchParams({ tab: n.tab });
  if (n.type) p.set("type", n.type);
  if (n.status) p.set("status", n.status);
  if (n.q) p.set("q", n.q);
  if (n.from) p.set("from", n.from);
  if (n.to) p.set("to", n.to);
  if (n.page > 1) p.set("page", String(n.page));
  return `/${lang}/admin/finance?${p}`;
}

function SearchForm({ lang, f, t, c }: { lang: Locale; f: ReturnType<typeof parse>; t: T; c: Dictionary["admin"]["common"] }) {
  return (
    <form action={`/${lang}/admin/finance`} className="grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-[1fr_auto_auto_auto]">
      <input type="hidden" name="tab" value={f.tab} />
      {f.type ? <input type="hidden" name="type" value={f.type} /> : null}
      {f.status ? <input type="hidden" name="status" value={f.status} /> : null}
      <input name="q" defaultValue={f.q} placeholder={t.tx.filters.search} aria-label={t.tx.filters.search} className={inputClass} />
      <input name="from" type="date" defaultValue={f.from ?? ""} aria-label={t.tx.filters.from} className={inputClass} />
      <input name="to" type="date" defaultValue={f.to ?? ""} aria-label={t.tx.filters.to} className={inputClass} />
      <button type="submit" className={buttonClass.primary}>{c.search}</button>
    </form>
  );
}

function ReportTable({ rows, t, fmt, label }: { rows: RevenueRow[]; t: T; fmt: (v: number) => string; label: (p: string) => string }) {
  if (rows.length === 0) return <p className="text-sm text-muted">{t.report.empty}</p>;
  return (
    <div className="max-h-96 overflow-auto rounded-2xl border border-line">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-blush text-left text-xs font-bold tracking-wide text-muted uppercase">
          <tr>
            <th scope="col" className="px-3 py-2.5">{t.report.period}</th>
            <th scope="col" className="px-3 py-2.5 text-right">{t.report.calls}</th>
            <th scope="col" className="px-3 py-2.5 text-right">{t.report.charges}</th>
            <th scope="col" className="px-3 py-2.5 text-right">{t.report.refunds}</th>
            <th scope="col" className="px-3 py-2.5 text-right">{t.report.net}</th>
            <th scope="col" className="px-3 py-2.5 text-right">{t.report.topUps}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line tabular-nums">
          {rows.map((r) => (
            <tr key={r.period}>
              <td className="px-3 py-2 text-navy">{label(r.period)}</td>
              <td className="px-3 py-2 text-right text-navy/80">{r.calls}</td>
              <td className="px-3 py-2 text-right text-navy/80">{fmt(r.charges)}</td>
              <td className="px-3 py-2 text-right text-navy/80">{fmt(r.refunds)}</td>
              <td className="px-3 py-2 text-right font-semibold text-navy">{fmt(r.charges - r.refunds)}</td>
              <td className="px-3 py-2 text-right text-navy/80">{fmt(r.topUps)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function Overview({ lang, t, messages }: { lang: Locale; t: T; messages: Record<string, string> }) {
  const { daily, monthly, priceTyiyn } = await revenueReport();
  const locale = htmlLang[lang];
  const som = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const fmt = (tyiyn: number) => som.format(toSom(tyiyn));
  const dayLabel = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  const sum = (key: keyof Omit<RevenueRow, "period">) => daily.reduce((s, r) => s + r[key], 0);

  const totals = [
    { label: t.totals.revenue30, value: fmt(sum("charges") - sum("refunds")) },
    { label: t.totals.topUps30, value: fmt(sum("topUps")) },
    { label: t.totals.calls30, value: String(sum("calls")) },
    { label: t.totals.refunds30, value: fmt(sum("refunds")) },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {totals.map((x) => (
          <div key={x.label} className="rounded-3xl border border-line bg-white p-5">
            <p className="text-sm font-medium text-muted">{x.label}</p>
            <p className="mt-2 font-display text-2xl font-bold text-navy sm:text-3xl">{x.value}</p>
          </div>
        ))}
      </div>
      <div className="space-y-5">
        <Card title={t.price.title} className="max-w-xl">
          <ActionForm action={savePriceAction.bind(null, lang)} messages={messages} className="space-y-3">
            <Field label={t.price.label} htmlFor="price" hint={t.price.hint}>
              <input id="price" name="price" type="number" min={1} max={100000} step="0.01" required defaultValue={toSom(priceTyiyn)} className={inputClass} />
            </Field>
            <Field label={t.price.reason} htmlFor="price-reason">
              <input id="price-reason" name="reason" required minLength={3} maxLength={300} className={inputClass} />
            </Field>
            <SubmitButton className={`${buttonClass.primary} w-full`}>{t.price.submit}</SubmitButton>
          </ActionForm>
        </Card>
        <div className="grid gap-5 2xl:grid-cols-2">
          <Card title={t.report.daily}>
            <ReportTable rows={daily} t={t} fmt={fmt} label={(p) => dayLabel.format(new Date(`${p}T00:00:00Z`))} />
          </Card>
          <Card title={t.report.monthly}>
            <ReportTable rows={monthly} t={t} fmt={fmt} label={(p) => monthLabel.format(new Date(`${p}-01T00:00:00Z`))} />
          </Card>
        </div>
      </div>
    </div>
  );
}

async function Transactions({ lang, f, t, c, messages }: { lang: Locale; f: ReturnType<typeof parse>; t: T; c: Dictionary["admin"]["common"]; messages: Record<string, string> }) {
  const { rows, total } = await listTransactions(f);
  const locale = htmlLang[lang];
  const som = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Bishkek" });

  return (
    <div className="space-y-4">
      <SearchForm lang={lang} f={f} t={t} c={c} />
      <FilterBar>
        <FilterGroup label={t.tx.filters.type} options={[{ href: hrefFor(lang, f, { type: null }), label: c.all, active: !f.type }, ...TX_TYPES.map((x) => ({ href: hrefFor(lang, f, { type: x }), label: t.tx.types[x], active: f.type === x }))]} />
        <FilterGroup label={t.tx.filters.status} options={[{ href: hrefFor(lang, f, { status: null }), label: c.all, active: !f.status }, ...TX_STATUSES.map((x) => ({ href: hrefFor(lang, f, { status: x }), label: t.tx.statuses[x], active: f.status === x }))]} />
      </FilterBar>
      {rows.length === 0 ? (
        <EmptyState>{t.tx.empty}</EmptyState>
      ) : (
        <DataTable head={[t.tx.columns.date, t.tx.columns.user, t.tx.columns.type, t.tx.columns.amount, t.tx.columns.balance, t.tx.columns.status, t.tx.columns.action]}>
          {rows.map((r) => {
            const user = r.wallet.user;
            const sign = r.type === "call_charge" ? "−" : "+";
            return (
              <tr key={r.id} className="align-top">
                <td className="px-4 py-3 whitespace-nowrap text-navy/80">{dateTime.format(r.createdAt)}</td>
                <td className="px-4 py-3">
                  <Link href={`/${lang}/admin/users/${user.id}`} className="font-semibold text-navy hover:text-rose">{user.profile?.firstName ?? user.email ?? user.phone}</Link>
                  {r.description ? <div className="mt-0.5 max-w-xs truncate text-xs text-muted">{r.description}</div> : null}
                </td>
                <td className="px-4 py-3 text-navy/80">{t.tx.types[r.type]}</td>
                <td className="px-4 py-3 font-semibold whitespace-nowrap text-navy tabular-nums">{sign}{som.format(toSom(r.amount))}</td>
                <td className="px-4 py-3 whitespace-nowrap text-navy/80 tabular-nums">{r.balanceAfter !== null ? som.format(toSom(r.balanceAfter)) : c.none}</td>
                <td className="px-4 py-3"><Badge tone={TX_TONE[r.status]}>{t.tx.statuses[r.status]}</Badge></td>
                <td className="px-4 py-3">
                  {r.type === "call_charge" && r.status === "completed" ? (
                    r.refunded ? (
                      <Badge tone="info">{t.tx.refunded}</Badge>
                    ) : (
                      <details>
                        <summary className="cursor-pointer text-sm font-semibold text-rose">{t.tx.refund}</summary>
                        <ActionForm action={refundChargeAction.bind(null, lang, r.id)} messages={messages} className="mt-2 w-56 space-y-2">
                          <input name="reason" required minLength={5} maxLength={500} placeholder={t.tx.refundReason} aria-label={t.tx.refundReason} className={inputClass} />
                          <SubmitButton className={`${buttonClass.danger} w-full`} confirm={t.tx.refundConfirm}>{t.tx.refund}</SubmitButton>
                        </ActionForm>
                      </details>
                    )
                  ) : null}
                </td>
              </tr>
            );
          })}
        </DataTable>
      )}
      <Pagination page={f.page} pages={Math.max(1, Math.ceil(total / FINANCE_PAGE_SIZE))} hrefFor={(page) => hrefFor(lang, f, { page })} t={c.pagination} />
    </div>
  );
}

async function Payments({ lang, f, t, c }: { lang: Locale; f: ReturnType<typeof parse>; t: T; c: Dictionary["admin"]["common"] }) {
  const { rows, total } = await listPayments(f);
  const locale = htmlLang[lang];
  const som = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Bishkek" });
  return (
    <div className="space-y-4">
      <SearchForm lang={lang} f={f} t={t} c={c} />
      {rows.length === 0 ? (
        <EmptyState>{t.payments.empty}</EmptyState>
      ) : (
        <DataTable head={[t.payments.columns.date, t.payments.columns.user, t.payments.columns.provider, t.payments.columns.amount, t.payments.columns.status, t.payments.columns.paidAt]}>
          {rows.map((p) => (
            <tr key={p.id}>
              <td className="px-4 py-3 whitespace-nowrap text-navy/80">{dateTime.format(p.createdAt)}</td>
              <td className="px-4 py-3"><Link href={`/${lang}/admin/users/${p.user.id}`} className="font-semibold text-navy hover:text-rose">{p.user.email ?? p.user.phone}</Link></td>
              <td className="px-4 py-3 text-navy/80">{p.provider}<div className="text-xs text-muted">{p.externalPaymentId ?? ""}</div></td>
              <td className="px-4 py-3 font-semibold text-navy tabular-nums">{som.format(toSom(p.amount))}</td>
              <td className="px-4 py-3">
                <Badge tone={PAY_TONE[p.status]}>{t.payments.statuses[p.status]}</Badge>
                {p.failureReason ? <div className="mt-1 max-w-xs text-xs text-muted">{p.failureReason}</div> : null}
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-navy/80">{p.paidAt ? dateTime.format(p.paidAt) : c.none}</td>
            </tr>
          ))}
        </DataTable>
      )}
      <Pagination page={f.page} pages={Math.max(1, Math.ceil(total / FINANCE_PAGE_SIZE))} hrefFor={(page) => hrefFor(lang, f, { page })} t={c.pagination} />
    </div>
  );
}

async function Finance({ lang, searchParams, dict }: { lang: Locale; searchParams: Promise<Search>; dict: Dictionary["admin"] }) {
  await requireAdmin(lang, "finance");
  const f = parse(await searchParams);
  const t = dict.finance;
  const c = dict.common;
  const messages = { ...c.errors, ...t.messages };
  return (
    <div className="space-y-5">
      <PageHeader title={t.title} subtitle={t.subtitle} />
      <nav aria-label={t.title} className="flex gap-1.5 overflow-x-auto pb-1">
        {FINANCE_TABS.map((x) => (
          <Link
            key={x}
            href={`/${lang}/admin/finance?tab=${x}`}
            aria-current={x === f.tab ? "page" : undefined}
            className={`shrink-0 rounded-2xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors ${x === f.tab ? "bg-white text-rose shadow-[0_8px_24px_-12px_rgba(236,106,156,0.45)]" : "text-navy/75 hover:bg-white/70 hover:text-rose"}`}
          >
            {t.tabs[x]}
          </Link>
        ))}
      </nav>
      {f.tab === "overview" ? <Overview lang={lang} t={t} messages={messages} /> : null}
      {f.tab === "transactions" ? <Transactions lang={lang} f={f} t={t} c={c} messages={messages} /> : null}
      {f.tab === "payments" ? <Payments lang={lang} f={f} t={t} c={c} /> : null}
    </div>
  );
}

export default async function FinancePage({ params, searchParams }: PageProps<"/[lang]/admin/finance">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Finance lang={lang} searchParams={searchParams} dict={dict.admin} />
    </Suspense>
  );
}
