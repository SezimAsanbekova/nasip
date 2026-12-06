"use server";

import { refresh } from "next/cache";
import { randomBytes } from "node:crypto";
import type { FormState } from "@/components/admin/forms";
import { banUser, unbanUser, type BanType } from "@/lib/admin/sanctions";
import { writeAudit } from "@/lib/audit";
import { requireAdmin, type AdminIdentity } from "@/lib/auth/admin";
import { hashPassword } from "@/lib/auth/password";
import { can } from "@/lib/auth/permissions";
import { getRequestMeta } from "@/lib/auth/request";
import { issueStaffInvite } from "@/lib/auth/staff-invite";
import { Prisma } from "@/lib/generated/prisma/client";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";

const localeOf = (lang: string): Locale => (hasLocale(lang) ? lang : "ru");
const STAFF_CODES = ["admin", "super_admin", "moderator"] as const;
const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();

async function audit(admin: AdminIdentity, action: string, entityId: string, newValues?: Prisma.InputJsonValue, reason?: string) {
  await writeAudit({ actorUserId: admin.id, actorRole: admin.role, action, entityType: "user", entityId, newValues, reason, meta: await getRequestMeta() });
}

async function isStaff(userId: string) {
  return (await prisma.userRole.count({ where: { userId, revokedAt: null, role: { code: { in: [...STAFF_CODES] } } } })) > 0;
}

/** Блокировка: временная (1–365 дней) или постоянная, всегда с причиной. */
export async function blockUserAction(lang: string, userId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin(localeOf(lang), "users");
  const type = text(fd, "type") as BanType;
  const days = Number.parseInt(text(fd, "days"), 10);
  const reason = text(fd, "reason");
  if (type !== "temporary_ban" && type !== "permanent_ban") return { error: "invalid" };
  if (type === "temporary_ban" && !(days >= 1 && days <= 365)) return { error: "days" };
  if (reason.length < 5 || reason.length > 500) return { error: "reason" };
  if (userId === admin.id) return { error: "self" };
  // Сотрудников блокирует только администратор
  if (admin.role !== "admin" && (await isStaff(userId))) return { error: "forbidden" };

  await prisma.$transaction((tx) => banUser(tx, { userId, type, days, reason, issuedById: admin.id }));
  await audit(admin, "user.block", userId, { type, days: type === "temporary_ban" ? days : null }, reason);
  refresh();
  return { ok: true, message: "blocked" };
}

export async function unblockUserAction(lang: string, userId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin(localeOf(lang), "users");
  const reason = text(fd, "reason");
  if (reason.length < 5 || reason.length > 500) return { error: "reason" };
  if (admin.role !== "admin" && (await isStaff(userId))) return { error: "forbidden" };

  await prisma.$transaction((tx) => unbanUser(tx, { userId, revokedById: admin.id }));
  await audit(admin, "user.unblock", userId, undefined, reason);
  refresh();
  return { ok: true, message: "unblocked" };
}

/** Выдать или снять роль сотрудника. Только администратор; свою роль администратора снять нельзя. */
export async function setRoleAction(lang: string, userId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin(localeOf(lang), "users");
  if (!can(admin.role, "users.changeRole")) return { error: "forbidden" };
  const role = text(fd, "role");
  const grant = text(fd, "grant") === "1";
  if (role !== "moderator" && role !== "admin") return { error: "invalid" };
  if (!grant && role === "admin" && userId === admin.id) return { error: "self" };

  const roleRow = await prisma.role.findUniqueOrThrow({ where: { code: role }, select: { id: true } });
  await prisma.$transaction(async (tx) => {
    if (grant) {
      const exists = await tx.userRole.findFirst({ where: { userId, roleId: roleRow.id, revokedAt: null } });
      if (!exists) await tx.userRole.create({ data: { userId, roleId: roleRow.id } });
    } else {
      await tx.userRole.updateMany({ where: { userId, roleId: roleRow.id, revokedAt: null }, data: { revokedAt: new Date() } });
      // Снятая роль должна действовать сразу — завершаем сессии
      await tx.userSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: "role_revoked" } });
    }
  });
  await audit(admin, grant ? "role.grant" : "role.revoke", userId, { role });
  refresh();
  return { ok: true, message: grant ? "roleGranted" : "roleRevoked" };
}

/** Данные сотрудника: имя для журнала и пол (правило «фото женщин — только сотрудницы»). Меняет только администратор. */
export async function saveStaffAction(lang: string, userId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin(localeOf(lang), "users");
  if (!can(admin.role, "users.manageStaff")) return { error: "forbidden" };
  const displayName = text(fd, "displayName");
  const genderId = Number(text(fd, "genderId"));
  if (displayName.length < 2 || displayName.length > 100) return { error: "name" };
  if (genderId !== 1 && genderId !== 2) return { error: "gender" };

  await prisma.staffProfile.upsert({ where: { userId }, update: { displayName, genderId }, create: { userId, displayName, genderId } });
  await audit(admin, "staff.update", userId, { displayName, genderId });
  refresh();
  return { ok: true, message: "saved" };
}

export async function revokeSessionsAction(lang: string, userId: string): Promise<FormState> {
  const admin = await requireAdmin(localeOf(lang), "users");
  if (!can(admin.role, "users.revokeSessions")) return { error: "forbidden" };
  const { count } = await prisma.userSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: "admin_revoked" } });
  await audit(admin, "user.sessions_revoke", userId, { count });
  refresh();
  return { ok: true, message: "sessionsRevoked" };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+[1-9][0-9]{7,14}$/;

/** Код приглашения показывается администратору один раз — в ответе действия, без сохранения в открытом виде. */
async function inviteState(userId: string, lang: Locale, admin: AdminIdentity): Promise<FormState> {
  const invite = await issueStaffInvite(userId, await getRequestMeta());
  if (!invite.ok) return { error: invite.reason === "cooldown" ? "inviteCooldown" : "inviteTooMany" };
  const expires = new Intl.DateTimeFormat(htmlLang[lang], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bishkek" }).format(invite.expiresAt);
  await audit(admin, "staff.invite", userId);
  return { ok: true, message: "inviteIssued", data: { code: invite.code, expires, userId } };
}

/**
 * Новый сотрудник: роль и телефон (e-mail — по желанию). Пароль задаёт сам
 * сотрудник по коду приглашения — администратор его не знает.
 */
export async function createStaffAction(lang: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(lang);
  const admin = await requireAdmin(locale, "users");
  if (!can(admin.role, "users.manageStaff")) return { error: "forbidden" };

  const email = text(fd, "email").toLowerCase() || null;
  const phone = text(fd, "phone").replace(/[\s()-]/g, "");
  const role = text(fd, "role");
  if (email && !EMAIL_RE.test(email)) return { error: "email" };
  if (!PHONE_RE.test(phone)) return { error: "phone" };
  if (role !== "moderator" && role !== "admin") return { error: "invalid" };

  // До активации войти невозможно: пароль — случайный, его никто не знает
  const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
  const roleRow = await prisma.role.findUniqueOrThrow({ where: { code: role }, select: { id: true } });
  let userId: string;
  try {
    userId = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { email, phone, passwordHash, status: "pending_verification" }, select: { id: true } });
      await tx.userRole.create({ data: { userId: user.id, roleId: roleRow.id } });
      return user.id;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "taken" };
    throw error;
  }
  await audit(admin, "staff.create", userId, { role, phone, email });
  return inviteState(userId, locale, admin);
}

/** Новый код приглашения: для неактивированного сотрудника или если он забыл пароль. */
export async function reissueInviteAction(lang: string, userId: string): Promise<FormState> {
  const locale = localeOf(lang);
  const admin = await requireAdmin(locale, "users");
  if (!can(admin.role, "users.manageStaff")) return { error: "forbidden" };
  if (userId === admin.id) return { error: "self" };
  if (!(await isStaff(userId))) return { error: "invalid" };
  return inviteState(userId, locale, admin);
}
