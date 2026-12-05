"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { writeAudit } from "@/lib/audit";
import {
  cancelChallenge,
  CHALLENGE_MAX_ATTEMPTS,
  CHALLENGE_RESEND_COOLDOWN_SECONDS,
  CHALLENGE_TTL_SECONDS,
  issueChallenge,
  verifyChallenge,
} from "@/lib/auth/challenge";
import { verifyPassword } from "@/lib/auth/password";
import { isLoginLocked, recordLoginFailure } from "@/lib/auth/rate-limit";
import { getRequestMeta, type RequestMeta } from "@/lib/auth/request";
import { endCurrentSession, issueSession, resolveAuthRole } from "@/lib/auth/session";
import { ADMIN_CHALLENGE_COOKIE, signChallengeToken, verifyChallengeToken } from "@/lib/auth/tokens";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { prisma } from "@/lib/prisma";
import { getSettingString } from "@/lib/settings";
import { sendTelegramMessage } from "@/lib/telegram";

export type AdminLoginError =
  | "invalid_input"
  | "invalid_credentials"
  | "locked"
  | "telegram_not_configured"
  | "telegram_not_linked"
  | "telegram_failed"
  | "cooldown"
  | "too_many"
  | "code_format"
  | "invalid_code"
  | "code_expired"
  | "code_exhausted"
  | "session_expired";

export type AdminLoginState = {
  step: "credentials" | "code";
  error?: AdminLoginError;
  /** Подстановки в текст ошибки: {seconds}, {attempts} */
  errorParams?: Record<string, number>;
  notice?: "resent";
  /** Когда можно запросить код повторно (ms since epoch) */
  resendAt?: number;
  email?: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const challengeCookie = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/",
  maxAge: CHALLENGE_TTL_SECONDS,
} as const;

async function findAdminCandidate(email: string) {
  return prisma.user.findUnique({
    where: { email },
    select: { id: true, passwordHash: true, status: true },
  });
}

/** Новый код: создать challenge, отправить в Telegram, выдать cookie промежуточного шага. */
/**
 * Куда слать код: администратору — на ADMIN_TELEGRAM_USER_ID из system_settings,
 * модератору — в его привязанный Telegram (telegram_accounts, задаёт администратор).
 */
async function telegramChatFor(userId: string): Promise<string | null> {
  if ((await resolveAuthRole(userId)) === "admin") return getSettingString("ADMIN_TELEGRAM_USER_ID");
  const account = await prisma.telegramAccount.findUnique({ where: { userId }, select: { telegramUserId: true, isActive: true } });
  return account?.isActive ? account.telegramUserId : null;
}

async function sendLoginCode(userId: string, lang: Locale, meta: RequestMeta): Promise<AdminLoginState | null> {
  const [botToken, chatId] = await Promise.all([getSettingString("ADMIN_TELEGRAM_BOT_TOKEN"), telegramChatFor(userId)]);
  if (!botToken) {
    console.error("[admin-login] ADMIN_TELEGRAM_BOT_TOKEN is empty in system_settings");
    return { step: "credentials", error: "telegram_not_configured" };
  }
  if (!chatId) return { step: "credentials", error: "telegram_not_linked" };

  const issued = await issueChallenge(userId, "admin_login", meta);
  if (!issued.ok) {
    return issued.reason === "cooldown"
      ? { step: "code", error: "cooldown", errorParams: { seconds: issued.retryAfterSeconds }, resendAt: Date.now() + issued.retryAfterSeconds * 1000 }
      : { step: "credentials", error: "too_many" };
  }

  const dict = await getDictionary(lang);
  const sent = await sendTelegramMessage(botToken, chatId, dict.admin.telegram.message.replace("{code}", issued.code));
  if (!sent) {
    await cancelChallenge(issued.challengeId);
    return { step: "credentials", error: "telegram_failed" };
  }

  const token = await signChallengeToken({ challengeId: issued.challengeId, userId }, CHALLENGE_TTL_SECONDS);
  (await cookies()).set(ADMIN_CHALLENGE_COOKIE, token, challengeCookie);
  return null;
}

async function submitCredentials(lang: Locale, formData: FormData): Promise<AdminLoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!EMAIL_RE.test(email) || email.length > 255 || !password || password.length > 256) {
    return { step: "credentials", error: "invalid_input", email };
  }

  const meta = await getRequestMeta();
  const user = await findAdminCandidate(email);

  if (await isLoginLocked({ userId: user?.id, ipAddress: meta.ipAddress })) {
    await recordLoginFailure({ userId: user?.id, ipAddress: meta.ipAddress }, true);
    return { step: "credentials", error: "locked", email };
  }

  const passwordOk = await verifyPassword(user?.passwordHash ?? null, password);
  // Не админ, заблокирован или неверный пароль — один и тот же ответ: не раскрываем, что есть в базе
  // Вход в панель — только для сотрудников (админ, модератор)
  const isStaff = user && passwordOk && user.status === "active" && (await resolveAuthRole(user.id)) !== "user";
  if (!user || !isStaff) {
    await recordLoginFailure({ userId: user?.id, ipAddress: meta.ipAddress });
    return { step: "credentials", error: "invalid_credentials", email };
  }

  const failure = await sendLoginCode(user.id, lang, meta);
  // Без нового кода нет и cookie промежуточного шага — остаёмся на форме пароля
  if (failure) return { ...failure, step: "credentials", resendAt: undefined, email };
  return { step: "code", email, resendAt: Date.now() + CHALLENGE_RESEND_COOLDOWN_SECONDS * 1000 };
}

async function submitCode(lang: Locale, formData: FormData, email?: string): Promise<AdminLoginState> {
  const store = await cookies();
  const challenge = await verifyChallengeToken(store.get(ADMIN_CHALLENGE_COOKIE)?.value);
  if (!challenge) return { step: "credentials", error: "session_expired", email };

  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { step: "code", error: "code_format", email };

  const meta = await getRequestMeta();
  const subject = { userId: challenge.userId, ipAddress: meta.ipAddress };
  if (await isLoginLocked(subject)) {
    await recordLoginFailure(subject, true);
    store.delete(ADMIN_CHALLENGE_COOKIE);
    return { step: "credentials", error: "locked", email };
  }

  const result = await verifyChallenge(challenge.challengeId, challenge.userId, code);
  if (result !== "ok") {
    if (result === "invalid" || result === "exhausted") await recordLoginFailure(subject);
    if (result === "invalid") {
      const used = await prisma.authChallenge.findUnique({
        where: { id: challenge.challengeId },
        select: { attemptsCount: true },
      });
      const attempts = Math.max(CHALLENGE_MAX_ATTEMPTS - (used?.attemptsCount ?? CHALLENGE_MAX_ATTEMPTS), 0);
      return { step: "code", error: "invalid_code", errorParams: { attempts }, email };
    }
    store.delete(ADMIN_CHALLENGE_COOKIE);
    return { step: "credentials", error: result === "exhausted" ? "code_exhausted" : "code_expired", email };
  }

  // Пока ждали код, аккаунт могли заблокировать или снять роль
  const user = await prisma.user.findUnique({ where: { id: challenge.userId }, select: { status: true } });
  const role = await resolveAuthRole(challenge.userId);
  if (user?.status !== "active" || role === "user") {
    store.delete(ADMIN_CHALLENGE_COOKIE);
    return { step: "credentials", error: "invalid_credentials", email };
  }

  await issueSession(challenge.userId, role, meta);
  await prisma.user.update({ where: { id: challenge.userId }, data: { lastLoginAt: new Date() } });
  await writeAudit({
    actorUserId: challenge.userId,
    actorRole: role,
    action: "auth.admin_login",
    entityType: "user",
    entityId: challenge.userId,
    newValues: { method: "password+telegram_otp" },
    meta,
  });
  store.delete(ADMIN_CHALLENGE_COOKIE);
  redirect(`/${lang}/admin`);
}

async function resendCode(lang: Locale, email?: string): Promise<AdminLoginState> {
  const challenge = await verifyChallengeToken((await cookies()).get(ADMIN_CHALLENGE_COOKIE)?.value);
  if (!challenge) return { step: "credentials", error: "session_expired", email };

  const failure = await sendLoginCode(challenge.userId, lang, await getRequestMeta());
  if (failure) return { ...failure, email };
  return { step: "code", notice: "resent", email, resendAt: Date.now() + CHALLENGE_RESEND_COOLDOWN_SECONDS * 1000 };
}

/** Единая точка входа формы: шаг определяется полем intent. */
export async function adminLoginAction(lang: string, prev: AdminLoginState, formData: FormData): Promise<AdminLoginState> {
  if (!hasLocale(lang)) return { step: "credentials", error: "invalid_input" };

  switch (formData.get("intent")) {
    case "credentials":
      return submitCredentials(lang, formData);
    case "code":
      return submitCode(lang, formData, prev.email);
    case "resend":
      return resendCode(lang, prev.email);
    case "back":
      (await cookies()).delete(ADMIN_CHALLENGE_COOKIE);
      return { step: "credentials", email: prev.email };
    default:
      return { step: "credentials", error: "invalid_input" };
  }
}

export async function adminLogoutAction(lang: string) {
  const meta = await getRequestMeta();
  const auth = await endCurrentSession("logout");
  if (auth) {
    await writeAudit({
      actorUserId: auth.userId,
      actorRole: auth.role,
      action: "auth.logout",
      entityType: "user",
      entityId: auth.userId,
      meta,
    });
  }
  redirect(`/${hasLocale(lang) ? lang : "ru"}/admin/login`);
}
