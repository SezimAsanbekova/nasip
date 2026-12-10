import "server-only";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { writeAudit } from "@/lib/audit";
import { cancelChallenge, CHALLENGE_RESEND_COOLDOWN_SECONDS, issueChallenge, verifyChallenge } from "@/lib/auth/challenge";
import { parseIdentifier } from "@/lib/auth/identifier";
import { hashPassword, isValidPassword } from "@/lib/auth/password";
import { getRequestMeta } from "@/lib/auth/request";
import { resolveAuthRole } from "@/lib/auth/session";
import { PASSWORD_RESET_COOKIE, signChallengeToken, verifyChallengeToken } from "@/lib/auth/tokens";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { withoutBrand } from "@/lib/email/template";
import { deliverMessage, type DeliveryChannel } from "@/lib/messaging";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notifications/notify";

/**
 * Восстановление пароля (ТЗ 3.3). Ответ всегда одинаковый — «если аккаунт
 * существует, мы отправили код»: шаг ввода кода показывается и для
 * несуществующего номера (с фиктивным challenge), чтобы не раскрывать базу.
 * Код: 6 цифр, 15 минут, не больше 3 запросов в час, 5 попыток ввода.
 * Сотрудники так пароль не сбрасывают: модератору новый код выдаёт администратор.
 */

export type ResetError = "invalid" | "login" | "code_format" | "invalid_code" | "code_exhausted" | "password" | "mismatch" | "session_expired";

export type ResetState = {
  step: "request" | "code" | "done";
  error?: ResetError;
  login?: string;
  resendAt?: number;
  notice?: "resent";
};

const CODE_TTL_SECONDS = 15 * 60;

const resetCookie = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/",
  maxAge: CODE_TTL_SECONDS,
} as const;

type Target = { userId: string; channel: DeliveryChannel; to: string };

/** Кому можно сбросить пароль по коду: активный аккаунт пользователя (не сотрудника). */
async function findTarget(identifier: { email: string } | { phone: string }): Promise<Target | null> {
  const user = await prisma.user.findUnique({ where: identifier, select: { id: true, status: true, phone: true, email: true } });
  if (!user || user.status !== "active" || (await resolveAuthRole(user.id)) !== "user") return null;
  // Код уходит на почту; SMS — только старым аккаунтам без e-mail
  if (user.email) return { userId: user.id, channel: "email", to: user.email };
  return user.phone ? { userId: user.id, channel: "sms", to: user.phone } : null;
}

/** Отправить код. Неудачи (лимит, сбой доставки) наружу не показываем — ответ нейтральный. */
async function sendResetCode(target: Target, lang: Locale) {
  const issued = await issueChallenge(target.userId, "password_reset", await getRequestMeta(), {
    channel: target.channel,
    ttlSeconds: CODE_TTL_SECONDS,
    maxPerWindow: 3,
    windowMinutes: 60,
  });
  if (!issued.ok) return null;
  const dict = await getDictionary(lang);
  const t = dict.forgot.message;
  const sent = await deliverMessage({
    channel: target.channel,
    to: target.to,
    subject: t.subject,
    text: t.code.replace("{code}", issued.code),
    email: { lang, title: t.title, intro: [t.intro], code: issued.code, note: t.note, footer: dict.email },
  });
  if (!sent) {
    await cancelChallenge(issued.challengeId);
    return null;
  }
  return issued.challengeId;
}

async function setTokenCookie(challengeId: string, userId: string) {
  const token = await signChallengeToken({ challengeId, userId }, CODE_TTL_SECONDS);
  (await cookies()).set(PASSWORD_RESET_COOKIE, token, resetCookie);
}

async function requestCode(lang: Locale, fd: FormData): Promise<ResetState> {
  const login = String(fd.get("login") ?? "").trim();
  const identifier = parseIdentifier(login);
  if (!identifier) return { step: "request", error: "login", login };

  const target = await findTarget(identifier);
  const challengeId = target ? await sendResetCode(target, lang) : null;
  // Нет аккаунта или код не ушёл — фиктивный шаг, неотличимый снаружи
  await setTokenCookie(challengeId ?? randomUUID(), target?.userId ?? randomUUID());
  return { step: "code", login, resendAt: Date.now() + CHALLENGE_RESEND_COOLDOWN_SECONDS * 1000 };
}

async function resendCode(lang: Locale, prev: ResetState): Promise<ResetState> {
  const store = await cookies();
  const challenge = await verifyChallengeToken(store.get(PASSWORD_RESET_COOKIE)?.value);
  if (!challenge) return { step: "request", error: "session_expired", login: prev.login };

  const identifier = prev.login ? parseIdentifier(prev.login) : null;
  const target = identifier ? await findTarget(identifier) : null;
  if (target && target.userId === challenge.userId) {
    const challengeId = await sendResetCode(target, lang);
    if (challengeId) await setTokenCookie(challengeId, target.userId);
  }
  return { step: "code", notice: "resent", login: prev.login, resendAt: Date.now() + CHALLENGE_RESEND_COOLDOWN_SECONDS * 1000 };
}

async function confirmReset(lang: Locale, fd: FormData, prev: ResetState): Promise<ResetState> {
  const store = await cookies();
  const challenge = await verifyChallengeToken(store.get(PASSWORD_RESET_COOKIE)?.value);
  const stay = (error: ResetError): ResetState => ({ step: "code", error, login: prev.login, resendAt: prev.resendAt });
  if (!challenge) return { step: "request", error: "session_expired", login: prev.login };

  const code = String(fd.get("code") ?? "").replace(/\s/g, "");
  const password = String(fd.get("password") ?? "");
  if (!/^\d{6}$/.test(code)) return stay("code_format");
  if (!isValidPassword(password)) return stay("password");
  if (password !== String(fd.get("password2") ?? "")) return stay("mismatch");

  const result = await verifyChallenge(challenge.challengeId, challenge.userId, code);
  // Неверный и истёкший код — один ответ: фиктивный challenge всегда «истёкший»
  if (result === "invalid" || result === "expired") return stay("invalid_code");
  if (result === "exhausted") {
    store.delete(PASSWORD_RESET_COOKIE);
    return { step: "request", error: "code_exhausted", login: prev.login };
  }

  const now = new Date();
  const passwordHash = await hashPassword(password);
  const user = await prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: challenge.userId },
      data: { passwordHash, passwordChangedAt: now },
      select: { id: true, phone: true, email: true },
    });
    // ТЗ 3.3: все старые сессии завершаются
    await tx.userSession.updateMany({ where: { userId: updated.id, revokedAt: null }, data: { revokedAt: now, revokeReason: "password_reset" } });
    await notify(tx, updated.id, "password_changed");
    return updated;
  });
  store.delete(PASSWORD_RESET_COOKIE);

  const verified = await prisma.authChallenge.findUnique({ where: { id: challenge.challengeId }, select: { channel: true } });
  const dict = await getDictionary(lang);
  const t = dict.forgot.message;
  const channel: DeliveryChannel = (verified?.channel === "email" || !user.phone) && user.email ? "email" : "sms";
  const to = channel === "email" ? user.email : user.phone;
  if (to) {
    await deliverMessage({ channel, to, subject: t.changedSubject, text: t.changed, email: { lang, title: t.changedTitle, intro: [withoutBrand(t.changed)], footer: dict.email } });
  }
  await writeAudit({ actorUserId: user.id, actorRole: "user", action: "auth.password_reset", entityType: "user", entityId: user.id, meta: await getRequestMeta() });
  return { step: "done" };
}

export async function runPasswordReset(lang: string, prev: ResetState, fd: FormData): Promise<ResetState> {
  if (!hasLocale(lang)) return { step: "request", error: "invalid" };
  switch (fd.get("intent")) {
    case "request":
      return requestCode(lang, fd);
    case "resend":
      return resendCode(lang, prev);
    case "confirm":
      return confirmReset(lang, fd, prev);
    case "back":
      (await cookies()).delete(PASSWORD_RESET_COOKIE);
      return { step: "request", login: prev.login };
    default:
      return { step: "request", error: "invalid" };
  }
}
