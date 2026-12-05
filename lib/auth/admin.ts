import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";
import { canAccessSection, isStaffRole, panelBase, type AdminSection, type StaffRole } from "./permissions";
import { ADMIN_ROLE_CODES, getAuth } from "./session";
import { PANEL_HEADER } from "./tokens";

/** Data Access Layer админки: кто вошёл и вправе ли он здесь быть. */

export type AdminIdentity = {
  id: string;
  email: string | null;
  /** admin — всё; moderator — модерация, жалобы, пользователи (ТЗ 2.2) */
  role: StaffRole;
  sessionId: string;
  sessionExpiresAt: Date;
  /** Имя для журнала; null — профиль сотрудника не заполнен */
  displayName: string | null;
  /** 1 — мужчина, 2 — женщина; null — не указан (фото и документы женщин скрыты) */
  genderId: number | null;
};

/**
 * Сотрудник текущего запроса: токен + живая сессия + активный аккаунт + роль
 * сотрудника, подтверждённая в БД. null — если что-то не так (для route handlers).
 */
export const getAdminIdentity = cache(async (): Promise<AdminIdentity | null> => {
  const auth = await getAuth();
  if (!auth || !isStaffRole(auth.role)) return null;

  const session = await prisma.userSession.findUnique({
    where: { id: auth.sessionId },
    select: {
      userId: true,
      revokedAt: true,
      expiresAt: true,
      user: {
        select: {
          email: true,
          status: true,
          staffProfile: { select: { displayName: true, genderId: true } },
          roles: {
            where: { revokedAt: null, role: { code: { in: [...ADMIN_ROLE_CODES, "moderator"] } } },
            select: { role: { select: { code: true } } },
          },
        },
      },
    },
  });

  if (
    !session ||
    session.userId !== auth.userId ||
    session.revokedAt ||
    session.expiresAt <= new Date() ||
    session.user.status !== "active"
  ) {
    return null;
  }

  // Роль берём из БД, а не из токена: снятая роль действует сразу
  const codes = session.user.roles.map((r) => r.role.code as string);
  const role: StaffRole | null = codes.some((c) => (ADMIN_ROLE_CODES as readonly string[]).includes(c))
    ? "admin"
    : codes.includes("moderator")
      ? "moderator"
      : null;
  if (!role) return null;

  return {
    id: auth.userId,
    email: session.user.email,
    role,
    sessionId: auth.sessionId,
    sessionExpiresAt: session.expiresAt,
    displayName: session.user.staffProfile?.displayName ?? null,
    genderId: session.user.staffProfile?.genderId ?? null,
  };
});

/** Доступ «только войти»: без проверки раздела и без требования заполнить профиль сотрудника. */
export type AdminAccess = AdminSection | "self";

/**
 * Data Access Layer для страниц админки. Сессия недействительна — через
 * /api/auth/signout: он стирает cookie (иначе proxy, видя ещё живой
 * access-токен, вернул бы со страницы входа обратно — бесконечный редирект).
 * Профиль сотрудника не заполнен — сначала на страницу «Добро пожаловать»
 * (имя и пол указывает сам сотрудник при первом входе).
 * Раздел недоступен роли — на дашборд.
 */
export const requireAdmin = cache(async (lang: Locale, section: AdminAccess = "dashboard"): Promise<AdminIdentity> => {
  const admin = await getAdminIdentity();
  if (!admin) {
    // Модератор входит через общий вход сайта, администратор — через /admin/login
    const fromModeratorPanel = (await headers()).get(PANEL_HEADER) === "moderator";
    redirect(`/api/auth/signout?next=${encodeURIComponent(fromModeratorPanel ? `/${lang}/login` : `/${lang}/admin/login`)}`);
  }
  if (section === "self") return admin;
  const base = panelBase(lang, admin.role);
  if (admin.genderId === null) redirect(`${base}/welcome`);
  if (!canAccessSection(admin.role, section)) redirect(base);
  return admin;
});
