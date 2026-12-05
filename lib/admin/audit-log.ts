import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";

/** Журнал действий сотрудников (ТЗ 3.15) — только чтение, записи неизменяемы (триггер БД). */

export const AUDIT_GROUPS = ["auth", "moderation", "report", "appeal", "user", "role", "staff", "wallet", "setting", "content"] as const;
export type AuditGroup = (typeof AUDIT_GROUPS)[number];
export const AUDIT_PAGE_SIZE = 40;

/** Группа → префиксы action. */
const GROUP_PREFIXES: Record<AuditGroup, string[]> = {
  auth: ["auth."],
  moderation: ["moderation."],
  report: ["report."],
  appeal: ["appeal."],
  user: ["user."],
  role: ["role."],
  staff: ["staff."],
  wallet: ["wallet."],
  setting: ["setting.", "feature_flag.", "forbidden_word.", "nationality.", "region.", "rejection_reason.", "landing_counters."],
  content: ["faq", "page.", "story."],
};

export type AuditFilters = { actor: string | null; group: AuditGroup | null; from: string | null; to: string | null; page: number };

const bound = (d: string | null, end = false) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T${end ? "23:59:59.999" : "00:00:00"}+06:00`) : null);

export async function listAuditLog(f: AuditFilters) {
  const from = bound(f.from);
  const to = bound(f.to, true);
  const where: Prisma.AuditLogWhereInput = {
    ...(f.actor ? { actorUserId: f.actor } : {}),
    ...(f.group ? { OR: GROUP_PREFIXES[f.group].map((p) => ({ action: { startsWith: p } })) } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
      select: {
        id: true,
        action: true,
        actorRole: true,
        entityType: true,
        entityId: true,
        oldValues: true,
        newValues: true,
        reason: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
        actor: { select: { id: true, email: true, staffProfile: { select: { displayName: true } } } },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);
  return { rows, total };
}

/** Сотрудники, у которых есть записи в журнале — для фильтра. */
export async function listAuditActors() {
  const actors = await prisma.user.findMany({
    where: { auditLogs: { some: {} } },
    orderBy: { email: "asc" },
    select: { id: true, email: true, staffProfile: { select: { displayName: true } } },
  });
  return actors.map((a) => ({ id: a.id, name: a.staffProfile?.displayName ?? a.email ?? a.id }));
}
