import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";
import type { RequestMeta } from "./request";
import {
  ACCESS_COOKIE,
  ACCESS_TTL_SECONDS,
  REFRESH_COOKIE,
  signAccessToken,
  verifyAccessToken,
  type AccessClaims,
  type AuthRole,
} from "./tokens";

/** Срок жизни сессии (refresh-токена): у админа короче — меньше окно для угона. */
export const SESSION_TTL_SECONDS: Record<AuthRole, number> = {
  admin: 12 * 60 * 60,
  user: 30 * 24 * 60 * 60,
};

const ADMIN_ROLE_CODES = ["admin", "super_admin"] as const;

const cookieBase = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
} as const;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Роль для токена — по активным ролям пользователя в БД. */
export async function resolveAuthRole(userId: string): Promise<AuthRole> {
  const adminRole = await prisma.userRole.findFirst({
    where: { userId, revokedAt: null, role: { code: { in: [...ADMIN_ROLE_CODES] } } },
    select: { id: true },
  });
  return adminRole ? "admin" : "user";
}

/** Создаёт сессию и выдаёт токены в httpOnly-cookie. Только в Server Action / Route Handler. */
export async function issueSession(userId: string, role: AuthRole, meta: RequestMeta) {
  const refreshToken = randomBytes(32).toString("base64url");
  const ttl = SESSION_TTL_SECONDS[role];

  const session = await prisma.userSession.create({
    data: {
      userId,
      refreshTokenHash: hashToken(refreshToken),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      expiresAt: new Date(Date.now() + ttl * 1000),
      lastUsedAt: new Date(),
    },
    select: { id: true },
  });

  const accessToken = await signAccessToken({ userId, sessionId: session.id, role });
  const store = await cookies();
  store.set(ACCESS_COOKIE, accessToken, { ...cookieBase, maxAge: ACCESS_TTL_SECONDS });
  store.set(REFRESH_COOKIE, refreshToken, { ...cookieBase, maxAge: ttl });
}

/**
 * Новый access-токен по refresh-токену. Сессия, пользователь и роль
 * проверяются в БД — отозванная сессия или заблокированный аккаунт не продлеваются.
 */
export async function refreshAccessToken(refreshToken: string | undefined) {
  if (!refreshToken) return null;

  const session = await prisma.userSession.findUnique({
    where: { refreshTokenHash: hashToken(refreshToken) },
    select: { id: true, userId: true, revokedAt: true, expiresAt: true, user: { select: { status: true } } },
  });
  if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== "active") {
    return null;
  }

  const role = await resolveAuthRole(session.userId);
  await prisma.userSession.update({ where: { id: session.id }, data: { lastUsedAt: new Date() } });
  const accessToken = await signAccessToken({ userId: session.userId, sessionId: session.id, role });
  return { accessToken, role, maxAge: ACCESS_TTL_SECONDS };
}

/** Данные из access-токена без похода в БД (один раз за запрос). */
export const getAuth = cache(async (): Promise<AccessClaims | null> => {
  const store = await cookies();
  return verifyAccessToken(store.get(ACCESS_COOKIE)?.value);
});

export type AdminIdentity = { id: string; email: string | null; sessionId: string; sessionExpiresAt: Date };

/**
 * Data Access Layer для админки: токен + живая сессия + активный аккаунт + роль
 * администратора. Иначе — на страницу входа.
 */
export const requireAdmin = cache(async (lang: Locale): Promise<AdminIdentity> => {
  const auth = await getAuth();
  const loginUrl = `/${lang}/admin/login`;
  if (!auth || auth.role !== "admin") redirect(loginUrl);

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
    redirect(loginUrl);
  }

  return { id: auth.userId, email: session.user.email, sessionId: auth.sessionId, sessionExpiresAt: session.expiresAt };
});

/** Выход: отзываем сессию в БД и стираем cookie. */
export async function endCurrentSession(reason: string) {
  const store = await cookies();
  const auth = await verifyAccessToken(store.get(ACCESS_COOKIE)?.value);
  const refreshToken = store.get(REFRESH_COOKIE)?.value;

  const where = auth
    ? { id: auth.sessionId }
    : refreshToken
      ? { refreshTokenHash: hashToken(refreshToken) }
      : null;
  if (where) {
    await prisma.userSession.updateMany({
      where: { ...where, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
  }

  store.delete(ACCESS_COOKIE);
  store.delete(REFRESH_COOKIE);
  return auth;
}
