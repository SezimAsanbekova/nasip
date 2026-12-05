"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/components/admin/forms";
import { banUser, unbanUser, type BanType } from "@/lib/admin/sanctions";
import { writeAudit } from "@/lib/audit";
import { requireAdmin, type AdminIdentity } from "@/lib/auth/admin";
import { hashPassword } from "@/lib/auth/password";
import { can } from "@/lib/auth/permissions";
import { getRequestMeta } from "@/lib/auth/request";
import { Prisma } from "@/lib/generated/prisma/client";
import { hasLocale, type Locale } from "@/lib/i18n/config";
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
  return { ok: true, message: "blocked" };
}

export async function unblockUserAction(lang: string, userId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin(localeOf(lang), "users");
  const reason = text(fd, "reason");
  if (reason.length < 5 || reason.length > 500) return { error: "reason" };
  if (admin.role !== "admin" && (await isStaff(userId))) return { error: "forbidden" };

  await prisma.$transaction((tx) => unbanUser(tx, { userId, revokedById: admin.id }));
  await audit(admin, "user.unblock", userId, undefined, reason);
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
  return { ok: true, message: grant ? "roleGranted" : "roleRevoked" };
}

const TELEGRAM_ID_RE = /^\d{5,15}$/;

/** Данные сотрудника: имя для журнала, пол (правило «фото женщин — только сотрудницы»), Telegram для кода входа. */
export async function saveStaffAction(lang: string, userId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin(localeOf(lang), "users");
  if (!can(admin.role, "users.manageStaff")) return { error: "forbidden" };
  const displayName = text(fd, "displayName");
  const genderId = Number(text(fd, "genderId"));
  const telegramId = text(fd, "telegramId");
  if (displayName.length < 2 || displayName.length > 100) return { error: "name" };
  if (genderId !== 1 && genderId !== 2) return { error: "gender" };
  if (telegramId && !TELEGRAM_ID_RE.test(telegramId)) return { error: "telegram" };

  try {
    await prisma.$transaction(async (tx) => {
      await tx.staffProfile.upsert({ where: { userId }, update: { displayName, genderId }, create: { userId, displayName, genderId } });
      if (telegramId) {
        await tx.telegramAccount.upsert({
          where: { userId },
          update: { telegramUserId: telegramId, isActive: true, isVerified: true },
          create: { userId, telegramUserId: telegramId, isActive: true, isVerified: true },
        });
      } else {
        await tx.telegramAccount.deleteMany({ where: { userId } });
      }
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "telegramTaken" };
    throw error;
  }
  await audit(admin, "staff.update", userId, { displayName, genderId, telegramLinked: Boolean(telegramId) });
  return { ok: true, message: "saved" };
}

export async function revokeSessionsAction(lang: string, userId: string): Promise<FormState> {
  const admin = await requireAdmin(localeOf(lang), "users");
  if (!can(admin.role, "users.revokeSessions")) return { error: "forbidden" };
  const { count } = await prisma.userSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: "admin_revoked" } });
  await audit(admin, "user.sessions_revoke", userId, { count });
  return { ok: true, message: "sessionsRevoked" };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+[1-9][0-9]{7,14}$/;

/** Новый сотрудник (модератор или администратор) с данными для входа. */
export async function createStaffAction(lang: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(lang);
  const admin = await requireAdmin(locale, "users");
  if (!can(admin.role, "users.manageStaff")) return { error: "forbidden" };

  const email = text(fd, "email").toLowerCase();
  const phone = text(fd, "phone").replace(/[\s()-]/g, "");
  const password = String(fd.get("password") ?? "");
  const displayName = text(fd, "displayName");
  const genderId = Number(text(fd, "genderId"));
  const role = text(fd, "role");
  const telegramId = text(fd, "telegramId");

  if (!EMAIL_RE.test(email)) return { error: "email" };
  if (!PHONE_RE.test(phone)) return { error: "phone" };
  if (password.length < 8 || !/[A-Za-zА-Яа-яЁё]/.test(password) || !/\d/.test(password)) return { error: "password" };
  if (displayName.length < 2 || displayName.length > 100) return { error: "name" };
  if (genderId !== 1 && genderId !== 2) return { error: "gender" };
  if (role !== "moderator" && role !== "admin") return { error: "invalid" };
  if (role === "moderator" && !TELEGRAM_ID_RE.test(telegramId)) return { error: "telegram" };
  if (telegramId && !TELEGRAM_ID_RE.test(telegramId)) return { error: "telegram" };

  const passwordHash = await hashPassword(password);
  const roleRow = await prisma.role.findUniqueOrThrow({ where: { code: role }, select: { id: true } });
  let userId: string;
  try {
    userId = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { email, phone, passwordHash, status: "active", emailVerifiedAt: new Date() }, select: { id: true } });
      await tx.userRole.create({ data: { userId: user.id, roleId: roleRow.id } });
      await tx.staffProfile.create({ data: { userId: user.id, displayName, genderId } });
      if (telegramId) await tx.telegramAccount.create({ data: { userId: user.id, telegramUserId: telegramId, isActive: true, isVerified: true } });
      return user.id;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { error: "taken" };
    throw error;
  }
  await audit(admin, "staff.create", userId, { role, displayName, genderId });
  redirect(`/${locale}/admin/users/${userId}?created=1`);
}
