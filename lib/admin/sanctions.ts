import "server-only";

import { createHash } from "node:crypto";
import type { Prisma, SanctionType } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Блокировки (ТЗ 3.11, 3.13): временная (срок задаёт сотрудник), постоянная
 * (с запретом повторной регистрации на тот же телефон и e-mail).
 * Во время блокировки анкета скрыта из поиска, все сессии завершены.
 */

type Tx = Prisma.TransactionClient;
export const BAN_TYPES = ["temporary_ban", "permanent_ban"] as const satisfies readonly SanctionType[];
export type BanType = (typeof BAN_TYPES)[number];

const hashIdentifier = (value: string) => createHash("sha256").update(value.trim().toLowerCase()).digest("hex");

export type BanInput = {
  userId: string;
  type: BanType;
  /** Только для временной блокировки */
  days?: number;
  reason: string;
  issuedById: string;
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
  await tx.userSession.updateMany({ where: { userId: input.userId, revokedAt: null }, data: { revokedAt: now, revokeReason: "blocked" } });

  if (input.type === "permanent_ban") {
    const identifiers = [
      { identifierType: "phone" as const, valueHash: hashIdentifier(user.phone) },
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
  // В поиск возвращаем только одобренную анкету
  await tx.profile.updateMany({ where: { userId, moderationStatus: "approved" }, data: { isSearchable: true } });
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
      await tx.profile.updateMany({ where: { userId: id, moderationStatus: "approved" }, data: { isSearchable: true } });
      await tx.notification.create({
        data: { userId: id, notificationType: "account_unblocked", titleKey: "notifications.account.unblocked.title", bodyKey: "notifications.account.unblocked.body", data: { automatic: true } },
      });
    });
  }
  return expired.length;
}
