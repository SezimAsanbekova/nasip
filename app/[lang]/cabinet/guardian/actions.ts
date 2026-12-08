"use server";

import { refresh } from "next/cache";
import { getActiveUser } from "@/lib/auth/user";
import { decideApproval } from "@/lib/wali/wali";

/** Решение вали по заявке «открыть чат». */
export async function decideAction(requestId: string, approve: boolean) {
  const user = await getActiveUser();
  if (!user) return { ok: false };
  const r = await decideApproval(user.id, requestId, approve);
  refresh();
  return r;
}
