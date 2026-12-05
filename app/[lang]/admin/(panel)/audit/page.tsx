import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge, buttonClass, EmptyState, inputClass, PageHeader, Pagination, PanelSkeleton } from "@/components/admin/ui";
import { AUDIT_GROUPS, AUDIT_PAGE_SIZE, listAuditActors, listAuditLog, type AuditFilters } from "@/lib/admin/audit-log";
import { requireAdmin } from "@/lib/auth/admin";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";

type Search = Record<string, string | string[] | undefined>;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Куда ведёт объект записи (если для него есть страница в админке). */
const ENTITY_LINK: Record<string, string> = { user: "users", report: "reports" };

function parse(sp: Search): AuditFilters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const date = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(one(k)) ? one(k) : null);
  return {
    actor: UUID_RE.test(one("actor")) ? one("actor") : null,
    group: AUDIT_GROUPS.find((g) => g === one("group")) ?? null,
    from: date("from"),
    to: date("to"),
    page: Math.max(1, Number.parseInt(one("page"), 10) || 1),
  };
}

function hrefFor(lang: Locale, f: AuditFilters, page: number) {
  const p = new URLSearchParams();
  if (f.actor) p.set("actor", f.actor);
  if (f.group) p.set("group", f.group);
  if (f.from) p.set("from", f.from);
  if (f.to) p.set("to", f.to);
  if (page > 1) p.set("page", String(page));
  const qs = p.toString();
  return `/${lang}/admin/audit${qs ? `?${qs}` : ""}`;
}

const json = (v: unknown) => (v === null || v === undefined ? null : JSON.stringify(v, null, 2));

async function Audit({ lang, searchParams, dict }: { lang: Locale; searchParams: Promise<Search>; dict: Dictionary["admin"] }) {
  await requireAdmin(lang, "audit");
  const f = parse(await searchParams);
  const [{ rows, total }, actors] = await Promise.all([listAuditLog(f), listAuditActors()]);
  const t = dict.audit;
  const dateTime = new Intl.DateTimeFormat(htmlLang[lang], { dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Bishkek" });

  return (
    <div className="space-y-5">
      <PageHeader title={t.title} subtitle={t.subtitle} />

      <form action={`/${lang}/admin/audit`} className="grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto_auto]">
        <select name="actor" defaultValue={f.actor ?? ""} aria-label={t.filters.actor} className={inputClass}>
          <option value="">{t.filters.allActors}</option>
          {actors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select name="group" defaultValue={f.group ?? ""} aria-label={t.filters.group} className={inputClass}>
          <option value="">{dict.common.all}</option>
          {AUDIT_GROUPS.map((g) => <option key={g} value={g}>{t.groups[g]}</option>)}
        </select>
        <input name="from" type="date" defaultValue={f.from ?? ""} aria-label={t.filters.from} className={inputClass} />
        <input name="to" type="date" defaultValue={f.to ?? ""} aria-label={t.filters.to} className={inputClass} />
        <button type="submit" className={buttonClass.primary}>{t.filters.apply}</button>
      </form>

      {rows.length === 0 ? (
        <EmptyState>{t.empty}</EmptyState>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white">
          {rows.map((r) => {
            const link = r.entityId && ENTITY_LINK[r.entityType] ? `/${lang}/admin/${ENTITY_LINK[r.entityType]}/${r.entityId}` : null;
            const before = json(r.oldValues);
            const after = json(r.newValues);
            return (
              <li key={r.id}>
                <details className="group">
                  <summary className="grid cursor-pointer list-none gap-x-4 gap-y-1 px-5 py-3.5 text-sm transition-colors hover:bg-blush/50 sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1.3fr)_auto] sm:items-center">
                    <span className="text-xs text-muted tabular-nums">{dateTime.format(r.createdAt)}</span>
                    <span className="truncate font-semibold text-navy">{r.actor?.staffProfile?.displayName ?? r.actor?.email ?? t.system}</span>
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="truncate text-navy">{dict.actions[r.action as keyof typeof dict.actions] ?? ""}</span>
                      <code className="truncate rounded-lg bg-blush px-2 py-0.5 text-xs text-navy">{r.action}</code>
                      {r.actorRole ? <Badge tone="info">{dict.panel.roles[r.actorRole as "admin" | "moderator"] ?? r.actorRole}</Badge> : null}
                    </span>
                    <span className="text-xs text-rose group-open:hidden">{t.details}</span>
                  </summary>
                  <div className="space-y-2 bg-blush/40 px-5 py-4 text-sm">
                    <p className="text-navy/80">
                      {t.columns.entity}: <span className="font-mono text-xs">{r.entityType}</span>{" "}
                      {link ? <Link href={link} className="font-mono text-xs text-rose hover:text-rose-dark">{r.entityId}</Link> : <span className="font-mono text-xs">{r.entityId ?? ""}</span>}
                    </p>
                    {r.reason ? <p className="text-navy">{t.columns.reason}: {r.reason}</p> : null}
                    {before || after ? (
                      <div className="grid gap-2 md:grid-cols-2">
                        {before ? <div><p className="text-xs font-bold text-muted uppercase">{t.before}</p><pre className="mt-1 overflow-x-auto rounded-xl bg-white p-3 text-xs whitespace-pre-wrap text-navy/80">{before}</pre></div> : null}
                        {after ? <div><p className="text-xs font-bold text-muted uppercase">{t.after}</p><pre className="mt-1 overflow-x-auto rounded-xl bg-white p-3 text-xs whitespace-pre-wrap text-navy/80">{after}</pre></div> : null}
                      </div>
                    ) : null}
                    <p className="text-xs text-muted">
                      {t.ip}: {r.ipAddress ?? "—"} · {t.userAgent}: {r.userAgent ?? "—"}
                    </p>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}

      <Pagination page={f.page} pages={Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE))} hrefFor={(page) => hrefFor(lang, f, page)} t={dict.common.pagination} />
    </div>
  );
}

export default async function AuditPage({ params, searchParams }: PageProps<"/[lang]/admin/audit">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Audit lang={lang} searchParams={searchParams} dict={dict.admin} />
    </Suspense>
  );
}
