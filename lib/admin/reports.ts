import "server-only";

import type { Prisma, Priority, ReportReason, ReportStatus } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export const REPORT_STATUSES = ["open", "in_review", "resolved", "dismissed"] as const satisfies readonly ReportStatus[];
export const REPORT_REASONS = ["fake_profile", "harassment", "inappropriate_content", "scam", "married_person", "underage", "offensive_language", "other"] as const satisfies readonly ReportReason[];
export const REPORTS_PAGE_SIZE = 25;

export type ReportFilters = { status: ReportStatus | "active"; reason: ReportReason | null; page: number };

const personSelect = {
  id: true,
  email: true,
  phone: true,
  status: true,
  profile: { select: { firstName: true, genderId: true } },
} as const;

export async function listReports(f: ReportFilters) {
  const where: Prisma.UserReportWhereInput = {
    status: f.status === "active" ? { in: ["open", "in_review"] } : f.status,
    ...(f.reason ? { reason: f.reason } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.userReport.findMany({
      where,
      // Срочные и экстренные (жалоба из звонка) — первыми
      orderBy: [{ isEmergency: "desc" }, { priority: "desc" }, { createdAt: "asc" }],
      skip: (f.page - 1) * REPORTS_PAGE_SIZE,
      take: REPORTS_PAGE_SIZE,
      select: {
        id: true,
        reason: true,
        status: true,
        priority: true,
        isEmergency: true,
        contextType: true,
        createdAt: true,
        reporter: { select: personSelect },
        reported: { select: personSelect },
        assignedTo: { select: { email: true, staffProfile: { select: { displayName: true } } } },
      },
    }),
    prisma.userReport.count({ where }),
  ]);
  return { rows, total };
}

export async function getReport(id: string) {
  const report = await prisma.userReport.findUnique({
    where: { id },
    select: {
      id: true,
      reason: true,
      description: true,
      status: true,
      priority: true,
      isEmergency: true,
      contextType: true,
      contextId: true,
      resolution: true,
      resolvedAt: true,
      createdAt: true,
      assignedToId: true,
      reporter: { select: personSelect },
      reported: { select: { ...personSelect, createdAt: true } },
      assignedTo: { select: { email: true, staffProfile: { select: { displayName: true } } } },
      videoCall: { select: { connectedAt: true, durationSeconds: true, endReason: true } },
      evidence: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          evidenceType: true,
          snapshot: true,
          createdAt: true,
          message: { select: { body: true, createdAt: true, senderUserId: true } },
        },
      },
      sanctions: { select: { id: true, type: true, endsAt: true, revokedAt: true } },
    },
  });
  if (!report) return null;

  // ТЗ 3.13: 3 жалобы от разных пользователей за 7 дней — сигнал для модератора
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const recent = await prisma.userReport.findMany({
    where: { reportedUserId: report.reported.id, createdAt: { gte: weekAgo } },
    distinct: ["reporterUserId"],
    select: { id: true },
  });
  const [totalAgainst, previousSanctions] = await Promise.all([
    prisma.userReport.count({ where: { reportedUserId: report.reported.id } }),
    prisma.userSanction.count({ where: { userId: report.reported.id } }),
  ]);
  return { ...report, recentReporters: recent.length, totalAgainst, previousSanctions };
}

export type ReportDetail = NonNullable<Awaited<ReturnType<typeof getReport>>>;
export type ReportPriority = Priority;
