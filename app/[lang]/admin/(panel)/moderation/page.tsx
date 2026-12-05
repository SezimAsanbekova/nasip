import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AlertIcon, CheckIcon } from "@/components/landing/icons";
import { getQueueCounts, listQueue, PAGE_SIZE, PRIORITIES, QUEUE_TABS, type QueueFilters, type QueueRow, type QueueTab } from "@/lib/admin/moderation";
import { requireAdmin } from "@/lib/auth/admin";
import type { Priority } from "@/lib/generated/prisma/client";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";

type Texts = Dictionary["admin"]["moderation"];
type Search = Record<string, string | string[] | undefined>;

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

function parseFilters(sp: Search): QueueFilters & { done: boolean } {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const tab = QUEUE_TABS.find((t) => t === one("tab")) ?? "profile";
  const gender = one("gender") === "1" ? 1 : one("gender") === "2" ? 2 : null;
  const priority = PRIORITIES.find((p) => p === one("priority")) ?? null;
  const page = Math.max(1, Number.parseInt(one("page") ?? "1", 10) || 1);
  return { tab, gender, priority, page, done: one("done") === "1" };
}

function href(lang: Locale, f: QueueFilters, patch: Partial<QueueFilters>) {
  const next = { ...f, page: 1, ...patch };
  const params = new URLSearchParams({ tab: next.tab });
  if (next.gender) params.set("gender", String(next.gender));
  if (next.priority) params.set("priority", next.priority);
  if (next.page > 1) params.set("page", String(next.page));
  return `/${lang}/admin/moderation?${params}`;
}

const PRIORITY_STYLE: Record<Priority, string> = {
  urgent: "bg-red-50 text-red-700 ring-red-200",
  high: "bg-amber-50 text-amber-800 ring-amber-200",
  normal: "bg-blush text-navy/70 ring-line",
  low: "bg-white text-muted ring-line",
};

function Pill({ href: to, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <Link
      href={to}
      scroll={false}
      aria-current={active ? "true" : undefined}
      className={`rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${active ? "bg-navy text-white" : "text-navy/70 hover:bg-blush hover:text-rose"}`}
    >
      {children}
    </Link>
  );
}

function previewText(row: QueueRow, tab: QueueTab, t: Texts) {
  if (!row.preview) return tab === "photo" ? t.preview.photo : "—";
  if (tab === "profile") return fill(t.preview.version, { n: row.preview.slice(1) });
  if (tab === "photo") return t.preview.primary;
  if (tab === "verification") return t.preview[row.preview as "selfie" | "document" | "phone" | "email"] ?? row.preview;
  return row.preview;
}

function waitingFor(date: Date, locale: string) {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const minutes = Math.round((date.getTime() - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return rtf.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  return Math.abs(hours) < 48 ? rtf.format(hours, "hour") : rtf.format(Math.round(hours / 24), "day");
}

async function Queue({ lang, searchParams, t }: { lang: Locale; searchParams: Promise<Search>; t: Texts }) {
  const admin = await requireAdmin(lang, "moderation");
  const f = parseFilters(await searchParams);
  const viewer = { id: admin.id, genderId: admin.genderId };
  const [counts, { rows, total }] = await Promise.all([getQueueCounts(viewer), listQueue(f, viewer)]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const locale = htmlLang[lang];
  const num = new Intl.NumberFormat(locale);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{t.title}</h1>
        <p className="mt-1 text-sm text-muted">{t.subtitle}</p>
      </div>

      {admin.genderId === null ? (
        <p className="flex items-start gap-2.5 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
          <AlertIcon className="mt-px h-5 w-5 shrink-0" strokeWidth={2} />
          {t.noGender}
        </p>
      ) : admin.genderId === 1 ? (
        <p className="rounded-2xl bg-blush px-4 py-3 text-sm text-navy/80">{t.maleNotice}</p>
      ) : null}

      {f.done ? (
        <p role="status" className="flex items-center gap-2.5 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">
          <CheckIcon className="h-5 w-5 shrink-0" strokeWidth={2.4} />
          {t.done}
        </p>
      ) : null}

      <nav aria-label={t.title} className="flex gap-1.5 overflow-x-auto pb-1">
        {QUEUE_TABS.map((tab) => {
          const active = tab === f.tab;
          return (
            <Link
              key={tab}
              href={href(lang, f, { tab, gender: f.gender, priority: null })}
              aria-current={active ? "page" : undefined}
              className={`flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors ${
                active ? "bg-white text-rose shadow-[0_8px_24px_-12px_rgba(236,106,156,0.45)]" : "text-navy/75 hover:bg-white/70 hover:text-rose"
              }`}
            >
              {t.tabs[tab]}
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${counts[tab] > 0 ? "bg-rose text-white" : "bg-blush text-muted"}`}>
                {num.format(counts[tab])}
              </span>
            </Link>
          );
        })}
      </nav>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-line bg-white px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t.filters.gender}>
          <span className="mr-1 text-xs font-bold tracking-wide text-muted uppercase">{t.filters.gender}</span>
          <Pill href={href(lang, f, { gender: null })} active={f.gender === null}>{t.filters.all}</Pill>
          <Pill href={href(lang, f, { gender: 1 })} active={f.gender === 1}>{t.filters.male}</Pill>
          <Pill href={href(lang, f, { gender: 2 })} active={f.gender === 2}>{t.filters.female}</Pill>
        </div>
        {f.tab !== "appeal" ? (
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t.filters.priority}>
            <span className="mr-1 text-xs font-bold tracking-wide text-muted uppercase">{t.filters.priority}</span>
            <Pill href={href(lang, f, { priority: null })} active={f.priority === null}>{t.filters.all}</Pill>
            {PRIORITIES.map((p) => (
              <Pill key={p} href={href(lang, f, { priority: p })} active={f.priority === p}>{t.priority[p]}</Pill>
            ))}
          </div>
        ) : null}
      </div>


      {rows.length === 0 ? (
        <div className="rounded-3xl border border-line bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blush text-rose">
            <CheckIcon className="h-6 w-6" strokeWidth={2.2} />
          </span>
          <p className="mt-3 font-semibold text-navy">{t.empty}</p>
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white">
          {rows.map((row) => {
            const status =
              row.assigneeId && row.lockActive
                ? row.assigneeId === admin.id
                  ? t.status.mine
                  : fill(t.status.other, { name: row.assigneeName ?? "—" })
                : t.status.pending;
            const content = (
              <div className="grid gap-x-4 gap-y-1.5 px-5 py-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_auto_auto] sm:items-center">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${row.subjectGender === 2 ? "bg-[#d9558b]" : row.subjectGender === 1 ? "bg-[#6250d6]" : "bg-line"}`}
                    aria-hidden="true"
                  />
                  <span className="truncate font-semibold text-navy">{row.subjectName ?? t.unnamed}</span>
                </div>
                <span className="truncate text-sm text-navy/75">{previewText(row, f.tab, t)}</span>
                <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
                  {f.tab !== "appeal" ? (
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${PRIORITY_STYLE[row.priority]}`}>{t.priority[row.priority]}</span>
                  ) : null}
                  {waitingFor(row.createdAt, locale)}
                  {row.overdue ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-800">
                      <AlertIcon className="h-3.5 w-3.5" strokeWidth={2.4} />
                      {t.overdue}
                    </span>
                  ) : null}
                </span>
                <span className="text-sm font-medium text-navy/70 sm:text-right">{status}</span>
              </div>
            );
            return (
              <li key={row.id}>
                <Link
                  href={
                    f.tab === "report"
                      ? `/${lang}/admin/reports/${row.entityId}`
                      : f.tab === "appeal"
                        ? `/${lang}/admin/moderation/appeals/${row.entityId}`
                        : `/${lang}/admin/moderation/${row.id}`
                  }
                  className="block transition-colors hover:bg-blush/60"
                >
                  {content}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 ? (
        <nav className="flex items-center justify-between text-sm font-semibold" aria-label={fill(t.pagination.page, { page: f.page, pages })}>
          {f.page > 1 ? <Link href={href(lang, f, { page: f.page - 1 })} className="text-rose hover:text-rose-dark">← {t.pagination.prev}</Link> : <span />}
          <span className="text-muted">{fill(t.pagination.page, { page: f.page, pages })}</span>
          {f.page < pages ? <Link href={href(lang, f, { page: f.page + 1 })} className="text-rose hover:text-rose-dark">{t.pagination.next} →</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}

function QueueSkeleton() {
  return (
    <div className="animate-pulse space-y-5" aria-hidden="true">
      <div className="h-12 w-56 rounded-2xl bg-blush" />
      <div className="h-11 rounded-2xl bg-blush" />
      <div className="h-80 rounded-3xl bg-blush" />
    </div>
  );
}

export default async function ModerationPage({ params, searchParams }: PageProps<"/[lang]/admin/moderation">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<QueueSkeleton />}>
      <Queue lang={lang} searchParams={searchParams} t={dict.admin.moderation} />
    </Suspense>
  );
}
