"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/components/admin/forms";
import { writeAudit } from "@/lib/audit";
import { hashPassword, isValidPassword, verifyPassword } from "@/lib/auth/password";
import { isLoginLocked, recordLoginFailure } from "@/lib/auth/rate-limit";
import { getRequestMeta } from "@/lib/auth/request";
import { endCurrentSession } from "@/lib/auth/session";
import { requireUser } from "@/lib/auth/user";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { withoutBrand } from "@/lib/email/template";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { deliverMessage } from "@/lib/messaging";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notifications/notify";

const localeOf = (lang: string): Locale => (hasLocale(lang) ? lang : "ru");

/** Язык интерфейса: сохраняется в аккаунте, кабинет открывается на нём. */
export async function setLanguageAction(lang: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser(localeOf(lang));
  const next = String(fd.get("language") ?? "");
  if (!hasLocale(next)) return { error: "invalid" };
  await prisma.user.update({ where: { id: user.id }, data: { preferredLanguageCode: next } });
  redirect(`/${next}/cabinet/settings`);
}

/** Смена пароля: текущий пароль обязателен, остальные устройства отключаются. */
export async function changePasswordAction(lang: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const locale = localeOf(lang);
  const user = await requireUser(locale);
  const current = String(fd.get("currentPassword") ?? "");
  const next = String(fd.get("newPassword") ?? "");
  if (!isValidPassword(next)) return { error: "password" };
  if (next !== String(fd.get("newPassword2") ?? "")) return { error: "mismatch" };

  const meta = await getRequestMeta();
  const subject = { userId: user.id, ipAddress: meta.ipAddress };
  if (await isLoginLocked(subject)) return { error: "locked" };

  const account = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  if (!(await verifyPassword(account.passwordHash, current))) {
    await recordLoginFailure(subject);
    return { error: "wrong_password" };
  }
  if (current === next) return { error: "same_password" };

  const now = new Date();
  const passwordHash = await hashPassword(next);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash, passwordChangedAt: now } }),
    prisma.userSession.updateMany({ where: { userId: user.id, revokedAt: null, id: { not: user.sessionId } }, data: { revokedAt: now, revokeReason: "password_change" } }),
  ]);
  await notify(prisma, user.id, "password_changed").catch(() => {});

  const dict = await getDictionary(locale);
  const t = dict.cabinet.settings.message;
  const to = user.email ?? user.phone;
  if (to) {
    await deliverMessage({
      channel: user.email ? "email" : "sms",
      to,
      subject: t.changedSubject,
      text: t.changed,
      email: { lang: locale, title: t.changedTitle, intro: [withoutBrand(t.changed)], footer: dict.email },
    });
  }
  await writeAudit({ actorUserId: user.id, actorRole: "user", action: "auth.password_changed", entityType: "user", entityId: user.id, meta });
  return { ok: true, message: "passwordSaved" };
}

/** Завершить один сеанс (другое устройство). */
export async function endSessionAction(lang: string, sessionId: string) {
  const user = await requireUser(localeOf(lang));
  if (sessionId !== user.sessionId) await prisma.userSession.updateMany({ where: { id: sessionId, userId: user.id, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: "user_revoked" } });
  redirect(`/${localeOf(lang)}/cabinet/settings`);
}

/** «Выйти со всех устройств» (ТЗ 3.2) — включая текущее. */
export async function endAllSessionsAction(lang: string) {
  const locale = localeOf(lang);
  const user = await requireUser(locale);
  await prisma.userSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date(), revokeReason: "logout_all" } });
  await endCurrentSession("logout_all");
  await writeAudit({ actorUserId: user.id, actorRole: "user", action: "auth.logout_all", entityType: "user", entityId: user.id, meta: await getRequestMeta() });
  redirect(`/${locale}/login`);
}

export async function logoutAction(lang: string) {
  const locale = localeOf(lang);
  const meta = await getRequestMeta();
  const auth = await endCurrentSession("logout");
  if (auth) await writeAudit({ actorUserId: auth.userId, actorRole: auth.role, action: "auth.logout", entityType: "user", entityId: auth.userId, meta });
  redirect(`/${locale}`);
}
