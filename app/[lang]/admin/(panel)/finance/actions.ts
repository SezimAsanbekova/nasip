"use server";

import type { FormState } from "@/components/admin/forms";
import { getChargeForRefund } from "@/lib/admin/finance";
import { writeAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth/admin";
import { getRequestMeta } from "@/lib/auth/request";
import { Prisma } from "@/lib/generated/prisma/client";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";
import { getSettingNumber, saveSetting } from "@/lib/settings";

const localeOf = (lang: string): Locale => (hasLocale(lang) ? lang : "ru");

/** Цена состоявшегося звонка (ТЗ 3.16). Вводится в сомах, хранится в тыйынах. */
export async function savePriceAction(lang: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin(localeOf(lang), "finance");
  const som = Number(String(fd.get("price") ?? "").replace(",", "."));
  const reason = String(fd.get("reason") ?? "").trim();
  if (!Number.isFinite(som) || som < 1 || som > 100_000) return { error: "price" };
  if (reason.length < 3) return { error: "reason" };
  const tyiyn = Math.round(som * 100);
  const old = await getSettingNumber("video_call_price");
  await saveSetting("video_call_price", tyiyn, admin.id, reason);
  await writeAudit({
    actorUserId: admin.id,
    actorRole: admin.role,
    action: "setting.update",
    entityType: "system_setting",
    newValues: { key: "video_call_price", old, new: tyiyn },
    reason,
    meta: await getRequestMeta(),
  });
  return { ok: true, message: "priceSaved" };
}

/**
 * Ручной возврат списания за звонок на внутренний баланс (ТЗ 3.16).
 * Двойная запись (выручка → кошелёк), атомарно; повторный возврат того же
 * списания невозможен (уникальный ключ идемпотентности refund:<id>).
 */
export async function refundChargeAction(lang: string, chargeId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin(localeOf(lang), "finance");
  const reason = String(fd.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 500) return { error: "reason" };

  const charge = await getChargeForRefund(chargeId);
  if (!charge || charge.type !== "call_charge" || charge.status !== "completed") return { error: "notRefundable" };

  let refundTxId: string;
  try {
    refundTxId = await prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.update({
        where: { id: charge.walletId },
        data: { balance: { increment: charge.amount }, version: { increment: 1 } },
        select: { balance: true },
      });
      const refundTx = await tx.walletTransaction.create({
        data: {
          walletId: charge.walletId,
          type: "refund",
          status: "completed",
          amount: charge.amount,
          balanceAfter: wallet.balance,
          description: `Возврат за звонок: ${reason}`.slice(0, 255),
          idempotencyKey: `refund:${charge.id}`,
        },
        select: { id: true },
      });
      await tx.walletLedgerEntry.createMany({
        data: [
          { transactionId: refundTx.id, walletId: null, accountCode: "platform_revenue", direction: "debit", amount: charge.amount },
          { transactionId: refundTx.id, walletId: charge.walletId, accountCode: "user_wallet", direction: "credit", amount: charge.amount },
        ],
      });
      await tx.refund.create({
        data: { walletTransactionId: refundTx.id, amount: charge.amount, status: "succeeded", reason, processedById: admin.id, processedAt: new Date() },
      });
      await tx.notification.create({
        data: {
          userId: charge.wallet.userId,
          notificationType: "wallet_refund",
          titleKey: "notifications.wallet.refund.title",
          bodyKey: "notifications.wallet.refund.body",
          data: { amount: Number(charge.amount), chargeId: charge.id },
        },
      });
      return refundTx.id;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "alreadyRefunded" };
    throw error;
  }

  await writeAudit({
    actorUserId: admin.id,
    actorRole: admin.role,
    action: "wallet.refund",
    entityType: "wallet_transaction",
    entityId: refundTxId,
    newValues: { chargeId: charge.id, amount: Number(charge.amount), userId: charge.wallet.userId },
    reason,
    meta: await getRequestMeta(),
  });
  return { ok: true, message: "refunded" };
}
