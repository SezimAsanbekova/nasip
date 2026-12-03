import "server-only";

import { prisma } from "@/lib/prisma";

/** ТЗ 3.2: после 5 неверных попыток вход блокируется на 15 минут. */
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_LOCK_MINUTES = 15;

type Subject = { userId?: string | null; ipAddress: string | null };

/** Блокировка по аккаунту и по IP: перебор паролей одного админа или многих с одного адреса. */
export async function isLoginLocked({ userId, ipAddress }: Subject): Promise<boolean> {
  const or = [
    ...(userId ? [{ userId }] : []),
    ...(ipAddress ? [{ ipAddress }] : []),
  ];
  if (or.length === 0) return false;

  const since = new Date(Date.now() - LOGIN_LOCK_MINUTES * 60_000);
  const checks = or.map((subject) =>
    prisma.rateLimitEvent.count({
      where: { ...subject, actionType: "login", isBlocked: false, occurredAt: { gte: since } },
    }),
  );
  const counts = await Promise.all(checks);
  return counts.some((count) => count >= LOGIN_MAX_FAILURES);
}

/** Неудачная попытка (неверный пароль или код). isBlocked — попытка во время блокировки. */
export async function recordLoginFailure({ userId, ipAddress }: Subject, isBlocked = false) {
  await prisma.rateLimitEvent.create({
    data: { userId: userId ?? null, ipAddress, actionType: "login", isBlocked },
  });
}
