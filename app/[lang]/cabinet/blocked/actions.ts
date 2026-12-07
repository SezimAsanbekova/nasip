"use server";

import { refresh } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/auth/request";
import { getUserIdentity } from "@/lib/auth/user";
import { prisma } from "@/lib/prisma";

export type AppealState = { error?: "length" | "already" | "not_blocked" | "invalid"; ok?: boolean };

const MIN = 20;
const MAX = 1000;

/** Апелляция на блокировку (ТЗ 3.11): одна на каждую блокировку. */
export async function submitAppealAction(_prev: AppealState, fd: FormData): Promise<AppealState> {
  const user = await getUserIdentity();
  if (!user) return { error: "invalid" };
  if (!user.blocked) return { error: "not_blocked" };
  const text = String(fd.get("text") ?? "").trim();
  if (text.length < MIN || text.length > MAX) return { error: "length" };

  const ban = await prisma.userSanction.findFirst({
    where: { userId: user.id, revokedAt: null, type: { in: ["temporary_ban", "permanent_ban"] }, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] },
    orderBy: { startsAt: "desc" },
    select: { id: true },
  });
  if (!ban) return { error: "not_blocked" };

  // Блокировка строки — две одновременные отправки не создадут две апелляции
  const created = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM user_sanctions WHERE id = ${ban.id}::uuid FOR UPDATE`;
    if (await tx.moderationAppeal.count({ where: { userId: user.id, sanctionId: ban.id } })) return null;
    return tx.moderationAppeal.create({ data: { userId: user.id, sanctionId: ban.id, text }, select: { id: true } });
  });
  if (!created) return { error: "already" };

  await writeAudit({ actorUserId: user.id, actorRole: "user", action: "appeal.submitted", entityType: "appeal", entityId: created.id, meta: await getRequestMeta() });
  refresh();
  return { ok: true };
}
