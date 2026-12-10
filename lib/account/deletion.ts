import "server-only";
import { randomBytes } from "node:crypto";
import { hashIdentifier } from "@/lib/auth/banned";
import { hashPassword } from "@/lib/auth/password";
import { endCallsBetween } from "@/lib/calls/calls";
import { prisma } from "@/lib/prisma";
import { deleteObject } from "@/lib/storage";

/**
 * Удаление аккаунта (ТЗ 5.2): анкета скрывается сразу, данные стираются через 30 дней,
 * до этого удаление можно отменить. Сведения о нарушениях остаются (запрет повторной регистрации),
 * финансовые записи — тоже (их нельзя удалять), но без личных данных.
 */
export const DELETION_DAYS = 30;

/** Запросить удаление: статус «ожидает удаления», звонки завершаются, анкета не видна. */
export async function requestDeletion(userId: string, reason: string | null) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
  if (user?.status !== "active") return null;
  const scheduledAt = new Date(Date.now() + DELETION_DAYS * 86_400_000);
  await prisma.$transaction([
    prisma.dataDeletionRequest.create({ data: { userId, scheduledAt, reason: reason?.slice(0, 500) || null } }),
    prisma.user.update({ where: { id: userId }, data: { status: "deletion_pending" } }),
  ]);
  await endCallsBetween(userId);
  return scheduledAt;
}

/** Отменить удаление (в течение 30 дней) — аккаунт снова активен. */
export async function cancelDeletion(userId: string) {
  const done = await prisma.dataDeletionRequest.updateMany({ where: { userId, status: "pending" }, data: { status: "cancelled", cancelledAt: new Date() } });
  if (done.count) await prisma.user.updateMany({ where: { id: userId, status: "deletion_pending" }, data: { status: "active" } });
  return done.count > 0;
}

export async function pendingDeletion(userId: string) {
  return prisma.dataDeletionRequest.findFirst({ where: { userId, status: "pending" }, select: { requestedAt: true, scheduledAt: true } });
}

/** Окончательное удаление одного аккаунта: личные данные стираются, служебные записи обезличиваются. */
async function eraseAccount(requestId: string, userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, phone: true, sanctions: { where: { type: "permanent_ban" }, select: { id: true }, take: 1 }, profile: { select: { id: true, photos: { select: { storageKey: true, blurredStorageKey: true } } } } },
  });
  if (!user) return;
  const files = (user.profile?.photos ?? []).flatMap((p) => [p.storageKey, p.blurredStorageKey]).filter((k): k is string => Boolean(k));
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    // Навсегда заблокированный не сможет зарегистрироваться заново с той же почтой/телефоном
    if (user.sanctions.length) {
      const ids = [...(user.email ? [{ identifierType: "email" as const, valueHash: hashIdentifier(user.email) }] : []), ...(user.phone ? [{ identifierType: "phone" as const, valueHash: hashIdentifier(user.phone) }] : [])];
      for (const i of ids) await tx.bannedIdentifier.upsert({ where: { identifierType_valueHash: i }, create: { ...i, sourceUserId: userId, reason: "permanent_ban (account deleted)" }, update: {} });
    }
    // Анкета, фото, предпочтения — удаляются (каскадом)
    if (user.profile) await tx.profile.delete({ where: { id: user.profile.id } });
    // Симпатии, избранное, скрытые, блокировки, уведомления, подписки
    await tx.profileLike.deleteMany({ where: { OR: [{ senderUserId: userId }, { receiverUserId: userId }] } });
    await tx.favorite.deleteMany({ where: { OR: [{ userId }, { targetUserId: userId }] } });
    await tx.hiddenProfile.deleteMany({ where: { OR: [{ userId }, { targetUserId: userId }] } });
    await tx.userBlock.deleteMany({ where: { OR: [{ blockerUserId: userId }, { blockedUserId: userId }] } });
    await tx.notification.deleteMany({ where: { userId } });
    await tx.notificationPreference.deleteMany({ where: { userId } });
    await tx.pushSubscription.deleteMany({ where: { userId } });
    // Пары закрываются; переписка у собеседника остаётся только для чтения, текст сообщений удалённого — стирается
    const matches = await tx.match.findMany({ where: { OR: [{ userOneId: userId }, { userTwoId: userId }], status: { in: ["active", "pending_wali"] } }, select: { id: true } });
    await tx.match.updateMany({ where: { id: { in: matches.map((m) => m.id) } }, data: { status: "closed", closedAt: now, closeReason: "account_deleted" } });
    await tx.chat.updateMany({ where: { matchId: { in: matches.map((m) => m.id) } }, data: { status: "closed", closedAt: now } });
    await tx.message.updateMany({ where: { senderUserId: userId, type: "text" }, data: { body: "", deletedAt: now } });
    // Вали: связи отзываются
    await tx.waliRelationship.updateMany({ where: { OR: [{ wardUserId: userId }, { waliUserId: userId }], status: { not: "revoked" } }, data: { status: "revoked", revokedAt: now, revokeReason: "account_deleted" } });
    await tx.userSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now, revokeReason: "account_deleted" } });
    // Учётная запись остаётся пустой оболочкой (на неё ссылаются платежи и нарушения)
    await tx.user.update({
      where: { id: userId },
      data: {
        status: "deleted",
        deletedAt: now,
        email: `deleted-${userId}@deleted.invalid`,
        phone: null,
        waliName: null,
        dateOfBirth: null,
        emailVerifiedAt: null,
        phoneVerifiedAt: null,
        passwordHash: await hashPassword(randomBytes(32).toString("base64url")),
      },
    });
    await tx.dataDeletionRequest.update({ where: { id: requestId }, data: { status: "completed", completedAt: now } });
  });
  for (const key of files) await deleteObject(key).catch(() => {});
}

let running = false;

/** Удалить аккаунты, у которых прошли 30 дней (фоном, раз в час — instrumentation.ts). */
export async function processDueDeletions() {
  if (running) return;
  running = true;
  try {
    const due = await prisma.dataDeletionRequest.findMany({ where: { status: "pending", scheduledAt: { lte: new Date() } }, take: 20, select: { id: true, userId: true } });
    for (const r of due) {
      const claimed = await prisma.dataDeletionRequest.updateMany({ where: { id: r.id, status: "pending" }, data: { status: "processing" } });
      if (!claimed.count) continue;
      try {
        await eraseAccount(r.id, r.userId);
      } catch (e) {
        console.error("[deletion] failed:", e instanceof Error ? e.message : e);
        await prisma.dataDeletionRequest.update({ where: { id: r.id }, data: { status: "pending" } });
      }
    }
  } finally {
    running = false;
  }
}
