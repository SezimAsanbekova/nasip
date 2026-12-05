import "server-only";

import { CHALLENGE_MAX_ATTEMPTS, issueChallenge, verifyChallenge } from "@/lib/auth/challenge";
import { hashPassword } from "@/lib/auth/password";
import { isLoginLocked, recordLoginFailure } from "@/lib/auth/rate-limit";
import type { RequestMeta } from "@/lib/auth/request";
import { resolveAuthRole } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

/**
 * Приглашение сотрудника: администратор создаёт аккаунт и получает одноразовый
 * код, сотрудник по коду сам задаёт пароль (и при первой активации — имя и пол).
 * Пароль знает только сотрудник, поэтому действия в журнале — точно его.
 * Тот же код выдаётся заново, если сотрудник забыл пароль.
 */

export const INVITE_TTL_HOURS = 24;
const INVITE_DIGITS = 8;

/** 12345678 → 1234-5678 (удобно продиктовать). */
export const formatInviteCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

export type InviteIssue = { ok: true; code: string; expiresAt: Date } | { ok: false; reason: "cooldown" | "too_many" };

export async function issueStaffInvite(userId: string, meta: RequestMeta): Promise<InviteIssue> {
  const issued = await issueChallenge(userId, "staff_invite", meta, { ttlSeconds: INVITE_TTL_HOURS * 3600, digits: INVITE_DIGITS });
  if (!issued.ok) return { ok: false, reason: issued.reason };
  return { ok: true, code: formatInviteCode(issued.code), expiresAt: new Date(Date.now() + INVITE_TTL_HOURS * 3_600_000) };
}

/** Есть ли у сотрудника действующее неиспользованное приглашение. */
export async function getActiveInvite(userId: string) {
  return prisma.authChallenge.findFirst({
    where: { userId, purpose: "staff_invite", consumedAt: null, expiresAt: { gt: new Date() }, attemptsCount: { lt: CHALLENGE_MAX_ATTEMPTS } },
    orderBy: { createdAt: "desc" },
    select: { id: true, expiresAt: true },
  });
}

export type AcceptInput = {
  identifier: { email: string } | { phone: string };
  code: string;
  password: string;
  displayName: string;
  genderId: number;
};

export type AcceptResult =
  | { ok: true; userId: string; role: "admin" | "moderator" }
  | { ok: false; error: "invalid_code" | "expired" | "locked" };

export async function acceptStaffInvite(input: AcceptInput, meta: RequestMeta): Promise<AcceptResult> {
  const user = await prisma.user.findUnique({
    where: input.identifier,
    select: { id: true, status: true, staffProfile: { select: { id: true } } },
  });
  const subject = { userId: user?.id, ipAddress: meta.ipAddress };
  if (await isLoginLocked(subject)) {
    await recordLoginFailure(subject, true);
    return { ok: false, error: "locked" };
  }

  const role = user ? await resolveAuthRole(user.id) : "user";
  const invite = user && role !== "user" && user.status !== "banned" && user.status !== "deleted" ? await getActiveInvite(user.id) : null;
  // Нет такого сотрудника или приглашения — тот же ответ, что и при неверном коде
  if (!user || !invite || role === "user") {
    await recordLoginFailure(subject);
    return { ok: false, error: "invalid_code" };
  }

  const result = await verifyChallenge(invite.id, user.id, input.code.replace(/\D/g, ""));
  if (result !== "ok") {
    await recordLoginFailure(subject);
    return { ok: false, error: result === "invalid" ? "invalid_code" : "expired" };
  }

  const passwordHash = await hashPassword(input.password);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, status: "active", passwordChangedAt: new Date(), lastLoginAt: new Date() },
    });
    // Имя и пол задаются при первой активации; потом пол меняет только администратор
    if (!user.staffProfile) {
      await tx.staffProfile.create({ data: { userId: user.id, displayName: input.displayName, genderId: input.genderId } });
    }
    // Новый пароль — старые сессии больше не действуют (ТЗ 3.3)
    await tx.userSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: "password_changed" } });
  });
  return { ok: true, userId: user.id, role };
}
