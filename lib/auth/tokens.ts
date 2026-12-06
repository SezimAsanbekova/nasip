/**
 * Подписанные токены (HS256). Без обращений к БД — модуль используется и в
 * proxy.ts (оптимистичная проверка), и на сервере.
 */
import { jwtVerify, SignJWT } from "jose";

/** Кто вошёл: определяет, какая часть сайта доступна. */
export type AuthRole = "admin" | "moderator" | "user";

export type AccessClaims = { userId: string; sessionId: string; role: AuthRole };
export type ChallengeClaims = { challengeId: string; userId: string };

export const ACCESS_COOKIE = "nasip_at";
export const REFRESH_COOKIE = "nasip_rt";
export const ADMIN_CHALLENGE_COOKIE = "nasip_admin_2fa";
export const STAFF_CHALLENGE_COOKIE = "nasip_2fa";
/** Регистрация: аккаунт создан, ждём код из SMS / письма. */
export const REGISTRATION_COOKIE = "nasip_reg";
/** Восстановление пароля: код отправлен (или притворяемся, что отправлен). */
export const PASSWORD_RESET_COOKIE = "nasip_reset";
/** Вход через Google: state и PKCE-ключ между уходом на Google и возвратом. */
export const GOOGLE_STATE_COOKIE = "nasip_g_state";
/** Google подтвердил e-mail, нового пользователя ждём на форме «Почти готово». */
export const GOOGLE_SIGNUP_COOKIE = "nasip_g_signup";
/** Страница открыта из панели модератора (/moderator → rewrite на /admin). Ставит только proxy. */
export const PANEL_HEADER = "x-nasip-panel";

/** Короткий access-токен (ТЗ 5.1): живёт 15 минут, дальше обновляется по refresh. */
export const ACCESS_TTL_SECONDS = 15 * 60;

const ISSUER = "nasip";

let cachedKey: Uint8Array | null = null;

function secretKey(): Uint8Array {
  if (cachedKey) return cachedKey;
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("AUTH_SECRET is not set or shorter than 32 characters");
  }
  cachedKey = new TextEncoder().encode(secret);
  return cachedKey;
}

async function sign(payload: Record<string, unknown>, audience: string, subject: string, ttlSeconds: number) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(audience)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(secretKey());
}

async function verify(token: string | undefined, audience: string) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      issuer: ISSUER,
      audience,
      algorithms: ["HS256"],
    });
    return payload;
  } catch {
    return null;
  }
}

export function signAccessToken({ userId, sessionId, role }: AccessClaims) {
  return sign({ sid: sessionId, role }, "access", userId, ACCESS_TTL_SECONDS);
}

export async function verifyAccessToken(token: string | undefined): Promise<AccessClaims | null> {
  const payload = await verify(token, "access");
  if (!payload?.sub || typeof payload.sid !== "string") return null;
  if (payload.role !== "admin" && payload.role !== "moderator" && payload.role !== "user") return null;
  return { userId: payload.sub, sessionId: payload.sid, role: payload.role };
}

/** Промежуточный шаг входа админа: пароль верный, ждём код из Telegram. */
export function signChallengeToken({ challengeId, userId }: ChallengeClaims, ttlSeconds: number) {
  return sign({ cid: challengeId }, "admin-2fa", userId, ttlSeconds);
}

export async function verifyChallengeToken(token: string | undefined): Promise<ChallengeClaims | null> {
  const payload = await verify(token, "admin-2fa");
  if (!payload?.sub || typeof payload.cid !== "string") return null;
  return { challengeId: payload.cid, userId: payload.sub };
}

export type GoogleStateClaims = { state: string; verifier: string; lang: string };

export function signGoogleState({ state, verifier, lang }: GoogleStateClaims, ttlSeconds: number) {
  return sign({ st: state, cv: verifier, lang }, "google-state", "google", ttlSeconds);
}

export async function verifyGoogleState(token: string | undefined): Promise<GoogleStateClaims | null> {
  const payload = await verify(token, "google-state");
  if (typeof payload?.st !== "string" || typeof payload.cv !== "string" || typeof payload.lang !== "string") return null;
  return { state: payload.st, verifier: payload.cv, lang: payload.lang };
}

export type GoogleSignupClaims = { email: string; name: string };

export function signGoogleSignupToken({ email, name }: GoogleSignupClaims, ttlSeconds: number) {
  return sign({ email, name }, "google-signup", email, ttlSeconds);
}

export async function verifyGoogleSignupToken(token: string | undefined): Promise<GoogleSignupClaims | null> {
  const payload = await verify(token, "google-signup");
  if (typeof payload?.email !== "string" || typeof payload.name !== "string") return null;
  return { email: payload.email, name: payload.name };
}
