import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge, buttonClass, DataTable, EmptyState, FilterBar, FilterGroup, inputClass, PageHeader, Pagination, PanelSkeleton, USER_STATUS_TONE } from "@/components/admin/ui";
import { releaseExpiredBans } from "@/lib/admin/sanctions";
import { listUsers, ROLE_FILTERS, USER_STATUSES, USERS_PAGE_SIZE, type UserFilters } from "@/lib/admin/users";
import { requireAdmin } from "@/lib/auth/admin";
import { can, panelBase } from "@/lib/auth/permissions";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";

type Search = Record<string, string | string[] | undefined>;


function parse(sp: Search): UserFilters {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  return {
    q: one("q").slice(0, 100),
    status: USER_STATUSES.find((s) => s === one("status")) ?? null,
    role: ROLE_FILTERS.find((r) => r === one("role")) ?? null,
    gender: one("gender") === "1" ? 1 : one("gender") === "2" ? 2 : null,
    page: Math.max(1, Number.parseInt(one("page"), 10) || 1),
  };
}

function hrefFor(base: string, f: UserFilters, patch: Partial<UserFilters>) {
  const next = { ...f, page: 1, ...patch };
  const p = new URLSearchParams();
  if (next.q) p.set("q", next.q);
  if (next.status) p.set("status", next.status);
  if (next.role) p.set("role", next.role);
  if (next.gender) p.set("gender", String(next.gender));
  if (next.page > 1) p.set("page", String(next.page));
  const qs = p.toString();
  return `${base}/users${qs ? `?${qs}` : ""}`;
}

async function Users({ lang, searchParams, dict }: { lang: Locale; searchParams: Promise<Search>; dict: Dictionary["admin"] }) {
  const admin = await requireAdmin(lang, "users");
  const base = panelBase(lang, admin.role);
  await releaseExpiredBans();
  const f = parse(await searchParams);
  const { rows, total } = await listUsers(f);
  const t = dict.users;
  const c = dict.common;
  const locale = htmlLang[lang];
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Asia/Bishkek" });

  return (
    <div className="space-y-5">
      <PageHeader
        title={t.title}
        subtitle={t.subtitle}
        actions={can(admin.role, "users.manageStaff") ? <Link href={`${base}/users/new`} className={buttonClass.primary}>{t.createStaff}</Link> : null}
      />

      <form action={`${base}/users`} className="flex gap-2" role="search">
        {f.status ? <input type="hidden" name="status" value={f.status} /> : null}
        {f.role ? <input type="hidden" name="role" value={f.role} /> : null}
        <input name="q" defaultValue={f.q} placeholder={t.searchPlaceholder} aria-label={t.subtitle} className={inputClass} maxLength={100} />
        <button type="submit" className={buttonClass.primary}>{c.search}</button>
      </form>

      <FilterBar>
        <FilterGroup
          label={t.filters.status}
          options={[
            { href: hrefFor(base, f, { status: null }), label: c.all, active: !f.status },
            ...(["active", "suspended", "banned", "pending_verification"] as const).map((s) => ({ href: hrefFor(base, f, { status: s }), label: t.status[s], active: f.status === s })),
          ]}
        />
        <FilterGroup
          label={t.filters.role}
          options={[{ href: hrefFor(base, f, { role: null }), label: c.all, active: !f.role }, ...ROLE_FILTERS.map((r) => ({ href: hrefFor(base, f, { role: r }), label: t.roles[r], active: f.role === r }))]}
        />
        <FilterGroup
          label={t.filters.gender}
          options={[
            { href: hrefFor(base, f, { gender: null }), label: c.all, active: !f.gender },
            { href: hrefFor(base, f, { gender: 1 }), label: c.male, active: f.gender === 1 },
            { href: hrefFor(base, f, { gender: 2 }), label: c.female, active: f.gender === 2 },
          ]}
        />
      </FilterBar>

      {rows.length === 0 ? (
        <EmptyState>{t.empty}</EmptyState>
      ) : (
        <DataTable head={[t.columns.user, t.columns.contacts, t.columns.status, t.columns.profile, t.columns.registered, t.columns.active]}>
          {rows.map((u) => (
            <tr key={u.id} className="transition-colors hover:bg-blush/50">
              <td className="px-4 py-3">
                <Link href={`${base}/users/${u.id}`} className="font-semibold text-navy hover:text-rose">
                  {u.name ?? dict.moderation.unnamed}
                </Link>
                <div className="mt-1 flex flex-wrap gap-1">
                  {u.roles.filter((r) => r !== "user").map((r) => (
                    <Badge key={r} tone="info">{t.roles[r as keyof typeof t.roles] ?? r}</Badge>
                  ))}
                </div>
              </td>
              <td className="px-4 py-3 text-navy/80">
                <div>{u.email ?? c.none}</div>
                <div className="text-xs text-muted tabular-nums">{u.phone}</div>
              </td>
              <td className="px-4 py-3"><Badge tone={USER_STATUS_TONE[u.status]}>{t.status[u.status]}</Badge></td>
              <td className="px-4 py-3 text-navy/80">{t.profileStatus[(u.profileStatus ?? "none") as keyof typeof t.profileStatus]}</td>
              <td className="px-4 py-3 whitespace-nowrap text-navy/80">{date.format(u.createdAt)}</td>
              <td className="px-4 py-3 whitespace-nowrap text-navy/80">{u.lastActiveAt ? date.format(u.lastActiveAt) : c.none}</td>
            </tr>
          ))}
        </DataTable>
      )}

      <Pagination page={f.page} pages={Math.max(1, Math.ceil(total / USERS_PAGE_SIZE))} hrefFor={(page) => hrefFor(base, f, { page })} t={c.pagination} />
    </div>
  );
}

export default async function UsersPage({ params, searchParams }: PageProps<"/[lang]/admin/users">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Users lang={lang} searchParams={searchParams} dict={dict.admin} />
    </Suspense>
  );
}
