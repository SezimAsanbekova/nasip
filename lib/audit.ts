import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { RequestMeta } from "@/lib/auth/request";

type AuditEntry = {
  actorUserId: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  newValues?: Prisma.InputJsonValue;
  reason?: string;
  meta?: RequestMeta;
};

/** Запись в неизменяемый журнал действий (ТЗ 3.15). Ошибка журнала не ломает основное действие. */
export async function writeAudit(entry: AuditEntry) {
  try {
    await prisma.auditLog.create({
      data: {
        actorUserId: entry.actorUserId,
        actorRole: entry.actorRole,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        newValues: entry.newValues,
        reason: entry.reason,
        ipAddress: entry.meta?.ipAddress ?? null,
        userAgent: entry.meta?.userAgent ?? null,
      },
    });
  } catch (error) {
    console.error("[audit] failed to write entry", entry.action, error);
  }
}
