"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { writeAudit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/auth/request";
import { getActiveUser } from "@/lib/auth/user";
import { hasLocale } from "@/lib/i18n/config";
import { testPaymentsAllowed } from "@/lib/wallet/provider";
import { sendReceipt } from "@/lib/wallet/receipt";
import { applyPaymentEvent, getPayment } from "@/lib/wallet/wallet";

/**
 * Тестовая оплата (только в разработке): имитирует уведомление банка.
 * Идёт через тот же applyPaymentEvent, что и настоящий вебхук провайдера.
 */
export async function testPayAction(lang: string, paymentId: string, outcome: "succeeded" | "failed" | "cancelled") {
  const locale = hasLocale(lang) ? lang : "ru";
  const user = await getActiveUser();
  if (!user || !testPaymentsAllowed()) redirect(`/${locale}/cabinet/wallet`);
  const payment = await getPayment(user.id, paymentId);
  if (!payment || payment.provider !== "test") redirect(`/${locale}/cabinet/wallet`);
  const result = await applyPaymentEvent({
    provider: "test",
    eventId: `test-${randomUUID()}`,
    paymentId,
    status: outcome,
    amount: payment.amount,
    signatureValid: true,
    payload: { test: true, outcome },
  });
  if (result === "processed" && outcome === "succeeded") {
    await writeAudit({ actorUserId: user.id, actorRole: "user", action: "wallet.top_up", entityType: "payment", entityId: paymentId, newValues: { amount: Number(payment.amount) / 100, provider: "test" }, meta: await getRequestMeta() });
    await sendReceipt(paymentId, locale);
  }
  redirect(`/${locale}/cabinet/wallet?payment=${paymentId}`);
}
