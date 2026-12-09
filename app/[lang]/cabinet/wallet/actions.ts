"use server";

import { redirect } from "next/navigation";
import { writeAudit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/auth/request";
import { getActiveUser } from "@/lib/auth/user";
import { hasLocale } from "@/lib/i18n/config";
import { createTopUp, type TopUpError } from "@/lib/wallet/wallet";

export type TopUpState = { error?: TopUpError };

/** Пополнить баланс: создаём платёж и уходим на страницу оплаты провайдера. */
export async function topUpAction(lang: string, _prev: TopUpState, fd: FormData): Promise<TopUpState> {
  const user = await getActiveUser();
  if (!user) return { error: "unavailable" };
  const locale = hasLocale(lang) ? lang : "ru";
  const raw = String(fd.get("custom") ?? "").trim() || String(fd.get("amount") ?? "");
  const amount = Number(raw.replace(/\s/g, ""));
  const r = await createTopUp(user.id, amount, locale);
  if (!r.ok) return { error: r.error };
  await writeAudit({ actorUserId: user.id, actorRole: "user", action: "wallet.top_up_started", entityType: "user", entityId: user.id, newValues: { amount }, meta: await getRequestMeta() });
  redirect(r.url);
}
