import "server-only";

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
import { parseIdentifier } from "@/lib/auth/identifier";
import { verifyPassword } from "@/lib/auth/password";
import { isLoginLocked, recordLoginFailure } from "@/lib/auth/rate-limit";
import { getRequestMeta, type RequestMeta } from "@/lib/auth/request";
import { endCurrentSession, issueSession, resolveAuthRole } from "@/lib/auth/session";
import { ADMIN_CHALLENGE_COOKIE, STAFF_CHALLENGE_COOKIE, signChallengeToken, verifyChallengeToken, type AuthRole } from "@/lib/auth/tokens";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { prisma } from "@/lib/prisma";
import { getSettingString } from "@/lib/settings";
import { sendTelegramMessage } from "@/lib/telegram";

export { parseIdentifier };

/**
 * Вход. Админка (/admin/login) — пароль + код из Telegram.
 * Общий вход сайта (/login) — пользователи и модераторы по паролю
 * (модератор задаёт его сам по коду приглашения).
 */

export type LoginError =
  | "invalid_input"
  | "not_verified"
  | "blocked"
  | "blocked_forever"
  | "blocked_plain"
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

export type LoginState = {
  step: "credentials" | "code";
  error?: LoginError;
  /** Подстановки в текст ошибки: {seconds}, {attempts}, {date}, {reason} */
  errorParams?: Record<string, string | number>;
  notice?: "resent";
  /** Когда можно запросить код повторно (ms since epoch) */
  resendAt?: number;
  email?: string;
};

/**
 * Где входят: admin — /admin/login, только администратор (вход не меняется);
 * site — общий вход сайта (/login): пользователи и модераторы (ТЗ 3.2: телефон или e-mail).
 */
export type LoginAudience = "admin" | "site";

const AUDIENCE = {
  admin: { cookie: ADMIN_CHALLENGE_COOKIE, home: "admin", action: "auth.admin_login" },
  site: { cookie: STAFF_CHALLENGE_COOKIE, home: "moderator", action: "auth.moderator_login" }, // код не нужен
} as const;

/** Кого пускает этот вход: администратор — только через админку. */
const allowedRole = (audience: LoginAudience, role: AuthRole) => (audience === "admin" ? role === "admin" : role !== "admin");

/** Куда после входа: панель сотрудника или личный кабинет. */
const homeFor = (audience: LoginAudience, role: AuthRole) => (audience === "site" && role === "user" ? "cabinet" : AUDIENCE[audience].home);

const challengeCookie = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/",
  maxAge: CHALLENGE_TTL_SECONDS,
} as const;

async function findCandidate(identifier: { email: string } | { phone: string }) {
  return prisma.user.findUnique({
    where: identifier,
    select: { id: true, passwordHash: true, status: true },
  });
}

/**
 * Куда слать код: администратору — на ADMIN_TELEGRAM_USER_ID из system_settings,
 * модератору — в его привязанный Telegram (telegram_accounts, задаёт администратор).
 */
async function telegramChatFor(userId: string): Promise<string | null> {
  if ((await resolveAuthRole(userId)) === "admin") return getSettingString("ADMIN_TELEGRAM_USER_ID");
  const account = await prisma.telegramAccount.findUnique({ where: { userId }, select: { telegramUserId: true, isActive: true } });
  return account?.isActive ? account.telegramUserId : null;
}

/** Новый код: создать challenge, отправить в Telegram, выдать cookie промежуточного шага. */
async function sendLoginCode(audience: LoginAudience, userId: string, lang: Locale, meta: RequestMeta): Promise<LoginState | null> {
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
  (await cookies()).set(AUDIENCE[audience].cookie, token, challengeCookie);
  return null;
}

async function submitCredentials(audience: LoginAudience, lang: Locale, formData: FormData): Promise<LoginState> {
  const login = String(formData.get("login") ?? formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const identifier = parseIdentifier(login);
  // Админка — только по e-mail (как и было)
  if (!identifier || (audience === "admin" && !("email" in identifier)) || !password || password.length > 256) {
    return { step: "credentials", error: "invalid_input", email: login };
  }

  const meta = await getRequestMeta();
  const user = await findCandidate(identifier);

  if (await isLoginLocked({ userId: user?.id, ipAddress: meta.ipAddress })) {
    await recordLoginFailure({ userId: user?.id, ipAddress: meta.ipAddress }, true);
    return { step: "credentials", error: "locked", email: login };
  }

  const passwordOk = await verifyPassword(user?.passwordHash ?? null, password);
  const role = user && passwordOk && user.status === "active" ? await resolveAuthRole(user.id) : null;
  // Пароль верный, но аккаунт заблокирован (ТЗ 3.11): пользователь входит в кабинет, где видит
  // причину и срок и может подать апелляцию. Сотруднику — только сообщение о блокировке.
  // Только после верного пароля: посторонний не узнает, заблокирован ли чужой аккаунт.
  if (audience === "site" && user && passwordOk && (user.status === "suspended" || user.status === "banned")) {
    if ((await resolveAuthRole(user.id)) === "user") await completeLogin(audience, user.id, "user", lang, meta, "password");
    return { ...(await blockedState(user.id, lang)), email: login };
  }
  // Запрошено удаление аккаунта: входит в кабинет, где можно отменить удаление (ТЗ 5.2)
  if (audience === "site" && user && passwordOk && user.status === "deletion_pending" && (await resolveAuthRole(user.id)) === "user") {
    await completeLogin(audience, user.id, "user", lang, meta, "password");
  }
  // Пароль верный, но телефон/e-mail так и не подтвердили — регистрацию нужно завершить заново
  if (audience === "site" && user && passwordOk && user.status === "pending_verification") {
    return { step: "credentials", error: "not_verified", email: login };
  }
  // Чужая роль, блокировка или неверный пароль — один и тот же ответ: не раскрываем, что есть в базе
  if (!user || !role || !allowedRole(audience, role)) {
    await recordLoginFailure({ userId: user?.id, ipAddress: meta.ipAddress });
    return { step: "credentials", error: "invalid_credentials", email: login };
  }

  // Общий вход — только пароль (модератор задал свой по коду приглашения)
  if (audience === "site") {
    await completeLogin(audience, user.id, role, lang, meta, "password");
  }

  const failure = await sendLoginCode(audience, user.id, lang, meta);
  // Без нового кода нет и cookie промежуточного шага — остаёмся на форме пароля
  if (failure) return { ...failure, step: "credentials", resendAt: undefined, email: login };
  return { step: "code", email: login, resendAt: Date.now() + CHALLENGE_RESEND_COOLDOWN_SECONDS * 1000 };
}

async function submitCode(audience: LoginAudience, lang: Locale, formData: FormData, email?: string): Promise<LoginState> {
  const store = await cookies();
  const { cookie } = AUDIENCE[audience];
  const challenge = await verifyChallengeToken(store.get(cookie)?.value);
  if (!challenge) return { step: "credentials", error: "session_expired", email };

  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { step: "code", error: "code_format", email };

  const meta = await getRequestMeta();
  const subject = { userId: challenge.userId, ipAddress: meta.ipAddress };
  if (await isLoginLocked(subject)) {
    await recordLoginFailure(subject, true);
    store.delete(cookie);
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
    store.delete(cookie);
    return { step: "credentials", error: result === "exhausted" ? "code_exhausted" : "code_expired", email };
  }

  // Пока ждали код, аккаунт могли заблокировать или снять роль
  const user = await prisma.user.findUnique({ where: { id: challenge.userId }, select: { status: true } });
  const role = await resolveAuthRole(challenge.userId);
  if (user?.status !== "active" || !allowedRole(audience, role)) {
    store.delete(cookie);
    return { step: "credentials", error: "invalid_credentials", email };
  }

  store.delete(cookie);
  await completeLogin(audience, challenge.userId, role, lang, meta, "password+telegram_otp");
  return { step: "credentials" };
}

/** Текст для заблокированного аккаунта: действующая блокировка, её срок и причина. */
async function blockedState(userId: string, lang: Locale): Promise<LoginState> {
  const now = new Date();
  const ban = await prisma.userSanction.findFirst({
    where: { userId, type: { in: ["temporary_ban", "permanent_ban"] }, revokedAt: null, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
    orderBy: { startsAt: "desc" },
    select: { reason: true, endsAt: true },
  });
  if (!ban) return { step: "credentials", error: "blocked_plain" };
  if (!ban.endsAt) return { step: "credentials", error: "blocked_forever", errorParams: { reason: ban.reason } };
  const date = new Intl.DateTimeFormat(htmlLang[lang], { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Bishkek" }).format(ban.endsAt);
  return { step: "credentials", error: "blocked", errorParams: { date, reason: ban.reason } };
}

/** Успешный вход: сессия, отметка времени, журнал — и в свою панель. */
async function completeLogin(audience: LoginAudience, userId: string, role: AuthRole, lang: Locale, meta: RequestMeta, method: string): Promise<never> {
  await issueSession(userId, role, meta);
  const user = await prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() }, select: { preferredLanguageCode: true } });
  const action = role === "user" ? "auth.login" : AUDIENCE[audience].action;
  await writeAudit({ actorUserId: userId, actorRole: role, action, entityType: "user", entityId: userId, newValues: { method }, meta });
  // Пользователь попадает в кабинет на языке, выбранном в настройках
  const target = role === "user" && hasLocale(user.preferredLanguageCode) ? user.preferredLanguageCode : lang;
  redirect(`/${target}/${homeFor(audience, role)}`);
}

async function resendCode(audience: LoginAudience, lang: Locale, email?: string): Promise<LoginState> {
  const challenge = await verifyChallengeToken((await cookies()).get(AUDIENCE[audience].cookie)?.value);
  if (!challenge) return { step: "credentials", error: "session_expired", email };

  const failure = await sendLoginCode(audience, challenge.userId, lang, await getRequestMeta());
  if (failure) return { ...failure, email };
  return { step: "code", notice: "resent", email, resendAt: Date.now() + CHALLENGE_RESEND_COOLDOWN_SECONDS * 1000 };
}

/** Единая точка входа формы: шаг определяется полем intent. */
export async function runLogin(audience: LoginAudience, lang: string, prev: LoginState, formData: FormData): Promise<LoginState> {
  if (!hasLocale(lang)) return { step: "credentials", error: "invalid_input" };

  switch (formData.get("intent")) {
    case "credentials":
      return submitCredentials(audience, lang, formData);
    case "code":
      return submitCode(audience, lang, formData, prev.email);
    case "resend":
      return resendCode(audience, lang, prev.email);
    case "back":
      (await cookies()).delete(AUDIENCE[audience].cookie);
      return { step: "credentials", email: prev.email };
    default:
      return { step: "credentials", error: "invalid_input" };
  }
}

/** Выход: сессия отзывается; сотрудник — на свою страницу входа, пользователь — на главную. */
export async function runLogout(lang: string) {
  const meta = await getRequestMeta();
  const auth = await endCurrentSession("logout");
  if (auth) {
    await writeAudit({ actorUserId: auth.userId, actorRole: auth.role, action: "auth.logout", entityType: "user", entityId: auth.userId, meta });
  }
  const locale = hasLocale(lang) ? lang : "ru";
  redirect(auth?.role === "moderator" ? `/${locale}/login` : auth?.role === "user" ? `/${locale}` : `/${locale}/admin/login`);
}
