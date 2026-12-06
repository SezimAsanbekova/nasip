"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { canViewSensitive, findNextItem, isOwnSanction, LOCK_MINUTES } from "@/lib/admin/moderation";
import { banUser, unbanUser } from "@/lib/admin/sanctions";
import { writeAudit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/auth/request";
import { requireAdmin, type AdminIdentity } from "@/lib/auth/admin";
import { panelBase } from "@/lib/auth/permissions";
import type { ModerationDecisionResult } from "@/lib/generated/prisma/client";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { prisma } from "@/lib/prisma";
import { applySnapshot } from "@/lib/profile/publish";

export type DecisionError = "not_assigned" | "already_done" | "reason_required" | "comment_required" | "forbidden" | "own_sanction" | "invalid";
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

/** Закрепить элемент за сотрудником (если свободен или чужая блокировка истекла). true — закреплён. */
async function claimFor(admin: AdminIdentity, id: string) {
  const item = await prisma.moderationQueue.findUnique({ where: { id }, select: { entityType: true, entityId: true } });
  if (!item || !(await assertCanAccess(admin, item.entityType, item.entityId))) return false;
  const claimed = await prisma.moderationQueue.updateMany({
    where: {
      id,
      status: { not: "completed" },
      OR: [{ assignedToId: null }, { assignedToId: admin.id }, { lockedAt: { lt: new Date(Date.now() - LOCK_MINUTES * 60_000) } }],
    },
    data: { assignedToId: admin.id, lockedAt: new Date(), status: "in_progress" },
  });
  return claimed.count === 1;
}

/**
 * Автозакрепление: сотрудник открыл элемент — он закрепляется за ним без кнопки
 * «Взять в работу». Вызывается из браузера при открытии страницы (не при предзагрузке ссылок).
 */
export async function autoClaimAction(lang: string, id: string): Promise<{ ok: boolean }> {
  const admin = await requireAdmin(localeOf(lang), "moderation");
  const ok = await claimFor(admin, id);
  if (ok) refresh();
  return { ok };
}

/** Вернуть элемент в очередь без решения. */
export async function releaseAction(lang: string, id: string, tab: string) {
  const locale = localeOf(lang);
  const admin = await requireAdmin(locale, "moderation");
  await prisma.moderationQueue.updateMany({
    where: { id, assignedToId: admin.id, status: "in_progress" },
    data: { assignedToId: null, lockedAt: null, status: "pending" },
  });
  redirect(`${panelBase(locale, admin.role)}/moderation?tab=${encodeURIComponent(tab)}`);
}

class DecisionConflict extends Error {}

/**
 * Решение по анкете или фото. Отказ — всегда с причиной из справочника и комментарием (ТЗ 3.15).
 * Всё в одной транзакции; повторное решение невозможно (элемент завершается атомарно).
 */
export async function decideAction(lang: string, id: string, _prev: DecisionState, formData: FormData): Promise<DecisionState> {
  const locale = localeOf(lang);
  const admin = await requireAdmin(locale, "moderation");

  const result = formData.get("result");
  if (result !== "approved" && result !== "rejected" && result !== "changes_requested") return { error: "invalid" };

  const item = await prisma.moderationQueue.findUnique({
    where: { id },
    select: { id: true, entityType: true, entityId: true, status: true, assignedToId: true },
  });
  if (!item) return { error: "invalid" };
  if (item.status === "completed") return { error: "already_done" };
  if (item.assignedToId !== admin.id) return { error: "not_assigned" };
  if (!["profile", "photo", "verification", "message"].includes(item.entityType)) return { error: "invalid" };
  if (result === "changes_requested" && item.entityType !== "profile") return { error: "invalid" };
  // Блокировать сотрудника за сообщение может только администратор
  if (item.entityType === "message" && result !== "approved" && formData.get("banAuthor") === "1" && admin.role !== "admin") {
    const sender = await prisma.message.findUnique({ where: { id: item.entityId }, select: { senderUserId: true } });
    if (sender?.senderUserId && (await prisma.userRole.count({ where: { userId: sender.senderUserId, revokedAt: null, role: { code: { in: ["admin", "super_admin", "moderator"] } } } }))) {
      return { error: "forbidden" };
    }
  }
  if (!(await assertCanAccess(admin, item.entityType, item.entityId))) return { error: "forbidden" };

  let reason: { id: string; code: string } | null = null;
  let comment: string | null = null;
  if (result !== "approved" && item.entityType === "message") {
    comment = String(formData.get("comment") ?? "").trim();
    if (comment.length < COMMENT_MIN || comment.length > COMMENT_MAX) return { error: "comment_required" };
  } else if (result !== "approved") {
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

        // Постмодерация: анкета уже видна кандидатам с момента отправки (если прошла автопроверку)
        if (result === "approved") {
          await applySnapshot(tx, version.profile.id, version.snapshot, {
            moderationStatus: "approved",
            approvedAt: now,
            currentVersion: version.versionNumber,
            isSearchable: true,
          });
        } else if (result === "changes_requested") {
          // Замечание: анкета остаётся видимой, человек исправляет и отправляет снова
          await tx.profile.update({ where: { id: version.profile.id }, data: { moderationStatus: "changes_requested" } });
        } else {
          // Отказ: возвращаем последнюю одобренную версию, а если её нет — скрываем анкету
          const previous = await tx.profileVersion.findFirst({
            where: { profileId: version.profile.id, moderationStatus: "approved", versionNumber: { lt: version.versionNumber } },
            orderBy: { versionNumber: "desc" },
            select: { versionNumber: true, snapshot: true },
          });
          if (previous) {
            await applySnapshot(tx, version.profile.id, previous.snapshot, { moderationStatus: "approved", currentVersion: previous.versionNumber });
          } else {
            await tx.profile.update({ where: { id: version.profile.id }, data: { moderationStatus: "rejected", isSearchable: false } });
          }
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

      if (item.entityType === "verification") {
        const v = await tx.userVerification.update({
          where: { id: item.entityId },
          data: {
            status: result === "approved" ? "approved" : "rejected",
            reviewedById: admin.id,
            reviewedAt: now,
            rejectionReason: comment,
            // ТЗ 3.6: документ удаляется через 30 дней после проверки, остаётся только факт
            expiresAt: new Date(now.getTime() + 30 * 86_400_000),
          },
          select: { userId: true, type: true },
        });
        if (result === "approved" && (v.type === "selfie" || v.type === "document")) {
          await tx.profile.updateMany({ where: { userId: v.userId }, data: { isVerified: true } });
        }
        await tx.notification.create({
          data: {
            userId: v.userId,
            notificationType: result === "approved" ? "verification_approved" : "verification_rejected",
            titleKey: `notifications.verification.${result}.title`,
            bodyKey: `notifications.verification.${result}.body`,
            data: { type: v.type, reasonCode: reason?.code ?? null, comment },
          },
        });
        return v.userId;
      }

      if (item.entityType === "message") {
        const message = await tx.message.update({
          where: { id: item.entityId },
          data: { moderationStatus: result === "approved" ? "approved" : "blocked" },
          select: { senderUserId: true },
        });
        // Решение человека по спорному случаю — разметка для статистики AI (ложные срабатывания)
        await tx.messageModerationResult.updateMany({
          where: { messageId: item.entityId, reviewedById: null },
          data: { isFalsePositive: result === "approved", reviewedById: admin.id },
        });
        if (result !== "approved" && message.senderUserId) {
          const sanctionId =
            formData.get("banAuthor") === "1"
              ? await banUser(tx, { userId: message.senderUserId, type: "temporary_ban", days: 3, reason: comment ?? "", issuedById: admin.id })
              : null;
          await tx.userViolation.create({
            data: { userId: message.senderUserId, sanctionId, violationType: "chat_message", severity: sanctionId ? 2 : 1, detectedBy: "ai+moderator", entityType: "message", entityId: item.entityId },
          });
        }
        return message.senderUserId ?? admin.id;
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
    actorRole: admin.role,
    action: `moderation.${item.entityType}.${result}`,
    entityType: item.entityType,
    entityId: item.entityId,
    newValues: { queueItemId: id, subjectUserId, reasonCode: reason?.code ?? null },
    reason: comment ?? undefined,
    meta: await getRequestMeta(),
  });

  // Сразу к следующему элементу той же вкладки — без возврата к списку
  const next = await findNextItem(item.entityType as "profile" | "photo" | "verification" | "message", admin, id);
  if (next) {
    await prisma.moderationQueue.updateMany({
      where: { id: next, status: { not: "completed" }, OR: [{ assignedToId: null }, { assignedToId: admin.id }] },
      data: { assignedToId: admin.id, lockedAt: new Date(), status: "in_progress" },
    });
    redirect(`${panelBase(locale, admin.role)}/moderation/${next}?done=1`);
  }
  redirect(`${panelBase(locale, admin.role)}/moderation?tab=${item.entityType}&done=1`);
}

/**
 * Апелляция на блокировку или нарушение (ТЗ 3.11): одна на санкцию, ответ в течение 24 часов.
 * Одобрение снимает санкцию.
 */
export async function decideAppealAction(lang: string, id: string, _prev: DecisionState, formData: FormData): Promise<DecisionState> {
  const locale = localeOf(lang);
  const admin = await requireAdmin(locale, "moderation");
  const result = formData.get("result");
  let decision = String(formData.get("comment") ?? "").trim();
  if (result !== "approved" && result !== "rejected") return { error: "invalid" };

  const appeal = await prisma.moderationAppeal.findUnique({
    where: { id },
    select: {
      status: true,
      userId: true,
      sanction: { select: { id: true, type: true, issuedById: true } },
      violation: { select: { sanction: { select: { issuedById: true } } } },
      user: { select: { preferredLanguageCode: true } },
    },
  });
  // Удовлетворение можно без текста — пользователь получит стандартный ответ на своём языке
  if (result === "approved" && !decision && appeal) {
    const userLang = hasLocale(appeal.user.preferredLanguageCode) ? appeal.user.preferredLanguageCode : locale;
    decision = (await getDictionary(userLang)).admin.moderation.item.appeal.approvedDefault;
  }
  if (decision.length < COMMENT_MIN || decision.length > COMMENT_MAX) return { error: "comment_required" };
  if (!appeal) return { error: "invalid" };
  if (appeal.status !== "pending") return { error: "already_done" };
  if (appeal.userId === admin.id) return { error: "forbidden" };
  if (isOwnSanction(admin, appeal)) return { error: "own_sanction" };

  try {
    await prisma.$transaction(async (tx) => {
      const closed = await tx.moderationAppeal.updateMany({
        where: { id, status: "pending" },
        data: { status: result, decision, reviewedById: admin.id, decidedAt: new Date() },
      });
      if (closed.count !== 1) throw new DecisionConflict();
      if (result === "approved" && appeal.sanction) {
        if (appeal.sanction.type === "temporary_ban" || appeal.sanction.type === "permanent_ban") {
          await unbanUser(tx, { userId: appeal.userId, revokedById: admin.id });
        } else {
          await tx.userSanction.update({ where: { id: appeal.sanction.id }, data: { revokedAt: new Date(), revokedById: admin.id } });
        }
      }
      await tx.notification.create({
        data: {
          userId: appeal.userId,
          notificationType: "appeal_decided",
          titleKey: `notifications.appeal.${result}.title`,
          bodyKey: `notifications.appeal.${result}.body`,
          data: { appealId: id, decision },
        },
      });
    });
  } catch (error) {
    if (error instanceof DecisionConflict) return { error: "already_done" };
    throw error;
  }

  await writeAudit({
    actorUserId: admin.id,
    actorRole: admin.role,
    action: `appeal.${result}`,
    entityType: "appeal",
    entityId: id,
    newValues: { userId: appeal.userId, sanctionId: appeal.sanction?.id ?? null },
    reason: decision,
    meta: await getRequestMeta(),
  });
  redirect(`${panelBase(locale, admin.role)}/moderation?tab=appeal&done=1`);
}
