import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge, DataTable, EmptyState, FilterBar, FilterGroup, PageHeader, Pagination, PanelSkeleton, type Tone } from "@/components/admin/ui";
import { listReports, REPORT_REASONS, REPORT_STATUSES, REPORTS_PAGE_SIZE, type ReportFilters } from "@/lib/admin/reports";
import { requireAdmin } from "@/lib/auth/admin";
import { panelBase } from "@/lib/auth/permissions";
import type { ReportStatus } from "@/lib/generated/prisma/client";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";

type Search = Record<string, string | string[] | undefined>;
const STATUS_TONE: Record<ReportStatus, Tone> = { open: "rose", in_review: "warning", resolved: "success", dismissed: "neutral" };

function parse(sp: Search): ReportFilters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  return {
    status: REPORT_STATUSES.find((s) => s === one("status")) ?? "active",
    reason: REPORT_REASONS.find((r) => r === one("reason")) ?? null,
    page: Math.max(1, Number.parseInt(one("page"), 10) || 1),
  };
}

function hrefFor(base: string, f: ReportFilters, patch: Partial<ReportFilters>) {
  const next = { ...f, page: 1, ...patch };
  const p = new URLSearchParams();
  if (next.status !== "active") p.set("status", next.status);
  if (next.reason) p.set("reason", next.reason);
  if (next.page > 1) p.set("page", String(next.page));
  const qs = p.toString();
  return `${base}/reports${qs ? `?${qs}` : ""}`;
}

async function Reports({ lang, searchParams, dict }: { lang: Locale; searchParams: Promise<Search>; dict: Dictionary["admin"] }) {
  const admin = await requireAdmin(lang, "reports");
  const base = panelBase(lang, admin.role);
  const f = parse(await searchParams);
  const { rows, total } = await listReports(f);
  const t = dict.reports;
  const c = dict.common;
  const dateTime = new Intl.DateTimeFormat(htmlLang[lang], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bishkek" });
  const who = (p: (typeof rows)[number]["reported"]) => p.profile?.firstName ?? p.email ?? p.phone;

  return (
    <div className="space-y-5">
      <PageHeader title={t.title} subtitle={t.subtitle} />
      <FilterBar>
        <FilterGroup
          label={t.filters.status}
          options={[
            { href: hrefFor(base, f, { status: "active" }), label: t.filters.active, active: f.status === "active" },
            ...REPORT_STATUSES.map((s) => ({ href: hrefFor(base, f, { status: s }), label: t.status[s], active: f.status === s })),
          ]}
        />
        <FilterGroup
          label={t.filters.reason}
          options={[{ href: hrefFor(base, f, { reason: null }), label: c.all, active: !f.reason }, ...REPORT_REASONS.map((r) => ({ href: hrefFor(base, f, { reason: r }), label: t.reasons[r], active: f.reason === r }))]}
        />
      </FilterBar>

      {rows.length === 0 ? (
        <EmptyState>{t.empty}</EmptyState>
      ) : (
        <DataTable head={[t.columns.reason, t.columns.reported, t.columns.reporter, t.columns.status, t.columns.created]}>
          {rows.map((r) => (
            <tr key={r.id} className="transition-colors hover:bg-blush/50">
              <td className="px-4 py-3">
                <Link href={`${base}/reports/${r.id}`} className="font-semibold text-navy hover:text-rose">{t.reasons[r.reason]}</Link>
                <div className="mt-1 flex flex-wrap gap-1">
                  {r.isEmergency ? <Badge tone="danger">{t.emergency}</Badge> : null}
                  {r.priority === "urgent" || r.priority === "high" ? <Badge tone="warning">{dict.moderation.priority[r.priority]}</Badge> : null}
                </div>
              </td>
              <td className="px-4 py-3 text-navy/80">{who(r.reported)}</td>
              <td className="px-4 py-3 text-navy/80">{who(r.reporter)}</td>
              <td className="px-4 py-3">
                <Badge tone={STATUS_TONE[r.status]}>{t.status[r.status]}</Badge>
                {r.assignedTo && r.status === "in_review" ? (
                  <div className="mt-1 text-xs text-muted">{r.assignedTo.staffProfile?.displayName ?? r.assignedTo.email}</div>
                ) : null}
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-navy/80">{dateTime.format(r.createdAt)}</td>
            </tr>
          ))}
        </DataTable>
      )}

      <Pagination page={f.page} pages={Math.max(1, Math.ceil(total / REPORTS_PAGE_SIZE))} hrefFor={(page) => hrefFor(base, f, { page })} t={c.pagination} />
    </div>
  );
}

export default async function ReportsPage({ params, searchParams }: PageProps<"/[lang]/admin/reports">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Reports lang={lang} searchParams={searchParams} dict={dict.admin} />
    </Suspense>
  );
}
