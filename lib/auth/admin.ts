import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import type { Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";
import { ADMIN_ROLE_CODES, getAuth } from "./session";

/** Data Access Layer админки: кто вошёл и вправе ли он здесь быть. */

export type AdminIdentity = {
  id: string;
  email: string | null;
  sessionId: string;
  sessionExpiresAt: Date;
  /** Имя для журнала; null — профиль сотрудника не заполнен */
  displayName: string | null;
  /** 1 — мужчина, 2 — женщина; null — не указан (фото и документы женщин скрыты) */
  genderId: number | null;
};

/**
 * Админ текущего запроса: токен + живая сессия + активный аккаунт + роль
 * администратора. null — если что-то не так (для route handlers).
 */
export const getAdminIdentity = cache(async (): Promise<AdminIdentity | null> => {
  const auth = await getAuth();
  if (!auth || auth.role !== "admin") return null;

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
            where: { revokedAt: null, role: { code: { in: [...ADMIN_ROLE_CODES] } } },
            select: { id: true },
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
    session.user.status !== "active" ||
    session.user.roles.length === 0
  ) {
    return null;
  }

  return {
    id: auth.userId,
    email: session.user.email,
    sessionId: auth.sessionId,
    sessionExpiresAt: session.expiresAt,
    displayName: session.user.staffProfile?.displayName ?? null,
    genderId: session.user.staffProfile?.genderId ?? null,
  };
});

/**
 * Data Access Layer для страниц админки. Сессия недействительна — через
 * /api/auth/signout: он стирает cookie. Без этого proxy, видя ещё живой
 * access-токен, вернул бы со страницы входа обратно в админку (бесконечный редирект).
 */
export const requireAdmin = cache(async (lang: Locale): Promise<AdminIdentity> => {
  const admin = await getAdminIdentity();
  if (!admin) redirect(`/api/auth/signout?next=${encodeURIComponent(`/${lang}/admin/login`)}`);
  return admin;
});

