import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import type { Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";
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
          profile: { select: { firstName: true, genderId: true } },
        },
      },
    },
  });
  if (!session || session.userId !== auth.userId || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== "active") {
    return null;
  }

  return {
    id: auth.userId,
    sessionId: auth.sessionId,
    phone: session.user.phone,
    email: session.user.email,
    preferredLanguageCode: session.user.preferredLanguageCode,
    firstName: session.user.profile?.firstName ?? null,
    genderId: session.user.profile?.genderId ?? null,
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
