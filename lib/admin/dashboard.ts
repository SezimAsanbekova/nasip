import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import type { Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";

/**
 * Данные дашборда (ТЗ 3.15 «Статистика»). Пока нет фоновых агрегатов
 * (daily_*_statistics), считаем по рабочим таблицам — при ~10 000
 * пользователей это дёшево. Сутки — по Бишкеку (UTC+6, без перехода на летнее время).
 */

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];
export const parsePeriod = (value: unknown): Period =>
  PERIODS.find((p) => String(p) === value) ?? 30;

export type TrendMetric = "registrations" | "matches" | "calls" | "blocks";
export type KpiMetric = TrendMetric | "ai" | "marriages" | "revenue";

export type Kpi = { metric: KpiMetric; value: number; previous: number };
export type SeriesPoint = { day: string; value: number };
export type Slice = { key: string; label: string | null; value: number };

export type DashboardData = {
  period: Period;
  range: { from: string; to: string };
  kpis: Kpi[];
  activeUsers: number;
  trends: Record<TrendMetric, SeriesPoint[]>;
  attention: {
    profiles: number;
    photos: number;
    verifications: number;
    reports: number;
    appeals: number;
    overdue: number;
  };
  demographics: { total: number; gender: Slice[]; region: Slice[]; nationality: Slice[] };
};

const TZ = "Asia/Bishkek";
const DAY_MS = 86_400_000;
const STAFF_ROLES = Prisma.sql`('admin','super_admin','moderator','support')`;
/** Служебные аккаунты не считаются пользователями платформы. */
const notStaff = (alias: string) => Prisma.sql`NOT EXISTS (
  SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
  WHERE ur.user_id = ${Prisma.raw(alias)}.id AND ur.revoked_at IS NULL AND r.code::text IN ${STAFF_ROLES})`;

/** Описание метрики: откуда, по какой дате, что считать. Только константы — никаких данных пользователя. */
const METRICS: Record<KpiMetric, { from: Prisma.Sql; at: string; where: Prisma.Sql; agg: Prisma.Sql }> = {
  registrations: { from: Prisma.sql`users t`, at: "t.created_at", where: notStaff("t"), agg: Prisma.sql`count(*)` },
  matches: { from: Prisma.sql`matches t`, at: "t.matched_at", where: Prisma.sql`TRUE`, agg: Prisma.sql`count(*)` },
  // Считается только состоявшийся звонок (собеседник ответил) — ТЗ 3.12
  calls: { from: Prisma.sql`video_calls t`, at: "t.connected_at", where: Prisma.sql`t.connected_at IS NOT NULL`, agg: Prisma.sql`count(*)` },
  blocks: {
    from: Prisma.sql`user_sanctions t`,
    at: "t.starts_at",
    where: Prisma.sql`t.type::text IN ('temporary_ban','permanent_ban')`,
    agg: Prisma.sql`count(*)`,
  },
  ai: {
    from: Prisma.sql`message_moderation_results t`,
    at: "t.created_at",
    where: Prisma.sql`t.verdict::text IN ('flagged','blocked')`,
    agg: Prisma.sql`count(*)`,
  },
  marriages: { from: Prisma.sql`success_stories t`, at: "t.created_at", where: Prisma.sql`t.status::text <> 'rejected'`, agg: Prisma.sql`count(*)` },
  // Тыйыны → сомы делаем при выводе
  revenue: { from: Prisma.sql`payments t`, at: "t.paid_at", where: Prisma.sql`t.status::text = 'succeeded'`, agg: Prisma.sql`coalesce(sum(t.amount), 0)` },
};

const bishkekDate = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(date);
const shiftDate = (isoDate: string, days: number) =>
  new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const bishkekMidnight = (isoDate: string) => new Date(`${isoDate}T00:00:00+06:00`);

/** Значения по дням за текущий и предыдущий период одним запросом. */
async function dailySeries(metric: KpiMetric, fromDate: string, toDate: string) {
  const m = METRICS[metric];
  const at = Prisma.raw(m.at);
  const rows = await prisma.$queryRaw<{ day: string; value: number }[]>(Prisma.sql`
    WITH days AS (
      SELECT generate_series(${fromDate}::date, ${toDate}::date, interval '1 day')::date AS d
    ), counted AS (
      SELECT (${at} AT TIME ZONE ${TZ})::date AS d, ${m.agg} AS n
      FROM ${m.from}
      WHERE ${at} >= ${bishkekMidnight(fromDate)} AND ${m.where}
      GROUP BY 1
    )
    SELECT to_char(days.d, 'YYYY-MM-DD') AS day, coalesce(counted.n, 0)::float8 AS value
    FROM days LEFT JOIN counted USING (d)
    ORDER BY days.d`);
  return rows.map((r) => ({ day: r.day, value: Number(r.value) }));
}

async function attention() {
  const overdueBefore = new Date(Date.now() - DAY_MS); // SLA модерации — 24 часа (ТЗ 3.4)
  const open = { status: { in: ["pending", "in_progress"] as ("pending" | "in_progress")[] } };
  const [profiles, photos, verifications, reports, appeals, overdue] = await Promise.all([
    prisma.moderationQueue.count({ where: { ...open, entityType: "profile" } }),
    prisma.moderationQueue.count({ where: { ...open, entityType: "photo" } }),
    prisma.moderationQueue.count({ where: { ...open, entityType: "verification" } }),
    prisma.userReport.count({ where: { status: { in: ["open", "in_review"] } } }),
    prisma.moderationAppeal.count({ where: { status: "pending" } }),
    prisma.moderationQueue.count({
      where: { ...open, OR: [{ dueAt: { lt: new Date() } }, { dueAt: null, createdAt: { lt: overdueBefore } }] },
    }),
  ]);
  return { profiles, photos, verifications, reports, appeals, overdue };
}

/** Разбивка анкет, созданных за период. Длинный хвост сворачивается в «Другие». */
async function demographics(lang: Locale, since: Date) {
  const byColumn = (column: "gender_id" | "region_id" | "nationality_id", table: string, fk: string) =>
    prisma.$queryRaw<{ key: string | null; label: string | null; value: number }[]>(Prisma.sql`
      SELECT p.${Prisma.raw(column)}::text AS key, tr.name AS label, count(*)::int AS value
      FROM profiles p
      LEFT JOIN ${Prisma.raw(table)} tr ON tr.${Prisma.raw(fk)} = p.${Prisma.raw(column)} AND tr.language_code = ${lang}
      WHERE p.created_at >= ${since}
      GROUP BY 1, 2
      ORDER BY value DESC`);

  const [gender, region, nationality] = await Promise.all([
    byColumn("gender_id", "gender_translations", "gender_id"),
    byColumn("region_id", "region_translations", "region_id"),
    byColumn("nationality_id", "nationality_translations", "nationality_id"),
  ]);

  const toSlices = (rows: typeof gender, limit?: number): Slice[] => {
    const slices = rows.map((r) => ({ key: r.key ?? "none", label: r.label, value: Number(r.value) }));
    if (!limit || slices.length <= limit) return slices;
    const rest = slices.slice(limit - 1).reduce((sum, s) => sum + s.value, 0);
    return [...slices.slice(0, limit - 1), { key: "other", label: null, value: rest }];
  };

  return {
    total: gender.reduce((sum, r) => sum + Number(r.value), 0),
    gender: toSlices(gender).sort((a, b) => a.key.localeCompare(b.key)),
    region: toSlices(region, 8),
    nationality: toSlices(nationality, 6),
  };
}

export async function getDashboardData(period: Period, lang: Locale): Promise<DashboardData> {
  const today = bishkekDate(new Date());
  const currentFrom = shiftDate(today, -(period - 1));
  const previousFrom = shiftDate(currentFrom, -period);

  const kpiMetrics: KpiMetric[] = ["registrations", "matches", "calls", "ai", "blocks", "marriages", "revenue"];
  const [series, activeRows, queue, demo] = await Promise.all([
    Promise.all(kpiMetrics.map((m) => dailySeries(m, previousFrom, today))),
    prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
      SELECT count(*)::int AS n FROM users t
      WHERE t.last_active_at >= ${bishkekMidnight(currentFrom)} AND t.status::text = 'active' AND ${notStaff("t")}`),
    attention(),
    demographics(lang, bishkekMidnight(currentFrom)),
  ]);

  const byMetric = Object.fromEntries(kpiMetrics.map((m, i) => [m, series[i]])) as Record<KpiMetric, SeriesPoint[]>;
  const sum = (points: SeriesPoint[]) => points.reduce((total, p) => total + p.value, 0);

  return {
    period,
    range: { from: currentFrom, to: today },
    kpis: kpiMetrics.map((metric) => ({
      metric,
      previous: sum(byMetric[metric].slice(0, period)),
      value: sum(byMetric[metric].slice(period)),
    })),
    activeUsers: Number(activeRows[0]?.n ?? 0),
    trends: {
      registrations: byMetric.registrations.slice(period),
      matches: byMetric.matches.slice(period),
      calls: byMetric.calls.slice(period),
      blocks: byMetric.blocks.slice(period),
    },
    attention: queue,
    demographics: demo,
  };
}
