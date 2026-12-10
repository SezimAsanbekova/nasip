"use server";

import { refresh } from "next/cache";
import { cancelDeletion, requestDeletion } from "@/lib/account/deletion";
import { writeAudit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/auth/request";
import { getActiveUser, getUserIdentity } from "@/lib/auth/user";
import { hasLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

export type DeletionState = { error?: "word" | "invalid" };
const REASONS = ["found", "notFound", "break", "other"];

/** Запросить удаление аккаунта: подтверждение — словом «УДАЛИТЬ» / «ӨЧҮРҮҮ». */
export async function requestDeletionAction(lang: string, _prev: DeletionState, fd: FormData): Promise<DeletionState> {
  const user = await getActiveUser();
  if (!user) return { error: "invalid" };
  const dict = await getDictionary(hasLocale(lang) ? lang : "ru");
  if (String(fd.get("word") ?? "").trim() !== dict.deletion.word) return { error: "word" };
  const reasonKey = String(fd.get("reason") ?? "");
  const reason = REASONS.includes(reasonKey) ? reasonKey : null;
  const at = await requestDeletion(user.id, reason);
  if (!at) return { error: "invalid" };
  await writeAudit({ actorUserId: user.id, actorRole: "user", action: "account.deletion_requested", entityType: "user", entityId: user.id, newValues: { scheduledAt: at.toISOString(), reason }, meta: await getRequestMeta() });
  refresh();
  return {};
}

/** Отменить удаление в течение 30 дней. */
export async function cancelDeletionAction() {
  const user = await getUserIdentity();
  if (!user?.deletionPending) return;
  if (await cancelDeletion(user.id)) await writeAudit({ actorUserId: user.id, actorRole: "user", action: "account.deletion_cancelled", entityType: "user", entityId: user.id, meta: await getRequestMeta() });
  refresh();
}
