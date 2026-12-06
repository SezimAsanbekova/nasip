import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ComponentType, type ReactNode, type SVGProps } from "react";
import { BarList, GenderSplit } from "@/components/admin/breakdown";
import { TrendChart, type DayLabels } from "@/components/admin/trend-chart";
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  BanIcon,
  CheckIcon,
  EyeOffIcon,
  FlagIcon,
  HeartIcon,
  HourglassIcon,
  RingsIcon,
  ShieldCheckIcon,
  SparkIcon,
  UserPlusIcon,
  UsersIcon,
  WalletIcon,
} from "@/components/landing/icons";
import { getDashboardData, parsePeriod, PERIODS, type DashboardData, type KpiMetric, type Period } from "@/lib/admin/dashboard";
import { getStaffActivity, type StaffActivityRow } from "@/lib/admin/staff-activity";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth/admin";
import { panelBase } from "@/lib/auth/permissions";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";

type Texts = Dictionary["admin"]["dashboard"];
type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

// ---------------------------------------------------------------------------
// Фильтр периода — одна строка над всеми данными, управляет всем ниже
// ---------------------------------------------------------------------------
function PeriodFilter({ base, period, t }: { base: string; period: Period; t: Texts }) {
  return (
    <nav aria-label={t.period} className="flex rounded-full border border-line bg-white p-1 text-sm font-semibold">
      {PERIODS.map((p) => (
        <Link
          key={p}
          href={`${base}?period=${p}`}
          scroll={false}
          aria-current={p === period ? "page" : undefined}
          className={`rounded-full px-3.5 py-1.5 transition-colors ${p === period ? "bg-rose-btn text-white" : "text-muted hover:text-rose"}`}
        >
          {t.periods[String(p) as keyof Texts["periods"]]}
        </Link>
      ))}
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Требует внимания: очереди модерации (не зависят от периода)
// ---------------------------------------------------------------------------
function AttentionTile({ icon: IconCmp, label, value, num }: { icon: Icon; label: string; value: number; num: Intl.NumberFormat }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-white px-4 py-3.5">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${value > 0 ? "bg-rose text-white" : "bg-blush text-rose"}`}>
        <IconCmp className="h-5 w-5" strokeWidth={1.9} />
      </span>
      <span className="min-w-0">
        <span className="block font-display text-2xl leading-tight font-bold text-navy">{num.format(value)}</span>
        <span className="block text-xs leading-snug font-medium break-words hyphens-auto text-muted">{label}</span>
      </span>
    </div>
  );
}

function Attention({ data, t, num }: { data: DashboardData["attention"]; t: Texts["attention"]; num: Intl.NumberFormat }) {
  return (
    <section className="rounded-3xl bg-[linear-gradient(115deg,#fde7f0_0%,#fef2f6_45%,#fbe6ee_100%)] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold text-navy">{t.title}</h2>
        {data.overdue > 0 ? (
          <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-200">
            <AlertIcon className="h-4 w-4" strokeWidth={2.2} />
            {fill(t.overdue, { count: num.format(data.overdue) })}
          </p>
        ) : (
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted">
            <CheckIcon className="h-4 w-4 text-rose" strokeWidth={2.4} />
            {t.clear}
          </p>
        )}
      </div>
      <div className="mt-4 grid gap-3 min-[480px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
        <AttentionTile icon={UserPlusIcon} label={t.profiles} value={data.profiles} num={num} />
        <AttentionTile icon={EyeOffIcon} label={t.photos} value={data.photos} num={num} />
        <AttentionTile icon={ShieldCheckIcon} label={t.verifications} value={data.verifications} num={num} />
        <AttentionTile icon={FlagIcon} label={t.reports} value={data.reports} num={num} />
        <AttentionTile icon={HourglassIcon} label={t.appeals} value={data.appeals} num={num} />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// KPI за период с изменением к предыдущему такому же периоду
// ---------------------------------------------------------------------------
const KPI_META: Record<KpiMetric, { icon: Icon; upIsGood: boolean }> = {
  registrations: { icon: UserPlusIcon, upIsGood: true },
  matches: { icon: HeartIcon, upIsGood: true },
  calls: { icon: SparkIcon, upIsGood: true },
  ai: { icon: ShieldCheckIcon, upIsGood: false },
  blocks: { icon: BanIcon, upIsGood: false },
  marriages: { icon: RingsIcon, upIsGood: true },
  revenue: { icon: WalletIcon, upIsGood: true },
};

function Delta({ value, previous, upIsGood, period, t, locale }: { value: number; previous: number; upIsGood: boolean; period: Period; t: Texts["kpis"]; locale: string }) {
  if (value === previous) return <p className="mt-2 text-xs font-medium text-muted">{t.noChange}</p>;
  if (previous === 0) return <p className="mt-2 text-xs font-medium text-muted">{t.newValue}</p>;

  const change = (value - previous) / previous;
  const good = change > 0 === upIsGood;
  const Arrow = change > 0 ? ArrowUpIcon : ArrowDownIcon;
  const pct = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0, signDisplay: "always" });
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-xs font-medium text-muted">
      <span className={`inline-flex items-center gap-0.5 font-bold ${good ? "text-emerald-700" : "text-red-700"}`}>
        <Arrow className="h-3.5 w-3.5" strokeWidth={2.4} />
        {pct.format(change)}
      </span>
      {fill(t.vsPrevious, { days: period })}
    </p>
  );
}

function KpiTile({ icon: IconCmp, label, value, children }: { icon: Icon; label: string; value: string; children?: ReactNode }) {
  return (
    <div className="rounded-3xl border border-line bg-white p-4 sm:p-5">
      <div className="flex items-start gap-2.5 text-sm leading-snug font-medium text-muted">
        <span className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blush text-rose min-[480px]:flex">
          <IconCmp className="h-4.5 w-4.5" strokeWidth={1.9} />
        </span>
        {label}
      </div>
      <p className="mt-3 font-display text-2xl font-bold text-navy sm:text-3xl">{value}</p>
      {children}
    </div>
  );
}


// ---------------------------------------------------------------------------
// Работа сотрудников — только для администратора
// ---------------------------------------------------------------------------
function StaffActivity({ rows, base, t, roles, dateTime }: { rows: StaffActivityRow[]; base: string; t: Texts["staff"]; roles: Record<"admin" | "moderator", string>; dateTime: Intl.DateTimeFormat }) {
  const cell = (n: number) => <td className={`px-4 py-3 text-right tabular-nums ${n > 0 ? "font-semibold text-navy" : "text-muted"}`}>{n}</td>;
  return (
    <section className="rounded-3xl border border-line bg-white p-5 sm:p-6">
      <h2 className="font-display text-lg font-semibold text-navy">{t.title}</h2>
      <p className="mt-0.5 text-sm text-muted">{t.subtitle}</p>
      <div className="mt-4 overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-blush text-left text-xs font-bold tracking-wide text-muted uppercase">
            <tr>
              <th scope="col" className="px-4 py-2.5">{t.columns.staff}</th>
              <th scope="col" className="px-4 py-2.5 text-right">{t.columns.approved}</th>
              <th scope="col" className="px-4 py-2.5 text-right">{t.columns.rejected}</th>
              <th scope="col" className="px-4 py-2.5 text-right">{t.columns.reports}</th>
              <th scope="col" className="px-4 py-2.5 text-right">{t.columns.blocks}</th>
              <th scope="col" className="px-4 py-2.5 text-right">{t.columns.appeals}</th>
              <th scope="col" className="px-4 py-2.5">{t.columns.last}</th>
              <th scope="col" className="px-4 py-2.5"><span className="sr-only">{t.log}</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.userId}>
                <td className="px-4 py-3">
                  <Link href={`${base}/users/${r.userId}`} className="font-semibold text-navy hover:text-rose">{r.name ?? r.email}</Link>
                  <div className="text-xs text-muted">{roles[r.role]}{r.name ? "" : ` · ${t.noProfile}`}</div>
                </td>
                {cell(r.approved)}
                {cell(r.rejected)}
                {cell(r.reports)}
                {cell(r.blocks)}
                {cell(r.appeals)}
                <td className="px-4 py-3 whitespace-nowrap text-navy/80">{r.lastActionAt ? dateTime.format(r.lastActionAt) : t.never}</td>
                <td className="px-4 py-3 text-right">
                  <Link href={`${base}/audit?actor=${r.userId}`} className="text-sm font-semibold text-rose hover:text-rose-dark">{t.log} →</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
async function Dashboard({ lang, searchParams, t, roles }: { lang: Locale; searchParams: Promise<Record<string, string | string[] | undefined>>; t: Texts; roles: Record<"admin" | "moderator", string> }) {
  const admin = await requireAdmin(lang);
  const base = panelBase(lang, admin.role);
  const period = parsePeriod((await searchParams).period);
  const [data, logins] = await Promise.all([
    getDashboardData(period, lang),
    prisma.auditLog.findMany({
      where: { actorUserId: admin.id, action: { in: ["auth.admin_login", "auth.moderator_login"] } },
      orderBy: { createdAt: "desc" },
      take: 2,
      select: { createdAt: true },
    }),
  ]);

  const staff = admin.role === "admin" ? await getStaffActivity(new Date(`${data.range.from}T00:00:00+06:00`)) : null;
  const locale = htmlLang[lang];
  const num = new Intl.NumberFormat(locale);
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  const big = (value: number) => (value >= 10_000 ? compact.format(value) : num.format(value));
  const dayFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "UTC" });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Bishkek" });
  const asDay = (iso: string) => dayFmt.format(new Date(`${iso}T00:00:00Z`));
  const previousLogin = logins[1]?.createdAt;
  const names = { notSet: t.demographics.notSet, other: t.demographics.other };
  const shortDay = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const longDay = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", weekday: "short", timeZone: "UTC" });
  const dayLabels: DayLabels = Object.fromEntries(
    data.trends.registrations.map(({ day }) => {
      const date = new Date(`${day}T00:00:00Z`);
      return [day, { short: shortDay.format(date), long: longDay.format(date) }];
    }),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{t.title}</h1>
          <p className="mt-1 text-sm text-muted">
            {fill(t.range, { from: asDay(data.range.from), to: asDay(data.range.to) })}
            {" · "}
            {previousLogin ? fill(t.lastLogin, { date: dateTime.format(previousLogin) }) : t.firstLogin}
          </p>
        </div>
        <PeriodFilter base={base} period={period} t={t} />
      </div>

      <Attention data={data.attention} t={t.attention} num={num} />

      <section aria-labelledby="kpi-title">
        <h2 id="kpi-title" className="sr-only">{t.kpis.title}</h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <KpiTile icon={UsersIcon} label={t.kpis.activeUsers} value={big(data.activeUsers)}>
            <p className="mt-2 text-xs font-medium text-muted">{t.kpis.activeHint}</p>
          </KpiTile>
          {/* Модератору — статистика частично (ТЗ 2.2): без финансов */}
          {data.kpis.filter((k) => admin.role === "admin" || k.metric !== "revenue").map((k) => {
            const value = k.metric === "revenue" ? k.value / 100 : k.value;
            const previous = k.metric === "revenue" ? k.previous / 100 : k.previous;
            return (
              <KpiTile key={k.metric} icon={KPI_META[k.metric].icon} label={t.kpis[k.metric]} value={big(value)}>
                <Delta value={value} previous={previous} upIsGood={KPI_META[k.metric].upIsGood} period={period} t={t.kpis} locale={locale} />
              </KpiTile>
            );
          })}
        </div>
      </section>

      <TrendChart series={data.trends} dayLabels={dayLabels} t={t.trend} />

      {staff ? <StaffActivity rows={staff} base={base} t={t.staff} roles={roles} dateTime={dateTime} /> : null}

      <section className="rounded-3xl border border-line bg-white p-5 sm:p-6">
        <h2 className="font-display text-lg font-semibold text-navy">{t.demographics.title}</h2>
        <p className="mt-0.5 text-sm text-muted">{fill(t.demographics.subtitle, { count: num.format(data.demographics.total) })}</p>
        {data.demographics.total === 0 ? (
          <p className="mt-6 rounded-2xl bg-blush px-4 py-8 text-center text-sm font-medium text-muted">{t.demographics.empty}</p>
        ) : (
          <div className="mt-6 grid gap-8 lg:grid-cols-3">
            <GenderSplit slices={data.demographics.gender} total={data.demographics.total} title={t.demographics.gender} names={names} locale={locale} />
            <BarList slices={data.demographics.region} title={t.demographics.region} names={names} locale={locale} />
            <BarList slices={data.demographics.nationality} title={t.demographics.nationality} names={names} locale={locale} />
          </div>
        )}
      </section>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="animate-pulse space-y-6" aria-hidden="true">
      <div className="h-12 w-64 rounded-2xl bg-blush" />
      <div className="h-40 rounded-3xl bg-blush" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="h-32 rounded-3xl bg-blush" />
        ))}
      </div>
      <div className="h-80 rounded-3xl bg-blush" />
    </div>
  );
}

export default async function AdminDashboardPage({ params, searchParams }: PageProps<"/[lang]/admin">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Dashboard lang={lang} searchParams={searchParams} t={dict.admin.dashboard} roles={dict.admin.panel.roles} />
    </Suspense>
  );
}
