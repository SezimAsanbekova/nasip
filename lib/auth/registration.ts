import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Prisma } from "@/lib/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { isIdentifierBanned } from "@/lib/auth/banned";
import { cancelChallenge, CHALLENGE_MAX_ATTEMPTS, CHALLENGE_RESEND_COOLDOWN_SECONDS, issueChallenge, verifyChallenge } from "@/lib/auth/challenge";
import { parseEmail, parsePhone } from "@/lib/auth/identifier";
import { hashPassword, isValidPassword } from "@/lib/auth/password";
import { getRequestMeta, type RequestMeta } from "@/lib/auth/request";
import { issueSession } from "@/lib/auth/session";
import { REGISTRATION_COOKIE, signChallengeToken, verifyChallengeToken } from "@/lib/auth/tokens";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { deliverMessage, maskDestination, type DeliveryChannel } from "@/lib/messaging";
import { prisma } from "@/lib/prisma";
import { getSettingNumber } from "@/lib/settings";

/**
 * Регистрация пользователя (ТЗ 3.2): анкета-минимум → код на телефон (SMS) или
 * e-mail → аккаунт активен, вход в личный кабинет.
 *
 * Аккаунт создаётся сразу со статусом pending_verification: код привязан к нему.
 * Пока номер не подтверждён, повторная регистрация на тот же номер перезаписывает
 * черновик — так нельзя «занять» чужой номер, не получив на него код.
 */

export type RegisterError =
  | "invalid"
  | "first_name"
  | "gender"
  | "birth_date"
  | "too_young"
  | "phone"
  | "email"
  | "password"
  | "mismatch"
  | "checkboxes"
  | "channel_email"
  | "phone_taken"
  | "email_taken"
  | "blocked"
  | "rate_limited"
  | "delivery_failed"
  | "cooldown"
  | "too_many"
  | "code_format"
  | "invalid_code"
  | "code_expired"
  | "code_exhausted"
  | "session_expired";

/** Поля формы, которые возвращаем при ошибке (пароли — никогда). */
const KEPT_FIELDS = ["firstName", "genderId", "dateOfBirth", "phone", "email", "language", "channel", "adult", "muslim", "consent"] as const;
export type RegisterValues = Partial<Record<(typeof KEPT_FIELDS)[number], string>>;

export type RegisterState = {
  step: "form" | "code";
  error?: RegisterError;
  errorParams?: Record<string, number>;
  values?: RegisterValues;
  /** Куда ушёл код, в замаскированном виде */
  destination?: string;
  channel?: DeliveryChannel;
  resendAt?: number;
  notice?: "resent";
};

const CODE_TTL_SECONDS = 10 * 60;
/** С одного IP — не больше 10 регистраций в час (SMS стоят денег) */
const IP_LIMIT = 10;
const IP_WINDOW_MINUTES = 60;
const NAME_RE = /^[\p{L}][\p{L}\s'’-]{1,49}$/u;
const REQUIRED_CONSENTS = ["terms_of_service", "privacy_policy", "personal_data_processing"] as const;

const regCookie = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict",
  path: "/",
  maxAge: CODE_TTL_SECONDS,
} as const;

/** Полных лет на сегодня по времени Бишкека (ТЗ: сутки — UTC+6). */
function ageOn(dateOfBirth: string) {
  const [y, m, d] = dateOfBirth.split("-").map(Number);
  const today = new Date(Date.now() + 6 * 3600_000);
  let age = today.getUTCFullYear() - y;
  if (today.getUTCMonth() + 1 < m || (today.getUTCMonth() + 1 === m && today.getUTCDate() < d)) age -= 1;
  return age;
}

function isRealDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

async function isIpLimited(ipAddress: string | null) {
  if (!ipAddress) return false;
  const since = new Date(Date.now() - IP_WINDOW_MINUTES * 60_000);
  const count = await prisma.rateLimitEvent.count({ where: { ipAddress, actionType: "registration", occurredAt: { gte: since } } });
  return count >= IP_LIMIT;
}

/** Отправить код и выдать cookie шага «введите код». */
async function sendRegistrationCode(userId: string, channel: DeliveryChannel, to: string, lang: Locale, meta: RequestMeta): Promise<RegisterState | null> {
  const issued = await issueChallenge(userId, "registration", meta, { channel, ttlSeconds: CODE_TTL_SECONDS });
  if (!issued.ok) {
    return issued.reason === "cooldown"
      ? { step: "code", error: "cooldown", errorParams: { seconds: issued.retryAfterSeconds }, resendAt: Date.now() + issued.retryAfterSeconds * 1000 }
      : { step: "form", error: "too_many" };
  }

  const t = (await getDictionary(lang)).register.message;
  const sent = await deliverMessage({ channel, to, subject: t.subject, text: t.code.replace("{code}", issued.code) });
  if (!sent) {
    await cancelChallenge(issued.challengeId);
    return { step: "form", error: "delivery_failed" };
  }

  const token = await signChallengeToken({ challengeId: issued.challengeId, userId }, CODE_TTL_SECONDS);
  (await cookies()).set(REGISTRATION_COOKIE, token, regCookie);
  return null;
}

async function submitForm(lang: Locale, fd: FormData): Promise<RegisterState> {
  const raw = (key: string) => String(fd.get(key) ?? "").trim();
  const values: RegisterValues = Object.fromEntries(KEPT_FIELDS.map((k) => [k, raw(k)]));
  const fail = (error: RegisterError, errorParams?: Record<string, number>): RegisterState => ({ step: "form", error, errorParams, values });

  const firstName = raw("firstName").replace(/\s+/g, " ");
  const genderId = Number(raw("genderId"));
  const dateOfBirth = raw("dateOfBirth");
  const phone = parsePhone(raw("phone"));
  const email = raw("email") ? parseEmail(raw("email")) : null;
  const password = String(fd.get("password") ?? "");
  const language = hasLocale(raw("language")) ? (raw("language") as Locale) : lang;
  const channel: DeliveryChannel = raw("channel") === "email" ? "email" : "sms";

  if (!NAME_RE.test(firstName)) return fail("first_name");
  if (genderId !== 1 && genderId !== 2) return fail("gender");
  if (!isRealDate(dateOfBirth) || ageOn(dateOfBirth) > 100) return fail("birth_date");
  const minimumAge = (await getSettingNumber("minimum_age")) ?? 18;
  if (ageOn(dateOfBirth) < minimumAge) return fail("too_young", { age: minimumAge });
  if (!phone) return fail("phone");
  if (raw("email") && !email) return fail("email");
  if (channel === "email" && !email) return fail("channel_email");
  if (!isValidPassword(password)) return fail("password");
  if (password !== String(fd.get("password2") ?? "")) return fail("mismatch");
  if (!fd.get("adult") || !fd.get("muslim") || !fd.get("consent")) return fail("checkboxes");

  const meta = await getRequestMeta();
  if (await isIpLimited(meta.ipAddress)) return fail("rate_limited");
  if (await isIdentifierBanned(phone, email)) return fail("blocked");

  const byPhone = await prisma.user.findUnique({ where: { phone }, select: { id: true, status: true } });
  // Один номер — один аккаунт. Неподтверждённый черновик можно перезаписать.
  if (byPhone && byPhone.status !== "pending_verification") return fail("phone_taken");
  if (email) {
    const byEmail = await prisma.user.findUnique({ where: { email }, select: { id: true, status: true } });
    if (byEmail && byEmail.id !== byPhone?.id) {
      if (byEmail.status !== "pending_verification") return fail("email_taken");
      // E-mail висит на чужом неподтверждённом черновике — освобождаем
      await prisma.user.update({ where: { id: byEmail.id }, data: { email: null } });
    }
  }

  const [passwordHash, userRole, documents] = await Promise.all([
    hashPassword(password),
    prisma.role.findUnique({ where: { code: "user" }, select: { id: true } }),
    prisma.consentDocument.findMany({
      where: { consentType: { in: [...REQUIRED_CONSENTS] }, isRequired: true },
      orderBy: { publishedAt: "desc" },
      select: { id: true, consentType: true },
    }),
  ]);
  if (!userRole) throw new Error("Role 'user' is missing — run the seed");
  // Последняя опубликованная версия каждого документа
  const latest = REQUIRED_CONSENTS.map((type) => documents.find((d) => d.consentType === type)).filter((d) => d !== undefined);

  let userId: string;
  try {
    userId = await prisma.$transaction(async (tx) => {
      const data = { email, passwordHash, dateOfBirth: new Date(`${dateOfBirth}T00:00:00Z`), preferredLanguageCode: language, status: "pending_verification" as const };
      const user = byPhone
        ? await tx.user.update({ where: { id: byPhone.id }, data, select: { id: true } })
        : await tx.user.create({ data: { ...data, phone }, select: { id: true } });

      await tx.profile.upsert({
        where: { userId: user.id },
        create: { userId: user.id, firstName, genderId },
        update: { firstName, genderId },
      });
      const hasRole = await tx.userRole.findFirst({ where: { userId: user.id, roleId: userRole.id, revokedAt: null }, select: { id: true } });
      if (!hasRole) await tx.userRole.create({ data: { userId: user.id, roleId: userRole.id } });
      await tx.userConsent.createMany({
        data: latest.map((doc) => ({ userId: user.id, documentId: doc.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent })),
      });
      return user.id;
    });
  } catch (error) {
    // Параллельная регистрация на тот же номер или e-mail
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return fail(String(error.meta?.target ?? "").includes("email") ? "email_taken" : "phone_taken");
    }
    throw error;
  }

  await prisma.rateLimitEvent.create({ data: { userId, ipAddress: meta.ipAddress, actionType: "registration" } });

  const to = channel === "email" && email ? email : phone;
  const failure = await sendRegistrationCode(userId, channel, to, lang, meta);
  if (failure) return { ...failure, step: "form", resendAt: undefined, values };
  return { step: "code", values, channel, destination: maskDestination(channel, to), resendAt: Date.now() + CHALLENGE_RESEND_COOLDOWN_SECONDS * 1000 };
}

async function submitCode(lang: Locale, fd: FormData, prev: RegisterState): Promise<RegisterState> {
  const store = await cookies();
  const challenge = await verifyChallengeToken(store.get(REGISTRATION_COOKIE)?.value);
  const keep = { values: prev.values, destination: prev.destination, channel: prev.channel };
  if (!challenge) return { step: "form", error: "session_expired", values: prev.values };

  const code = String(fd.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { step: "code", error: "code_format", ...keep };

  const result = await verifyChallenge(challenge.challengeId, challenge.userId, code);
  if (result === "invalid") {
    const used = await prisma.authChallenge.findUnique({ where: { id: challenge.challengeId }, select: { attemptsCount: true } });
    return { step: "code", error: "invalid_code", errorParams: { attempts: Math.max(CHALLENGE_MAX_ATTEMPTS - (used?.attemptsCount ?? CHALLENGE_MAX_ATTEMPTS), 0) }, ...keep };
  }
  if (result !== "ok") {
    store.delete(REGISTRATION_COOKIE);
    return { step: "form", error: result === "exhausted" ? "code_exhausted" : "code_expired", values: prev.values };
  }

  const verified = await prisma.authChallenge.findUnique({ where: { id: challenge.challengeId }, select: { channel: true } });
  const now = new Date();
  const user = await prisma.user.update({
    where: { id: challenge.userId, status: "pending_verification" },
    data: {
      status: "active",
      lastLoginAt: now,
      ...(verified?.channel === "email" ? { emailVerifiedAt: now } : { phoneVerifiedAt: now }),
    },
    select: { id: true, preferredLanguageCode: true },
  }).catch(() => null);
  store.delete(REGISTRATION_COOKIE);
  // Аккаунт уже подтверждён (повторная отправка формы) или удалён
  if (!user) return { step: "form", error: "session_expired", values: prev.values };

  const meta = await getRequestMeta();
  await issueSession(user.id, "user", meta);
  await writeAudit({ actorUserId: user.id, actorRole: "user", action: "auth.registered", entityType: "user", entityId: user.id, newValues: { channel: verified?.channel ?? "sms" }, meta });
  // Кабинет открывается на языке, выбранном при регистрации
  redirect(`/${hasLocale(user.preferredLanguageCode) ? user.preferredLanguageCode : lang}/cabinet`);
}

async function resendCode(lang: Locale, prev: RegisterState): Promise<RegisterState> {
  const challenge = await verifyChallengeToken((await cookies()).get(REGISTRATION_COOKIE)?.value);
  if (!challenge) return { step: "form", error: "session_expired", values: prev.values };

  const [last, user] = await Promise.all([
    prisma.authChallenge.findUnique({ where: { id: challenge.challengeId }, select: { channel: true } }),
    prisma.user.findUnique({ where: { id: challenge.userId }, select: { phone: true, email: true, status: true } }),
  ]);
  if (!user || user.status !== "pending_verification") return { step: "form", error: "session_expired", values: prev.values };

  const channel: DeliveryChannel = last?.channel === "email" && user.email ? "email" : "sms";
  const to = channel === "email" && user.email ? user.email : user.phone;
  const failure = await sendRegistrationCode(challenge.userId, channel, to, lang, await getRequestMeta());
  const keep = { values: prev.values, destination: maskDestination(channel, to), channel };
  if (failure) return failure.step === "code" ? { ...failure, ...keep } : { ...failure, values: prev.values };
  return { step: "code", notice: "resent", ...keep, resendAt: Date.now() + CHALLENGE_RESEND_COOLDOWN_SECONDS * 1000 };
}

/** Единая точка входа формы регистрации: шаг — по полю intent. */
export async function runRegistration(lang: string, prev: RegisterState, fd: FormData): Promise<RegisterState> {
  if (!hasLocale(lang)) return { step: "form", error: "invalid" };
  switch (fd.get("intent")) {
    case "register":
      return submitForm(lang, fd);
    case "code":
      return submitCode(lang, fd, prev);
    case "resend":
      return resendCode(lang, prev);
    case "back":
      (await cookies()).delete(REGISTRATION_COOKIE);
      return { step: "form", values: prev.values };
    default:
      return { step: "form", error: "invalid" };
  }
}
