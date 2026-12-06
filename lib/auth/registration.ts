import "server-only";

import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Prisma } from "@/lib/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { isIdentifierBanned } from "@/lib/auth/banned";
import { cancelChallenge, CHALLENGE_MAX_ATTEMPTS, CHALLENGE_RESEND_COOLDOWN_SECONDS, issueChallenge, verifyChallenge } from "@/lib/auth/challenge";
import { parseEmail } from "@/lib/auth/identifier";
import { hashPassword, isValidPassword } from "@/lib/auth/password";
import { getRequestMeta, type RequestMeta } from "@/lib/auth/request";
import { issueSession } from "@/lib/auth/session";
import { GOOGLE_SIGNUP_COOKIE, REGISTRATION_COOKIE, signChallengeToken, verifyChallengeToken, verifyGoogleSignupToken } from "@/lib/auth/tokens";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { deliverMessage, maskDestination, type DeliveryChannel } from "@/lib/messaging";
import { prisma } from "@/lib/prisma";
import { getSettingNumber } from "@/lib/settings";

/**
 * Регистрация пользователя (ТЗ 3.2, решение заказчика: только e-mail): анкета-минимум →
 * 6-значный код на почту → аккаунт активен, вход в личный кабинет.
 *
 * Аккаунт создаётся сразу со статусом pending_verification: код привязан к нему.
 * Пока e-mail не подтверждён, повторная регистрация на тот же адрес перезаписывает
 * черновик — так нельзя «занять» чужую почту, не получив на неё код.
 */

export type RegisterError =
  | "invalid"
  | "first_name"
  | "gender"
  | "birth_date"
  | "too_young"
  | "email"
  | "password"
  | "mismatch"
  | "checkboxes"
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
const KEPT_FIELDS = ["firstName", "genderId", "dateOfBirth", "email", "language", "adult", "muslim", "consent"] as const;
export type RegisterValues = Partial<Record<(typeof KEPT_FIELDS)[number], string>>;

export type RegisterState = {
  step: "form" | "code";
  error?: RegisterError;
  errorParams?: Record<string, number>;
  values?: RegisterValues;
  /** Куда ушёл код, в замаскированном виде */
  destination?: string;
  resendAt?: number;
  notice?: "resent";
};

const CODE_TTL_SECONDS = 10 * 60;
/** С одного IP — не больше 10 регистраций в час (защита от рассылки кодов на чужие адреса) */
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
async function sendRegistrationCode(userId: string, to: string, lang: Locale, meta: RequestMeta): Promise<RegisterState | null> {
  const channel: DeliveryChannel = "email";
  const issued = await issueChallenge(userId, "registration", meta, { channel, ttlSeconds: CODE_TTL_SECONDS });
  if (!issued.ok) {
    return issued.reason === "cooldown"
      ? { step: "code", error: "cooldown", errorParams: { seconds: issued.retryAfterSeconds }, resendAt: Date.now() + issued.retryAfterSeconds * 1000 }
      : { step: "form", error: "too_many" };
  }

  const dict = await getDictionary(lang);
  const t = dict.register.message;
  const sent = await deliverMessage({
    channel,
    to,
    subject: t.subject,
    text: t.code.replace("{code}", issued.code),
    email: { lang, title: t.title, intro: [t.intro], code: issued.code, note: t.note, footer: dict.email },
  });
  if (!sent) {
    await cancelChallenge(issued.challengeId);
    return { step: "form", error: "delivery_failed" };
  }

  const token = await signChallengeToken({ challengeId: issued.challengeId, userId }, CODE_TTL_SECONDS);
  (await cookies()).set(REGISTRATION_COOKIE, token, regCookie);
  return null;
}

type Basics = { firstName: string; genderId: number; dateOfBirth: string; language: Locale };
type Invalid = { error: RegisterError; errorParams?: Record<string, number> };

/** Имя, пол, дата рождения, язык и три согласия — общие для регистрации по e-mail и через Google. */
async function readBasics(fd: FormData, lang: Locale): Promise<Basics | Invalid> {
  const raw = (key: string) => String(fd.get(key) ?? "").trim();
  const firstName = raw("firstName").replace(/\s+/g, " ");
  const genderId = Number(raw("genderId"));
  const dateOfBirth = raw("dateOfBirth");
  const language = hasLocale(raw("language")) ? (raw("language") as Locale) : lang;

  if (!NAME_RE.test(firstName)) return { error: "first_name" };
  if (genderId !== 1 && genderId !== 2) return { error: "gender" };
  if (!isRealDate(dateOfBirth) || ageOn(dateOfBirth) > 100) return { error: "birth_date" };
  const minimumAge = (await getSettingNumber("minimum_age")) ?? 18;
  if (ageOn(dateOfBirth) < minimumAge) return { error: "too_young", errorParams: { age: minimumAge } };
  if (!fd.get("adult") || !fd.get("muslim") || !fd.get("consent")) return { error: "checkboxes" };
  return { firstName, genderId, dateOfBirth, language };
}

/**
 * Аккаунт с анкетой-минимумом, ролью «пользователь» и согласиями. Неподтверждённый
 * черновик на тот же e-mail перезаписывается. verified — e-mail уже подтверждён (Google):
 * аккаунт сразу активен.
 */
async function saveAccount(input: { draftId?: string; email: string; passwordHash: string; basics: Basics; verified: boolean; meta: RequestMeta }) {
  const { basics, meta } = input;
  const [userRole, documents] = await Promise.all([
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
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const data = {
      email: input.email,
      passwordHash: input.passwordHash,
      dateOfBirth: new Date(`${basics.dateOfBirth}T00:00:00Z`),
      preferredLanguageCode: basics.language,
      ...(input.verified ? { status: "active" as const, emailVerifiedAt: now, lastLoginAt: now } : { status: "pending_verification" as const }),
    };
    const user = input.draftId
      ? await tx.user.update({ where: { id: input.draftId, status: "pending_verification" }, data, select: { id: true } })
      : await tx.user.create({ data, select: { id: true } });

    const profile = { firstName: basics.firstName, genderId: basics.genderId };
    await tx.profile.upsert({ where: { userId: user.id }, create: { userId: user.id, ...profile }, update: profile });
    const hasRole = await tx.userRole.findFirst({ where: { userId: user.id, roleId: userRole.id, revokedAt: null }, select: { id: true } });
    if (!hasRole) await tx.userRole.create({ data: { userId: user.id, roleId: userRole.id } });
    // Повторная попытка регистрации (черновик) не дублирует уже данные согласия
    const given = await tx.userConsent.findMany({ where: { userId: user.id, documentId: { in: latest.map((d) => d.id) }, revokedAt: null }, select: { documentId: true } });
    const missing = latest.filter((doc) => !given.some((g) => g.documentId === doc.id));
    await tx.userConsent.createMany({
      data: missing.map((doc) => ({ userId: user.id, documentId: doc.id, ipAddress: meta.ipAddress, userAgent: meta.userAgent })),
    });
    return user.id;
  });
}

const isUniqueViolation = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && (error.code === "P2002" || error.code === "P2025");

async function submitForm(lang: Locale, fd: FormData): Promise<RegisterState> {
  const raw = (key: string) => String(fd.get(key) ?? "").trim();
  const values: RegisterValues = Object.fromEntries(KEPT_FIELDS.map((k) => [k, raw(k)]));
  const fail = (error: RegisterError, errorParams?: Record<string, number>): RegisterState => ({ step: "form", error, errorParams, values });

  const basics = await readBasics(fd, lang);
  const email = parseEmail(raw("email"));
  const password = String(fd.get("password") ?? "");
  if ("error" in basics && basics.error !== "checkboxes") return fail(basics.error, basics.errorParams);
  if (!email) return fail("email");
  if (!isValidPassword(password)) return fail("password");
  if (password !== String(fd.get("password2") ?? "")) return fail("mismatch");
  if ("error" in basics) return fail(basics.error);

  const meta = await getRequestMeta();
  if (await isIpLimited(meta.ipAddress)) return fail("rate_limited");
  if (await isIdentifierBanned(null, email)) return fail("blocked");

  const draft = await prisma.user.findUnique({ where: { email }, select: { id: true, status: true } });
  // Один e-mail — один аккаунт. Неподтверждённый черновик можно перезаписать.
  if (draft && draft.status !== "pending_verification") return fail("email_taken");

  let userId: string;
  try {
    userId = await saveAccount({ draftId: draft?.id, email, passwordHash: await hashPassword(password), basics, verified: false, meta });
  } catch (error) {
    // Параллельная регистрация на тот же e-mail
    if (isUniqueViolation(error)) return fail("email_taken");
    throw error;
  }

  await prisma.rateLimitEvent.create({ data: { userId, ipAddress: meta.ipAddress, actionType: "registration" } });

  const failure = await sendRegistrationCode(userId, email, lang, meta);
  if (failure) return { ...failure, step: "form", resendAt: undefined, values };
  return { step: "code", values, destination: maskDestination("email", email), resendAt: Date.now() + CHALLENGE_RESEND_COOLDOWN_SECONDS * 1000 };
}

// ---------------------------------------------------------------------------
// Регистрация через Google: e-mail уже подтверждён Google, пароль не нужен
// (его можно задать позже через «Забыли пароль?»)
// ---------------------------------------------------------------------------

export async function completeGoogleRegistration(lang: string, _prev: RegisterState, fd: FormData): Promise<RegisterState> {
  if (!hasLocale(lang)) return { step: "form", error: "invalid" };
  const raw = (key: string) => String(fd.get(key) ?? "").trim();
  const values: RegisterValues = Object.fromEntries(KEPT_FIELDS.map((k) => [k, raw(k)]));
  const store = await cookies();
  const google = await verifyGoogleSignupToken(store.get(GOOGLE_SIGNUP_COOKIE)?.value);
  const fail = (error: RegisterError, errorParams?: Record<string, number>): RegisterState => ({ step: "form", error, errorParams, values });
  if (!google) return fail("session_expired");

  const basics = await readBasics(fd, lang);
  if ("error" in basics) return fail(basics.error, basics.errorParams);

  const meta = await getRequestMeta();
  if (await isIdentifierBanned(null, google.email)) return fail("blocked");
  const existing = await prisma.user.findUnique({ where: { email: google.email }, select: { id: true, status: true } });
  if (existing && existing.status !== "pending_verification") return fail("email_taken");

  let userId: string;
  try {
    // Случайный пароль, которого никто не знает: вход — через Google или после «Забыли пароль?»
    const passwordHash = await hashPassword(randomBytes(32).toString("base64url"));
    userId = await saveAccount({ draftId: existing?.id, email: google.email, passwordHash, basics, verified: true, meta });
  } catch (error) {
    if (isUniqueViolation(error)) return fail("email_taken");
    throw error;
  }

  store.delete(GOOGLE_SIGNUP_COOKIE);
  await issueSession(userId, "user", meta);
  await writeAudit({ actorUserId: userId, actorRole: "user", action: "auth.registered", entityType: "user", entityId: userId, newValues: { channel: "google" }, meta });
  redirect(`/${basics.language}/cabinet`);
}

async function submitCode(lang: Locale, fd: FormData, prev: RegisterState): Promise<RegisterState> {
  const store = await cookies();
  const challenge = await verifyChallengeToken(store.get(REGISTRATION_COOKIE)?.value);
  const keep = { values: prev.values, destination: prev.destination };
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

  const now = new Date();
  const user = await prisma.user.update({
    where: { id: challenge.userId, status: "pending_verification" },
    data: {
      status: "active",
      lastLoginAt: now,
      emailVerifiedAt: now,
    },
    select: { id: true, preferredLanguageCode: true },
  }).catch(() => null);
  store.delete(REGISTRATION_COOKIE);
  // Аккаунт уже подтверждён (повторная отправка формы) или удалён
  if (!user) return { step: "form", error: "session_expired", values: prev.values };

  const meta = await getRequestMeta();
  await issueSession(user.id, "user", meta);
  await writeAudit({ actorUserId: user.id, actorRole: "user", action: "auth.registered", entityType: "user", entityId: user.id, newValues: { channel: "email" }, meta });
  // Кабинет открывается на языке, выбранном при регистрации
  redirect(`/${hasLocale(user.preferredLanguageCode) ? user.preferredLanguageCode : lang}/cabinet`);
}

async function resendCode(lang: Locale, prev: RegisterState): Promise<RegisterState> {
  const challenge = await verifyChallengeToken((await cookies()).get(REGISTRATION_COOKIE)?.value);
  if (!challenge) return { step: "form", error: "session_expired", values: prev.values };

  const user = await prisma.user.findUnique({ where: { id: challenge.userId }, select: { email: true, status: true } });
  if (!user?.email || user.status !== "pending_verification") return { step: "form", error: "session_expired", values: prev.values };

  const failure = await sendRegistrationCode(challenge.userId, user.email, lang, await getRequestMeta());
  const keep = { values: prev.values, destination: maskDestination("email", user.email) };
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
