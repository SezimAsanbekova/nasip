import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Что делают сотрудники — для администратора (ТЗ 3.15: журнал действий
 * модератора и админа). Считается по audit_logs.
 */

export type StaffActivityRow = {
  userId: string;
  name: string | null;
  email: string | null;
  role: "admin" | "moderator";
  genderId: number | null;
  approved: number;
  rejected: number;
  reports: number;
  blocks: number;
  appeals: number;
  total: number;
  lastActionAt: Date | null;
  lastLoginAt: Date | null;
};

export async function getStaffActivity(since: Date): Promise<StaffActivityRow[]> {
  return prisma.$queryRaw<StaffActivityRow[]>(Prisma.sql`
    WITH staff AS (
      SELECT u.id, u.email, u.last_login_at,
             CASE WHEN bool_or(r.code::text IN ('admin','super_admin')) THEN 'admin' ELSE 'moderator' END AS role
      FROM users u
      JOIN user_roles ur ON ur.user_id = u.id AND ur.revoked_at IS NULL
      JOIN roles r ON r.id = ur.role_id AND r.code::text IN ('admin','super_admin','moderator')
      GROUP BY u.id
    ), acts AS (
      SELECT a.actor_user_id AS id, a.action, a.created_at
      FROM audit_logs a
      WHERE a.created_at >= ${since} AND a.actor_user_id IN (SELECT id FROM staff)
    )
    SELECT s.id AS "userId", sp.display_name AS name, s.email, s.role, sp.gender_id AS "genderId",
           count(*) FILTER (WHERE a.action LIKE 'moderation.%.approved')::int AS approved,
           count(*) FILTER (WHERE a.action LIKE 'moderation.%' AND a.action NOT LIKE 'moderation.%.approved')::int AS rejected,
           count(*) FILTER (WHERE a.action LIKE 'report.%' AND a.action <> 'report.claim')::int AS reports,
           count(*) FILTER (WHERE a.action IN ('user.block', 'user.unblock'))::int AS blocks,
           count(*) FILTER (WHERE a.action LIKE 'appeal.%')::int AS appeals,
           count(a.action) FILTER (WHERE a.action NOT LIKE 'auth.%')::int AS total,
           max(a.created_at) FILTER (WHERE a.action NOT LIKE 'auth.%') AS "lastActionAt",
           s.last_login_at AS "lastLoginAt"
    FROM staff s
    LEFT JOIN staff_profiles sp ON sp.user_id = s.id
    LEFT JOIN acts a ON a.id = s.id
    GROUP BY s.id, sp.display_name, s.email, s.role, sp.gender_id, s.last_login_at
    ORDER BY s.role DESC, total DESC, sp.display_name`);
}

/** Последние действия одного сотрудника (для его карточки). */
export async function getRecentActions(userId: string, take = 20) {
  return prisma.auditLog.findMany({
    where: { actorUserId: userId, NOT: { action: { startsWith: "auth." } } },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, action: true, entityType: true, entityId: true, reason: true, createdAt: true },
  });
}
