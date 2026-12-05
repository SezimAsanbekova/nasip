import "server-only";

import { Prisma, type TransactionStatus, type WalletTransactionType } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getSettingNumber } from "@/lib/settings";

/** Финансы (ТЗ 3.16). Все суммы в БД — в тыйынах, на экране — в сомах. */

export const FINANCE_TABS = ["overview", "transactions", "payments"] as const;
export type FinanceTab = (typeof FINANCE_TABS)[number];
export const TX_TYPES = ["top_up", "call_charge", "refund", "adjustment"] as const satisfies readonly WalletTransactionType[];
export const TX_STATUSES = ["pending", "completed", "failed", "reversed"] as const satisfies readonly TransactionStatus[];
export const FINANCE_PAGE_SIZE = 30;
const TZ = "Asia/Bishkek";

export const toSom = (tyiyn: bigint | number) => Number(tyiyn) / 100;

export type TxFilters = { type: WalletTransactionType | null; status: TransactionStatus | null; q: string; from: string | null; to: string | null; page: number };

const dateBound = (d: string | null, end = false) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T${end ? "23:59:59.999" : "00:00:00"}+06:00`) : null);

function userFilter(q: string): Prisma.UserWhereInput | undefined {
  const s = q.trim();
  if (!s) return undefined;
  const digits = s.replace(/\D/g, "");
  return { OR: [{ email: { contains: s.toLowerCase() } }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])] };
}

export async function listTransactions(f: TxFilters) {
  const from = dateBound(f.from);
  const to = dateBound(f.to, true);
  const user = userFilter(f.q);
  const where: Prisma.WalletTransactionWhereInput = {
    ...(f.type ? { type: f.type } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    ...(user ? { wallet: { user } } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.walletTransaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * FINANCE_PAGE_SIZE,
      take: FINANCE_PAGE_SIZE,
      select: {
        id: true,
        type: true,
        status: true,
        amount: true,
        balanceAfter: true,
        description: true,
        createdAt: true,
        videoCallId: true,
        wallet: { select: { user: { select: { id: true, email: true, phone: true, profile: { select: { firstName: true } } } } } },
        refund: { select: { id: true } },
      },
    }),
    prisma.walletTransaction.count({ where }),
  ]);
  // Списания, по которым уже сделан возврат (ключ идемпотентности refund:<id>)
  const chargeIds = rows.filter((r) => r.type === "call_charge").map((r) => `refund:${r.id}`);
  const refunded = chargeIds.length
    ? new Set((await prisma.walletTransaction.findMany({ where: { idempotencyKey: { in: chargeIds } }, select: { idempotencyKey: true } })).map((r) => r.idempotencyKey.slice(7)))
    : new Set<string>();
  return { rows: rows.map((r) => ({ ...r, refunded: refunded.has(r.id) })), total };
}

export async function listPayments(f: Pick<TxFilters, "q" | "from" | "to" | "page">) {
  const from = dateBound(f.from);
  const to = dateBound(f.to, true);
  const user = userFilter(f.q);
  const where: Prisma.PaymentWhereInput = {
    ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
    ...(user ? { user } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * FINANCE_PAGE_SIZE,
      take: FINANCE_PAGE_SIZE,
      select: {
        id: true,
        provider: true,
        externalPaymentId: true,
        amount: true,
        status: true,
        failureReason: true,
        paidAt: true,
        createdAt: true,
        user: { select: { id: true, email: true, phone: true } },
      },
    }),
    prisma.payment.count({ where }),
  ]);
  return { rows, total };
}

export type RevenueRow = { period: string; charges: number; refunds: number; topUps: number; calls: number };

/** Выручка: списания за звонки минус возвраты; отдельно — пополнения. По дням (30) и месяцам (12). */
export async function revenueReport() {
  const query = (unit: "day" | "month", since: Prisma.Sql) =>
    prisma.$queryRaw<RevenueRow[]>(Prisma.sql`
      WITH tx AS (
        SELECT date_trunc(${unit}, t.created_at AT TIME ZONE ${TZ}) AS p, t.type::text AS type, t.amount
        FROM wallet_transactions t
        WHERE t.status::text = 'completed' AND t.created_at >= ${since}
      ), pay AS (
        SELECT date_trunc(${unit}, p.paid_at AT TIME ZONE ${TZ}) AS p, p.amount
        FROM payments p WHERE p.status::text = 'succeeded' AND p.paid_at >= ${since}
      ), periods AS (
        SELECT p FROM tx UNION SELECT p FROM pay
      )
      SELECT to_char(periods.p, ${unit === "day" ? "YYYY-MM-DD" : "YYYY-MM"}) AS period,
             coalesce((SELECT sum(amount) FROM tx WHERE tx.p = periods.p AND type = 'call_charge'), 0)::float8 AS charges,
             coalesce((SELECT sum(amount) FROM tx WHERE tx.p = periods.p AND type = 'refund'), 0)::float8 AS refunds,
             coalesce((SELECT sum(amount) FROM pay WHERE pay.p = periods.p), 0)::float8 AS "topUps",
             (SELECT count(*) FROM tx WHERE tx.p = periods.p AND type = 'call_charge')::int AS calls
      FROM periods ORDER BY periods.p DESC`);

  const [daily, monthly, price] = await Promise.all([
    query("day", Prisma.sql`now() - interval '30 days'`),
    query("month", Prisma.sql`date_trunc('month', now() - interval '11 months')`),
    getSettingNumber("video_call_price"),
  ]);
  return { daily, monthly, priceTyiyn: price ?? 20000 };
}

export async function getChargeForRefund(id: string) {
  return prisma.walletTransaction.findUnique({
    where: { id },
    select: { id: true, type: true, status: true, amount: true, walletId: true, wallet: { select: { userId: true, isFrozen: true } } },
  });
}
