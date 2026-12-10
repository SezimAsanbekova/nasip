import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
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
  moderator: 12 * 60 * 60,
  user: 30 * 24 * 60 * 60,
};

export const ADMIN_ROLE_CODES = ["admin", "super_admin"] as const;

const cookieBase = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
} as const;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Роль для токена — по активным ролям пользователя в БД (старшая роль побеждает). */
export async function resolveAuthRole(userId: string): Promise<AuthRole> {
  const roles = await prisma.userRole.findMany({
    where: { userId, revokedAt: null, role: { code: { in: [...ADMIN_ROLE_CODES, "moderator"] } } },
    select: { role: { select: { code: true } } },
  });
  const codes = new Set(roles.map((r) => r.role.code));
  if (ADMIN_ROLE_CODES.some((c) => codes.has(c))) return "admin";
  return codes.has("moderator") ? "moderator" : "user";
}

/**
 * Создаёт сессию и выдаёт токены в httpOnly-cookie. Только в Server Action / Route Handler.
 * ttlSeconds — свой срок (вали без пароля входит по ссылке, поэтому его сессия живёт дольше).
 */
export async function issueSession(userId: string, role: AuthRole, meta: RequestMeta, ttlSeconds?: number) {
  const refreshToken = randomBytes(32).toString("base64url");
  const ttl = ttlSeconds ?? SESSION_TTL_SECONDS[role];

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

  await prisma.user.update({ where: { id: userId }, data: { lastActiveAt: new Date() } });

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
  if (!session || session.revokedAt || session.expiresAt <= new Date()) return null;

  const role = await resolveAuthRole(session.userId);
  // Заблокированный пользователь остаётся в кабинете (ТЗ 3.11); сотрудник — только с активным аккаунтом
  const blocked = session.user.status === "suspended" || session.user.status === "banned";
  // Запросивший удаление тоже входит — чтобы отменить его в течение 30 дней
  const deletionPending = session.user.status === "deletion_pending";
  if (session.user.status !== "active" && !((blocked || deletionPending) && role === "user")) return null;
  const now = new Date();
  // Продление токена (раз в 15 минут, пока человек на сайте) — это и есть «был(а) в сети»
  await prisma.$transaction([
    prisma.userSession.update({ where: { id: session.id }, data: { lastUsedAt: now } }),
    prisma.user.update({ where: { id: session.userId }, data: { lastActiveAt: now } }),
  ]);
  const accessToken = await signAccessToken({ userId: session.userId, sessionId: session.id, role });
  return { accessToken, role, maxAge: ACCESS_TTL_SECONDS };
}

/** Данные из access-токена без похода в БД (один раз за запрос). */
export const getAuth = cache(async (): Promise<AccessClaims | null> => {
  const store = await cookies();
  return verifyAccessToken(store.get(ACCESS_COOKIE)?.value);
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
