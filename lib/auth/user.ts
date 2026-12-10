import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import type { Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";
import { releaseIfExpired } from "@/lib/admin/sanctions";
import { getAuth } from "./session";

/** Data Access Layer личного кабинета: вошедший пользователь (не сотрудник). */

export type UserIdentity = {
  id: string;
  sessionId: string;
  phone: string | null;
  email: string | null;
  preferredLanguageCode: string;
  firstName: string | null;
  genderId: number | null;
  /** Аккаунт заблокирован: кабинет показывает только статус блокировки и апелляцию */
  blocked: boolean;
  /** Запрошено удаление (30 дней на отмену): кабинет показывает только «Отменить удаление» */
  deletionPending: boolean;
};

/** Токен + живая сессия + активный аккаунт. null — если что-то не так. */
export const getUserIdentity = cache(async (): Promise<UserIdentity | null> => {
  const auth = await getAuth();
  if (!auth || auth.role !== "user") return null;

  const session = await prisma.userSession.findUnique({
    where: { id: auth.sessionId },
    select: {
      userId: true,
      revokedAt: true,
      expiresAt: true,
      user: {
        select: {
          phone: true,
          email: true,
          status: true,
          preferredLanguageCode: true,
          waliName: true,
          profile: { select: { firstName: true, genderId: true } },
        },
      },
    },
  });
  if (!session || session.userId !== auth.userId || session.revokedAt || session.expiresAt <= new Date()) return null;
  let status = session.user.status;
  // Срок блокировки вышел — снимаем сразу
  if (status === "suspended" && (await releaseIfExpired(auth.userId))) status = "active";
  const blocked = status === "suspended" || status === "banned";
  const deletionPending = status === "deletion_pending";
  if (status !== "active" && !blocked && !deletionPending) return null;

  return {
    id: auth.userId,
    sessionId: auth.sessionId,
    phone: session.user.phone,
    email: session.user.email,
    preferredLanguageCode: session.user.preferredLanguageCode,
    // У вали нет анкеты — имя из аккаунта
    firstName: session.user.profile?.firstName ?? session.user.waliName ?? null,
    genderId: session.user.profile?.genderId ?? null,
    blocked,
    deletionPending,
  };
});

/**
 * Для страниц кабинета. Сессия недействительна (отозвана, аккаунт заблокирован) —
 * через /api/auth/signout, который стирает cookie, иначе proxy вернул бы обратно.
 */
export const requireUser = cache(async (lang: Locale): Promise<UserIdentity> => {
  const user = await getUserIdentity();
  if (!user) redirect(`/api/auth/signout?next=${encodeURIComponent(`/${lang}/login`)}`);
  return user;
});

/** Для действий, которые во время блокировки запрещены (анкета, фото, знакомства). */
export async function getActiveUser(): Promise<UserIdentity | null> {
  const user = await getUserIdentity();
  return user && !user.blocked && !user.deletionPending ? user : null;
}
