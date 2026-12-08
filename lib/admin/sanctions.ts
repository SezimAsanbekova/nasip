import "server-only";

import type { Prisma, ProfileModerationStatus, SanctionType } from "@/lib/generated/prisma/client";
import { hashIdentifier } from "@/lib/auth/banned";
import { prisma } from "@/lib/prisma";

/**
 * Блокировки (ТЗ 3.11, 3.13): временная (срок задаёт сотрудник), постоянная
 * (с запретом повторной регистрации на тот же телефон и e-mail).
 * Во время блокировки анкета скрыта из поиска; пользователь остаётся в кабинете
 * (видит причину и может подать апелляцию), сотрудника выкидывает из панели.
 */

type Tx = Prisma.TransactionClient;
/** Анкета видна кандидатам в этих статусах (постмодерация) */
const VISIBLE_STATUSES = ["approved", "pending", "changes_requested"] as const satisfies readonly ProfileModerationStatus[];

export const BAN_TYPES = ["temporary_ban", "permanent_ban"] as const satisfies readonly SanctionType[];
export type BanType = (typeof BAN_TYPES)[number];

export type BanInput = {
  userId: string;
  type: BanType;
  /** Только для временной блокировки */
  days?: number;
  reason: string;
  /** null — автоматическая блокировка системой (AI-модерация чата) */
  issuedById: string | null;
  reportId?: string | null;
};

export async function banUser(tx: Tx, input: BanInput) {
  const now = new Date();
  const endsAt = input.type === "temporary_ban" ? new Date(now.getTime() + (input.days ?? 3) * 86_400_000) : null;

  const user = await tx.user.findUniqueOrThrow({ where: { id: input.userId }, select: { phone: true, email: true } });
  const sanction = await tx.userSanction.create({
    data: {
      userId: input.userId,
      type: input.type,
      reason: input.reason,
      reportId: input.reportId ?? null,
      issuedById: input.issuedById,
      startsAt: now,
      endsAt,
    },
    select: { id: true },
  });

  await tx.user.update({ where: { id: input.userId }, data: { status: input.type === "permanent_ban" ? "banned" : "suspended" } });
  await tx.profile.updateMany({ where: { userId: input.userId }, data: { isSearchable: false } });
  // ТЗ 3.11: заблокированный пользователь остаётся в кабинете (видит причину, может подать апелляцию).
  // Сотрудника — выкидываем из панели сразу.
  const staff = await tx.userRole.count({ where: { userId: input.userId, revokedAt: null, role: { code: { in: ["moderator", "admin", "super_admin"] } } } });
  if (staff) await tx.userSession.updateMany({ where: { userId: input.userId, revokedAt: null }, data: { revokedAt: now, revokeReason: "blocked" } });

  if (input.type === "permanent_ban") {
    const identifiers = [
      ...(user.phone ? [{ identifierType: "phone" as const, valueHash: hashIdentifier(user.phone) }] : []),
      ...(user.email ? [{ identifierType: "email" as const, valueHash: hashIdentifier(user.email) }] : []),
    ];
    for (const id of identifiers) {
      await tx.bannedIdentifier.upsert({
        where: { identifierType_valueHash: id },
        update: { sourceUserId: input.userId, reason: input.reason, expiresAt: null },
        create: { ...id, sourceUserId: input.userId, reason: input.reason },
      });
    }
  }

  await tx.notification.create({
    data: {
      userId: input.userId,
      notificationType: "account_blocked",
      titleKey: "notifications.account.blocked.title",
      bodyKey: "notifications.account.blocked.body",
      data: { sanctionId: sanction.id, type: input.type, endsAt: endsAt?.toISOString() ?? null, reason: input.reason },
    },
  });
  return sanction.id;
}

/** Снять все действующие блокировки и вернуть доступ. */
export async function unbanUser(tx: Tx, { userId, revokedById }: { userId: string; revokedById: string }) {
  const now = new Date();
  const revoked = await tx.userSanction.updateMany({
    where: { userId, revokedAt: null, type: { in: [...BAN_TYPES] }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    data: { revokedAt: now, revokedById },
  });
  await tx.user.update({ where: { id: userId }, data: { status: "active" } });
  await tx.bannedIdentifier.deleteMany({ where: { sourceUserId: userId } });
  // В поиск возвращаем анкету, которая была видна до блокировки (постмодерация: и ожидающую проверки)
  await tx.profile.updateMany({ where: { userId, moderationStatus: { in: [...VISIBLE_STATUSES] } }, data: { isSearchable: true } });
  await tx.notification.create({
    data: {
      userId,
      notificationType: "account_unblocked",
      titleKey: "notifications.account.unblocked.title",
      bodyKey: "notifications.account.unblocked.body",
      data: {},
    },
  });
  return revoked.count;
}

/**
 * Автоматическая разблокировка по истечении срока (ТЗ 3.11). Вызывается при
 * открытии разделов админки; в продакшене — ещё и фоновой задачей по расписанию.
 */
export async function releaseExpiredBans() {
  const now = new Date();
  const expired = await prisma.user.findMany({
    where: {
      status: "suspended",
      sanctions: { none: { revokedAt: null, type: { in: [...BAN_TYPES] }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] } },
    },
    select: { id: true },
    take: 200,
  });
  for (const { id } of expired) {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { status: "active" } });
      await tx.profile.updateMany({ where: { userId: id, moderationStatus: { in: [...VISIBLE_STATUSES] } }, data: { isSearchable: true } });
      await tx.notification.create({
        data: { userId: id, notificationType: "account_unblocked", titleKey: "notifications.account.unblocked.title", bodyKey: "notifications.account.unblocked.body", data: { automatic: true } },
      });
    });
  }
  return expired.length;
}

/** Действующая блокировка пользователя (временная или постоянная). */
export function activeBan(userId: string) {
  const now = new Date();
  return prisma.userSanction.findFirst({
    where: { userId, revokedAt: null, type: { in: [...BAN_TYPES] }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    orderBy: { startsAt: "desc" },
    select: { id: true, type: true, reason: true, startsAt: true, endsAt: true },
  });
}

/** Срок блокировки вышел, а статус ещё «заблокирован» — снять сразу, не дожидаясь фоновой задачи. */
export async function releaseIfExpired(userId: string) {
  if (await activeBan(userId)) return false;
  const updated = await prisma.user.updateMany({ where: { id: userId, status: "suspended" }, data: { status: "active" } });
  if (!updated.count) return false;
  await prisma.profile.updateMany({ where: { userId, moderationStatus: { in: [...VISIBLE_STATUSES] } }, data: { isSearchable: true } });
  await prisma.notification.create({
    data: { userId, notificationType: "account_unblocked", titleKey: "notifications.account.unblocked.title", bodyKey: "notifications.account.unblocked.body", data: { automatic: true } },
  });
  return true;
}
