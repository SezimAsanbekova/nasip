"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/admin/forms";
import { banUser } from "@/lib/admin/sanctions";
import { writeAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth/admin";
import { panelBase } from "@/lib/auth/permissions";
import { getRequestMeta } from "@/lib/auth/request";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";

const localeOf = (lang: string): Locale => (hasLocale(lang) ? lang : "ru");
const DECISIONS = ["dismiss", "warning", "temporary_ban", "permanent_ban"] as const;
type Decision = (typeof DECISIONS)[number];
const SEVERITY: Record<Exclude<Decision, "dismiss">, number> = { warning: 1, temporary_ban: 2, permanent_ban: 3 };

/** Взять жалобу в работу. Доступ к приложенной переписке — только после этого и с записью в журнал (ТЗ 2.1). */
export async function claimReportAction(lang: string, id: string) {
  const locale = localeOf(lang);
  const admin = await requireAdmin(locale, "reports");
  const { count } = await prisma.userReport.updateMany({
    where: { id, status: { in: ["open", "in_review"] }, OR: [{ assignedToId: null }, { assignedToId: admin.id }] },
    data: { status: "in_review", assignedToId: admin.id },
  });
  if (count === 1) {
    await prisma.moderationQueue.updateMany({
      where: { entityType: "report", entityId: id, status: { not: "completed" } },
      data: { status: "in_progress", assignedToId: admin.id, lockedAt: new Date() },
    });
    await writeAudit({
      actorUserId: admin.id,
      actorRole: admin.role,
      action: "report.claim",
      entityType: "report",
      entityId: id,
      reason: "Доступ к материалам жалобы",
      meta: await getRequestMeta(),
    });
  }
  redirect(`${panelBase(locale, admin.role)}/reports/${id}`);
}

/** Решение по жалобе: отклонить, предупредить или заблокировать — всегда с текстом решения. */
export async function resolveReportAction(lang: string, id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(lang);
  const admin = await requireAdmin(locale, "reports");
  const decision = String(fd.get("decision") ?? "") as Decision;
  const resolution = String(fd.get("resolution") ?? "").trim();
  const days = Number.parseInt(String(fd.get("days") ?? ""), 10);
  if (!DECISIONS.includes(decision)) return { error: "invalid" };
  if (resolution.length < 5 || resolution.length > 1000) return { error: "resolution" };
  if (decision === "temporary_ban" && !(days >= 1 && days <= 365)) return { error: "days" };

  const report = await prisma.userReport.findUnique({
    where: { id },
    select: { status: true, assignedToId: true, reason: true, reporterUserId: true, reportedUserId: true },
  });
  if (!report) return { error: "invalid" };
  if (report.status === "resolved" || report.status === "dismissed") return { error: "alreadyResolved" };
  if (report.assignedToId !== admin.id) return { error: "notAssigned" };
  if (report.reportedUserId === admin.id) return { error: "self" };

  if (decision !== "dismiss" && admin.role !== "admin") {
    const targetIsStaff = await prisma.userRole.count({
      where: { userId: report.reportedUserId, revokedAt: null, role: { code: { in: ["admin", "super_admin", "moderator"] } } },
    });
    if (targetIsStaff) return { error: "forbidden" };
  }

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    const closed = await tx.userReport.updateMany({
      where: { id, status: { in: ["open", "in_review"] }, assignedToId: admin.id },
      data: { status: decision === "dismiss" ? "dismissed" : "resolved", resolution, resolvedAt: now },
    });
    if (closed.count !== 1) throw new Error("report already resolved");

    if (decision !== "dismiss") {
      const sanctionId =
        decision === "warning"
          ? (await tx.userSanction.create({ data: { userId: report.reportedUserId, type: "warning", reason: resolution, reportId: id, issuedById: admin.id }, select: { id: true } })).id
          : await banUser(tx, { userId: report.reportedUserId, type: decision, days, reason: resolution, issuedById: admin.id, reportId: id });
      await tx.userViolation.create({
        data: { userId: report.reportedUserId, sanctionId, reportId: id, violationType: report.reason, severity: SEVERITY[decision], detectedBy: "report", entityType: "report", entityId: id },
      });
    }

    // Анкету скрыли автоматически по жалобам (ТЗ 3.13), а нарушения нет и открытых жалоб не осталось — вернуть в поиск
    if (decision === "dismiss" || decision === "warning") {
      const stillOpen = await tx.userReport.count({ where: { reportedUserId: report.reportedUserId, status: { in: ["open", "in_review"] } } });
      if (!stillOpen) {
        await tx.profile.updateMany({
          where: { userId: report.reportedUserId, isSearchable: false, moderationStatus: { in: ["approved", "pending", "changes_requested"] }, user: { status: "active" } },
          data: { isSearchable: true },
        });
      }
    }
    await tx.moderationQueue.updateMany({ where: { entityType: "report", entityId: id, status: { not: "completed" } }, data: { status: "completed", completedAt: now } });
    await tx.notification.create({
      data: {
        userId: report.reporterUserId,
        notificationType: "report_resolved",
        titleKey: "notifications.report.resolved.title",
        bodyKey: "notifications.report.resolved.body",
        // Автору жалобы не раскрываем, какая санкция применена
        data: { reportId: id },
      },
    });
  });

  await writeAudit({
    actorUserId: admin.id,
    actorRole: admin.role,
    action: `report.${decision}`,
    entityType: "report",
    entityId: id,
    newValues: { reportedUserId: report.reportedUserId, decision, days: decision === "temporary_ban" ? days : null },
    reason: resolution,
    meta: await getRequestMeta(),
  });
  // Страница жалобы перерисуется: статус «Решена», форма решения скрывается
  refresh();
  return { ok: true, message: "resolved" };
}
