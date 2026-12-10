"use server";

import { refresh } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/auth/request";
import { getActiveUser } from "@/lib/auth/user";
import { blockUser, unblockUser } from "@/lib/dating/blocks";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Заблокировать человека (ТЗ 3.13) */
export async function blockAction(otherUserId: string) {
  const user = await getActiveUser();
  if (!user || !UUID_RE.test(otherUserId)) return false;
  const ok = await blockUser(user.id, otherUserId);
  if (ok) await writeAudit({ actorUserId: user.id, actorRole: "user", action: "user.blocked_user", entityType: "user", entityId: otherUserId, meta: await getRequestMeta() });
  refresh();
  return ok;
}

export async function unblockAction(otherUserId: string) {
  const user = await getActiveUser();
  if (!user || !UUID_RE.test(otherUserId)) return false;
  await unblockUser(user.id, otherUserId);
  await writeAudit({ actorUserId: user.id, actorRole: "user", action: "user.unblocked_user", entityType: "user", entityId: otherUserId, meta: await getRequestMeta() });
  refresh();
  return true;
}
