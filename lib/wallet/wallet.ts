import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getSettingNumber } from "@/lib/settings";
import { kickDispatch } from "@/lib/notifications/dispatch";
import { notify } from "@/lib/notifications/notify";
import { activeProvider } from "./provider";

/**
 * Кошелёк (ТЗ 3.16). Все суммы — в тыйынах (BigInt), 1 сом = 100 тыйын.
 * Каждая операция — двойная запись в wallet_ledger_entries (база проверяет баланс проводок).
 *   пополнение: Дт payment_gateway → Кт user_wallet
 *   оплата звонка: Дт user_wallet → Кт platform_revenue
 *   возврат: Дт platform_revenue → Кт user_wallet (как и ручной возврат в админке)
 * Резерв (wallet_holds) — не проводка: он лишь уменьшает «доступно» до ответа на звонок.
 */

export const MIN_TOP_UP_SOM = 200;
export const MAX_TOP_UP_SOM = 50_000;
/** Возврат, если звонок оборвался по вине платформы в первые 30 секунд (ТЗ 3.16) */
export const EARLY_DROP_REFUND_SECONDS = 30;

type Tx = Prisma.TransactionClient;

export const som = (tyiyn: bigint | number) => Number(tyiyn) / 100;

/** Цена звонка (тыйыны). 0 — звонки бесплатные. */
export async function callPrice() {
  return BigInt(Math.max(0, Math.round((await getSettingNumber("video_call_price")) ?? 20000)));
}

async function ensureWallet(db: Tx | typeof prisma, userId: string) {
  return db.wallet.upsert({ where: { userId }, create: { userId }, update: {}, select: { id: true, balance: true, heldBalance: true } });
}

export async function getWallet(userId: string) {
  const w = await ensureWallet(prisma, userId);
  return { balance: w.balance, held: w.heldBalance, available: w.balance - w.heldBalance };
}

/** История: пополнения, звонки, возвраты (новые сверху). */
export async function walletHistory(userId: string, take = 50) {
  const rows = await prisma.walletTransaction.findMany({
    where: { wallet: { userId }, status: "completed" },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, type: true, amount: true, createdAt: true, videoCall: { select: { initiatorUserId: true, receiverUserId: true, durationSeconds: true } } },
  });
  const partnerIds = rows.flatMap((r) => (r.videoCall ? [r.videoCall.initiatorUserId === userId ? r.videoCall.receiverUserId : r.videoCall.initiatorUserId] : []));
  const names = new Map((await prisma.profile.findMany({ where: { userId: { in: partnerIds } }, select: { userId: true, firstName: true } })).map((p) => [p.userId, p.firstName]));
  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    /** + приход, − расход */
    sign: r.type === "call_charge" ? -1 : 1,
    amount: r.amount,
    createdAt: r.createdAt,
    partner: r.videoCall ? (names.get(r.videoCall.initiatorUserId === userId ? r.videoCall.receiverUserId : r.videoCall.initiatorUserId) ?? null) : null,
    durationSeconds: r.videoCall?.durationSeconds ?? null,
  }));
}

/** Активный резерв (идёт звонок) — для пояснения на странице кошелька. */
export async function activeHold(userId: string) {
  return prisma.walletHold.findFirst({ where: { status: "active", wallet: { userId } }, select: { amount: true } });
}

// ---------------------------------------------------------------------------
// Пополнение
// ---------------------------------------------------------------------------

export type TopUpError = "amount" | "unavailable" | "tooMany";

/** Создать платёж и получить адрес страницы оплаты провайдера. */
export async function createTopUp(userId: string, amountSom: number, lang: string): Promise<{ ok: true; url: string } | { ok: false; error: TopUpError }> {
  if (!Number.isInteger(amountSom) || amountSom < MIN_TOP_UP_SOM || amountSom > MAX_TOP_UP_SOM) return { ok: false, error: "amount" };
  const provider = activeProvider();
  if (!provider) return { ok: false, error: "unavailable" };
  // Не больше 5 незавершённых платежей за 10 минут
  const recent = await prisma.payment.count({ where: { userId, status: "pending", createdAt: { gt: new Date(Date.now() - 10 * 60_000) } } });
  if (recent >= 5) return { ok: false, error: "tooMany" };
  const wallet = await ensureWallet(prisma, userId);
  const payment = await prisma.payment.create({
    data: { userId, walletId: wallet.id, provider: provider.name, amount: BigInt(amountSom * 100), idempotencyKey: `topup:${randomUUID()}` },
    select: { id: true },
  });
  return { ok: true, url: provider.checkoutUrl(payment.id, lang) };
}

/** Платёж для страницы оплаты / возврата — только свой. */
export async function getPayment(userId: string, paymentId: string) {
  return prisma.payment.findFirst({ where: { id: paymentId, userId }, select: { id: true, amount: true, status: true, provider: true, createdAt: true, paidAt: true, receipt: { select: { receiptNumber: true } } } });
}

export type PaymentEvent = {
  provider: string;
  /** ID события у провайдера — одно событие обрабатывается один раз */
  eventId: string;
  paymentId: string;
  status: "succeeded" | "failed" | "cancelled";
  /** Сумма из уведомления провайдера (тыйыны) — должна совпасть с платежом */
  amount: bigint;
  signatureValid: boolean;
  payload: Prisma.InputJsonValue;
};

/**
 * Результат оплаты от провайдера (вебхук). Идемпотентно: повтор того же события
 * или второе «успешно» по тому же платежу не зачислят деньги дважды.
 */
export async function applyPaymentEvent(e: PaymentEvent): Promise<"processed" | "duplicate" | "ignored" | "failed"> {
  const inserted = await prisma.$executeRaw`INSERT INTO webhook_events (id, provider, external_event_id, event_type, payload, signature_valid, status, received_at)
    VALUES (gen_random_uuid(), ${e.provider}, ${e.eventId}, ${`payment.${e.status}`}, ${JSON.stringify(e.payload)}::jsonb, ${e.signatureValid}, 'received', now())
    ON CONFLICT (provider, external_event_id) DO NOTHING`;
  if (inserted === 0) return "duplicate";
  const mark = (status: "processed" | "ignored" | "failed", errorMessage?: string) =>
    prisma.webhookEvent.update({ where: { provider_externalEventId: { provider: e.provider, externalEventId: e.eventId } }, data: { status, errorMessage: errorMessage ?? null, processedAt: new Date() } });

  if (!e.signatureValid) {
    await mark("failed", "invalid signature");
    return "failed";
  }
  const payment = await prisma.payment.findUnique({ where: { id: e.paymentId }, select: { id: true, userId: true, walletId: true, amount: true, status: true, provider: true } });
  if (!payment || payment.provider !== e.provider) {
    await mark("failed", "payment not found");
    return "failed";
  }
  if (payment.status !== "pending") {
    await mark("ignored", `payment already ${payment.status}`);
    return "ignored";
  }
  if (e.status !== "succeeded") {
    await prisma.payment.updateMany({ where: { id: payment.id, status: "pending" }, data: { status: e.status === "failed" ? "failed" : "cancelled", providerResponse: e.payload } });
    await mark("processed");
    return "processed";
  }
  if (e.amount !== payment.amount) {
    await mark("failed", "amount mismatch");
    return "failed";
  }

  const done = await prisma.$transaction(async (tx) => {
    const now = new Date();
    const moved = await tx.payment.updateMany({ where: { id: payment.id, status: "pending" }, data: { status: "succeeded", paidAt: now, providerResponse: e.payload } });
    if (moved.count !== 1) return false;
    const wallet = await tx.wallet.update({ where: { id: payment.walletId }, data: { balance: { increment: payment.amount }, version: { increment: 1 } }, select: { balance: true } });
    const trx = await tx.walletTransaction.create({
      data: { walletId: payment.walletId, type: "top_up", status: "completed", amount: payment.amount, balanceAfter: wallet.balance, description: "Пополнение баланса", paymentId: payment.id, idempotencyKey: `topup:${payment.id}` },
      select: { id: true },
    });
    await tx.walletLedgerEntry.createMany({
      data: [
        { transactionId: trx.id, walletId: null, accountCode: "payment_gateway", direction: "debit", amount: payment.amount },
        { transactionId: trx.id, walletId: payment.walletId, accountCode: "user_wallet", direction: "credit", amount: payment.amount },
      ],
    });
    const date = now.toISOString().slice(0, 10).replaceAll("-", "");
    await tx.paymentReceipt.create({ data: { paymentId: payment.id, receiptNumber: `NS-${date}-${randomBytes(4).toString("hex").toUpperCase()}`, fiscalData: { status: "pending_fiscalization" } } });
    await notify(tx, payment.userId, "wallet_top_up", { amount: Number(payment.amount), paymentId: payment.id });
    return true;
  });
  if (done) kickDispatch();
  await mark(done ? "processed" : "ignored");
  return done ? "processed" : "ignored";
}

// ---------------------------------------------------------------------------
// Оплата видеозвонка: резерв → списание или возврат
// ---------------------------------------------------------------------------

/** Резерв на время ожидания ответа. false — денег не хватает. */
export async function holdForCall(tx: Tx, userId: string, callId: string, amount: bigint, expiresAt: Date) {
  await ensureWallet(tx, userId);
  const rows = await tx.$queryRaw<{ id: string }[]>`UPDATE wallets SET held_balance = held_balance + ${amount}, version = version + 1, updated_at = now()
    WHERE user_id = ${userId}::uuid AND is_frozen = false AND balance - held_balance >= ${amount} RETURNING id`;
  if (!rows.length) return false;
  await tx.walletHold.create({ data: { walletId: rows[0].id, videoCallId: callId, amount, expiresAt } });
  return true;
}

/** Собеседник ответил — списываем резерв (в той же транзакции, что и лимиты). */
export async function captureCallHold(tx: Tx, callId: string) {
  const hold = await tx.walletHold.findFirst({ where: { videoCallId: callId, status: "active" }, select: { id: true, walletId: true, amount: true } });
  if (!hold) return;
  const wallet = await tx.wallet.update({ where: { id: hold.walletId }, data: { balance: { decrement: hold.amount }, heldBalance: { decrement: hold.amount }, version: { increment: 1 } }, select: { balance: true } });
  const trx = await tx.walletTransaction.create({
    data: { walletId: hold.walletId, type: "call_charge", status: "completed", amount: hold.amount, balanceAfter: wallet.balance, description: "Видеозвонок", videoCallId: callId, holdId: hold.id, idempotencyKey: `call:${callId}` },
    select: { id: true },
  });
  await tx.walletLedgerEntry.createMany({
    data: [
      { transactionId: trx.id, walletId: hold.walletId, accountCode: "user_wallet", direction: "debit", amount: hold.amount },
      { transactionId: trx.id, walletId: null, accountCode: "platform_revenue", direction: "credit", amount: hold.amount },
    ],
  });
  await tx.walletHold.update({ where: { id: hold.id }, data: { status: "captured", capturedAt: new Date(), captureTransactionId: trx.id } });
}

/** Нет ответа / отклонили / не соединилось — резерв возвращается полностью. */
export async function releaseCallHold(callId: string) {
  await prisma.$transaction(async (tx) => {
    const hold = await tx.walletHold.findFirst({ where: { videoCallId: callId, status: "active" }, select: { id: true, walletId: true, amount: true } });
    if (!hold) return;
    const moved = await tx.walletHold.updateMany({ where: { id: hold.id, status: "active" }, data: { status: "released", releasedAt: new Date() } });
    if (moved.count !== 1) return;
    await tx.wallet.update({ where: { id: hold.walletId }, data: { heldBalance: { decrement: hold.amount }, version: { increment: 1 } } });
  });
}

/** Автоматический возврат за звонок (обрыв по вине платформы в первые 30 секунд). */
export async function refundCall(callId: string, reason: string) {
  await prisma.$transaction(async (tx) => {
    const charge = await tx.walletTransaction.findFirst({ where: { videoCallId: callId, type: "call_charge", status: "completed" }, select: { id: true, walletId: true, amount: true } });
    if (!charge) return;
    // Тот же ключ, что у ручного возврата в админке: второй возврат того же списания невозможен
    const exists = await tx.walletTransaction.count({ where: { idempotencyKey: `refund:${charge.id}` } });
    if (exists) return;
    const wallet = await tx.wallet.update({ where: { id: charge.walletId }, data: { balance: { increment: charge.amount }, version: { increment: 1 } }, select: { balance: true } });
    const trx = await tx.walletTransaction.create({
      data: { walletId: charge.walletId, type: "refund", status: "completed", amount: charge.amount, balanceAfter: wallet.balance, description: reason, videoCallId: callId, idempotencyKey: `refund:${charge.id}` },
      select: { id: true },
    });
    await tx.walletLedgerEntry.createMany({
      data: [
        { transactionId: trx.id, walletId: null, accountCode: "platform_revenue", direction: "debit", amount: charge.amount },
        { transactionId: trx.id, walletId: charge.walletId, accountCode: "user_wallet", direction: "credit", amount: charge.amount },
      ],
    });
    await tx.refund.create({ data: { walletTransactionId: trx.id, amount: charge.amount, status: "succeeded", reason, processedAt: new Date() } });
    const owner = await tx.wallet.findUniqueOrThrow({ where: { id: charge.walletId }, select: { userId: true } });
    await notify(tx, owner.userId, "wallet_refund", { amount: Number(charge.amount), chargeId: charge.id });
  });
  kickDispatch();
}
