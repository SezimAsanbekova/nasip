"use server";

import { refresh } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/auth/request";
import { getActiveUser } from "@/lib/auth/user";
import { reportProfile, sendInterest, setFavorite, setHidden, type InterestResult, type ReportError } from "@/lib/dating/actions";

/** Действия с кандидатом. Заблокированный пользователь ничего не может (getActiveUser). */

export async function interestAction(profileId: string, message: string): Promise<InterestResult> {
  const user = await getActiveUser();
  if (!user) return { ok: false, error: "not_found" };
  const result = await sendInterest(user.id, profileId, message);
  if (result.ok) refresh();
  return result;
}

export async function favoriteAction(profileId: string, on: boolean) {
  const user = await getActiveUser();
  if (!user) return { ok: false };
  const result = await setFavorite(user.id, profileId, on);
  refresh();
  return result;
}

export async function hideAction(profileId: string, on: boolean) {
  const user = await getActiveUser();
  if (!user) return { ok: false };
  const result = await setHidden(user.id, profileId, on);
  refresh();
  return result;
}

export async function reportAction(profileId: string, reason: string, description: string): Promise<{ ok: true } | { ok: false; error: ReportError }> {
  const user = await getActiveUser();
  if (!user) return { ok: false, error: "not_found" };
  const result = await reportProfile(user.id, profileId, reason, description);
  if (result.ok) {
    await writeAudit({ actorUserId: user.id, actorRole: "user", action: "report.created", entityType: "profile", entityId: profileId, newValues: { reason }, meta: await getRequestMeta() });
  }
  return result;
}
