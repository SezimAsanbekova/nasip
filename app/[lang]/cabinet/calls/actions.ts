"use server";

import { refresh } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/auth/request";
import { getActiveUser } from "@/lib/auth/user";
import { acceptCall, acceptRules, callToken, hangUp, reportDuringCall, setWaliOnly, startCall, type CallError } from "@/lib/calls/calls";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Позвонить из чата. */
export async function startCallAction(chatId: string): Promise<{ callId?: string; error?: CallError }> {
  const user = await getActiveUser();
  if (!user || !UUID_RE.test(chatId)) return { error: "notAllowed" };
  const r = await startCall(user.id, chatId);
  if (!r.ok) return { error: r.error };
  await writeAudit({ actorUserId: user.id, actorRole: "user", action: "call.started", entityType: "video_call", entityId: r.callId, meta: await getRequestMeta() });
  return { callId: r.callId };
}

/** Согласие с правилами звонка (один раз перед первым звонком). */
export async function acceptCallRulesAction() {
  const user = await getActiveUser();
  if (!user) return false;
  await acceptRules(user.id);
  return true;
}

export async function acceptCallAction(callId: string) {
  const user = await getActiveUser();
  if (!user || !UUID_RE.test(callId)) return false;
  return acceptCall(user.id, callId);
}

export async function hangUpAction(callId: string) {
  const user = await getActiveUser();
  if (!user || !UUID_RE.test(callId)) return;
  await hangUp(user.id, callId);
}

/** Токен входа в комнату видеосервера. */
export async function callTokenAction(callId: string) {
  const user = await getActiveUser();
  if (!user || !UUID_RE.test(callId)) return null;
  return callToken(user.id, callId);
}

export async function reportCallAction(callId: string) {
  const user = await getActiveUser();
  if (!user || !UUID_RE.test(callId)) return false;
  const ok = await reportDuringCall(user.id, callId);
  if (ok) await writeAudit({ actorUserId: user.id, actorRole: "user", action: "call.emergency_report", entityType: "video_call", entityId: callId, meta: await getRequestMeta() });
  return ok;
}

/** «Видеозвонки только в присутствии вали» (раздел «Вали»). */
export async function waliOnlyAction(on: boolean) {
  const user = await getActiveUser();
  if (!user) return;
  await setWaliOnly(user.id, on);
  refresh();
}
