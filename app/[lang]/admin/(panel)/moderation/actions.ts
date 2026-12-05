"use server";

import { redirect } from "next/navigation";
import { canViewSensitive, findNextItem, LOCK_MINUTES } from "@/lib/admin/moderation";
import { writeAudit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/auth/request";
import { requireAdmin, type AdminIdentity } from "@/lib/auth/admin";
import type { ModerationDecisionResult, Prisma } from "@/lib/generated/prisma/client";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";
import { parseSnapshot, snapshotToProfileUpdate } from "@/lib/profile/snapshot";

export type DecisionError = "not_assigned" | "already_done" | "reason_required" | "comment_required" | "forbidden" | "invalid";
export type DecisionState = { error?: DecisionError };

const COMMENT_MIN = 5;
const COMMENT_MAX = 1000;

const localeOf = (lang: string): Locale => (hasLocale(lang) ? lang : "ru");

/** Пол человека, чьё фото/документ на проверке (для правила «только сотрудницы»). */
async function sensitiveGender(entityType: string, entityId: string): Promise<number | null> {
  if (entityType === "photo") {
    const photo = await prisma.profilePhoto.findUnique({ where: { id: entityId }, select: { profile: { select: { genderId: true } } } });
    return photo?.profile.genderId ?? null;
  }
  if (entityType === "verification") {
    const v = await prisma.userVerification.findUnique({ where: { id: entityId }, select: { user: { select: { profile: { select: { genderId: true } } } } } });
    return v?.user.profile?.genderId ?? null;
  }
  return null;
}

async function assertCanAccess(admin: AdminIdentity, entityType: string, entityId: string) {
  const gender = await sensitiveGender(entityType, entityId);
  return canViewSensitive(admin, gender);
}

/** Закрепить элемент за собой (если свободен или чужая блокировка истекла). */
export async function claimAction(lang: string, id: string) {
  const locale = localeOf(lang);
  const admin = await requireAdmin(locale);
  const item = await prisma.moderationQueue.findUnique({ where: { id }, select: { entityType: true, entityId: true } });
  if (item && (await assertCanAccess(admin, item.entityType, item.entityId))) {
    await prisma.moderationQueue.updateMany({
      where: {
        id,
        status: { not: "completed" },
        OR: [{ assignedToId: null }, { assignedToId: admin.id }, { lockedAt: { lt: new Date(Date.now() - LOCK_MINUTES * 60_000) } }],
      },
      data: { assignedToId: admin.id, lockedAt: new Date(), status: "in_progress" },
    });
  }
  redirect(`/${locale}/admin/moderation/${id}`);
}

/** Вернуть элемент в очередь без решения. */
export async function releaseAction(lang: string, id: string, tab: string) {
  const locale = localeOf(lang);
  const admin = await requireAdmin(locale);
  await prisma.moderationQueue.updateMany({
    where: { id, assignedToId: admin.id, status: "in_progress" },
    data: { assignedToId: null, lockedAt: null, status: "pending" },
  });
  redirect(`/${locale}/admin/moderation?tab=${encodeURIComponent(tab)}`);
}

class DecisionConflict extends Error {}

/**
 * Решение по анкете или фото. Отказ — всегда с причиной из справочника и комментарием (ТЗ 3.15).
 * Всё в одной транзакции; повторное решение невозможно (элемент завершается атомарно).
 */
export async function decideAction(lang: string, id: string, _prev: DecisionState, formData: FormData): Promise<DecisionState> {
  const locale = localeOf(lang);
  const admin = await requireAdmin(locale);

  const result = formData.get("result");
  if (result !== "approved" && result !== "rejected" && result !== "changes_requested") return { error: "invalid" };

  const item = await prisma.moderationQueue.findUnique({
    where: { id },
    select: { id: true, entityType: true, entityId: true, status: true, assignedToId: true },
  });
  if (!item) return { error: "invalid" };
  if (item.status === "completed") return { error: "already_done" };
  if (item.assignedToId !== admin.id) return { error: "not_assigned" };
  if (item.entityType !== "profile" && item.entityType !== "photo") return { error: "invalid" };
  if (result === "changes_requested" && item.entityType !== "profile") return { error: "invalid" };
  if (!(await assertCanAccess(admin, item.entityType, item.entityId))) return { error: "forbidden" };

  let reason: { id: string; code: string } | null = null;
  let comment: string | null = null;
  if (result !== "approved") {
    const reasonId = String(formData.get("reasonId") ?? "");
    reason = reasonId
      ? await prisma.rejectionReason.findFirst({
          where: { id: reasonId, isActive: true, entityTypes: { has: item.entityType } },
          select: { id: true, code: true },
        })
      : null;
    if (!reason) return { error: "reason_required" };
    comment = String(formData.get("comment") ?? "").trim();
    if (comment.length < COMMENT_MIN || comment.length > COMMENT_MAX) return { error: "comment_required" };
  }

  const now = new Date();
  let subjectUserId: string;
  try {
    subjectUserId = await prisma.$transaction(async (tx) => {
      // Завершаем элемент только если он ещё открыт и закреплён за этим сотрудником
      const closed = await tx.moderationQueue.updateMany({
        where: { id, status: { not: "completed" }, assignedToId: admin.id },
        data: { status: "completed", completedAt: now },
      });
      if (closed.count !== 1) throw new DecisionConflict();

      await tx.moderationDecision.create({
        data: {
          queueItemId: id,
          entityType: item.entityType,
          entityId: item.entityId,
          result: result as ModerationDecisionResult,
          reason: comment,
          rejectionReasonId: reason?.id ?? null,
          moderatorId: admin.id,
        },
      });

      if (item.entityType === "profile") {
        const version = await tx.profileVersion.findUniqueOrThrow({
          where: { id: item.entityId },
          select: { versionNumber: true, snapshot: true, profile: { select: { id: true, userId: true, approvedAt: true } } },
        });
        await tx.profileVersion.update({
          where: { id: item.entityId },
          data: { moderationStatus: result, reviewedById: admin.id, reviewedAt: now, rejectionReason: comment },
        });

        if (result === "approved") {
          await tx.profile.update({
            where: { id: version.profile.id },
            data: {
              ...(snapshotToProfileUpdate(parseSnapshot(version.snapshot)) as Prisma.ProfileUncheckedUpdateInput),
              moderationStatus: "approved",
              approvedAt: now,
              currentVersion: version.versionNumber,
              isSearchable: true,
            },
          });
        } else if (!version.profile.approvedAt) {
          // Анкета ещё ни разу не одобрялась — статус отражает отказ.
          // Если одобренная версия есть, она остаётся видимой (ТЗ 3.4).
          await tx.profile.update({ where: { id: version.profile.id }, data: { moderationStatus: result } });
        }

        await tx.notification.create({
          data: {
            userId: version.profile.userId,
            notificationType: result === "approved" ? "profile_approved" : "profile_rejected",
            titleKey: `notifications.profile.${result}.title`,
            bodyKey: `notifications.profile.${result}.body`,
            data: { versionNumber: version.versionNumber, reasonCode: reason?.code ?? null, comment },
          },
        });
        return version.profile.userId;
      }

      const photo = await tx.profilePhoto.update({
        where: { id: item.entityId },
        data: { status: result === "approved" ? "approved" : "rejected" },
        select: { profileId: true, profile: { select: { userId: true } } },
      });
      await tx.photoModerationResult.create({
        data: { photoId: item.entityId, source: "human", verdict: result === "approved" ? "approved" : "blocked", moderatorId: admin.id },
      });
      const approvedPhotos = await tx.profilePhoto.count({ where: { profileId: photo.profileId, status: "approved", deletedAt: null } });
      await tx.profile.update({ where: { id: photo.profileId }, data: { hasPhoto: approvedPhotos > 0 } });
      await tx.notification.create({
        data: {
          userId: photo.profile.userId,
          notificationType: result === "approved" ? "photo_approved" : "photo_rejected",
          titleKey: `notifications.photo.${result}.title`,
          bodyKey: `notifications.photo.${result}.body`,
          data: { photoId: item.entityId, reasonCode: reason?.code ?? null, comment },
        },
      });
      return photo.profile.userId;
    });
  } catch (error) {
    if (error instanceof DecisionConflict) return { error: "already_done" };
    throw error;
  }

  await writeAudit({
    actorUserId: admin.id,
    actorRole: "admin",
    action: `moderation.${item.entityType}.${result}`,
    entityType: item.entityType,
    entityId: item.entityId,
    newValues: { queueItemId: id, subjectUserId, reasonCode: reason?.code ?? null },
    reason: comment ?? undefined,
    meta: await getRequestMeta(),
  });

  // Сразу к следующему элементу той же вкладки — без возврата к списку
  const next = await findNextItem(item.entityType, admin, id);
  if (next) {
    await prisma.moderationQueue.updateMany({
      where: { id: next, status: { not: "completed" }, OR: [{ assignedToId: null }, { assignedToId: admin.id }] },
      data: { assignedToId: admin.id, lockedAt: new Date(), status: "in_progress" },
    });
    redirect(`/${locale}/admin/moderation/${next}?done=1`);
  }
  redirect(`/${locale}/admin/moderation?tab=${item.entityType}&done=1`);
}
