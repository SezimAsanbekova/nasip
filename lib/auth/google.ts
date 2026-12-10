import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { writeAudit } from "@/lib/audit";
import { isIdentifierBanned } from "@/lib/auth/banned";
import { parseEmail } from "@/lib/auth/identifier";
import type { RequestMeta } from "@/lib/auth/request";
import { issueSession, resolveAuthRole } from "@/lib/auth/session";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";

/**
 * Вход и регистрация через Google (OAuth 2.0 + PKCE, без библиотек).
 * Ключи — GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET в .env; адрес возврата —
 * {NEXT_PUBLIC_APP_URL}/api/auth/google/callback (его же указывают в Google Cloud).
 *
 * Аккаунт связывается по e-mail: Google подтвердил, что почта принадлежит человеку.
 * Только для пользователей — сотрудники входят по паролю.
 */

export type GoogleError = "unavailable" | "cancelled" | "failed" | "unverified" | "staff" | "blocked";

export const GOOGLE_STATE_TTL_SECONDS = 10 * 60;
export const GOOGLE_SIGNUP_TTL_SECONDS = 30 * 60;

export function googleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "");
  if (!clientId || !clientSecret || !appUrl) return null;
  return { clientId, clientSecret, redirectUri: `${appUrl}/api/auth/google/callback` };
}

export const safeLang = (value: string | null | undefined): Locale => (value && hasLocale(value) ? value : "ru");

/** Ссылка на экран выбора аккаунта Google + state и PKCE-ключ, которые запомним в cookie. */
export function googleAuthUrl(config: NonNullable<ReturnType<typeof googleConfig>>) {
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return { url: url.toString(), state, verifier };
}

type GoogleProfile = { email: string; name: string };

/** Код от Google → токен → почта и имя. Ответы идут напрямую от Google по HTTPS. */
export async function fetchGoogleProfile(config: NonNullable<ReturnType<typeof googleConfig>>, code: string, verifier: string): Promise<GoogleProfile | "unverified" | null> {
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!tokenResponse.ok) {
      console.error(`[google] token exchange failed: ${tokenResponse.status} ${(await tokenResponse.text()).slice(0, 200)}`);
      return null;
    }
    const { access_token: accessToken } = (await tokenResponse.json()) as { access_token?: string };
    if (!accessToken) return null;

    const infoResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!infoResponse.ok) return null;
    const info = (await infoResponse.json()) as { email?: string; email_verified?: boolean; given_name?: string; name?: string };
    const email = parseEmail(info.email ?? "");
    if (!email) return null;
    if (info.email_verified !== true) return "unverified";
    return { email, name: (info.given_name ?? info.name ?? "").trim().slice(0, 50) };
  } catch (error) {
    console.error("[google] request failed", error instanceof Error ? error.message : error);
    return null;
  }
}

export type GoogleOutcome =
  | { kind: "signed_in"; lang: Locale }
  | { kind: "signup"; profile: GoogleProfile }
  | { kind: "error"; error: GoogleError };

/** Есть аккаунт — входим; нет (или незавершённый черновик) — на форму «Почти готово». */
export async function signInWithGoogle(profile: GoogleProfile, meta: RequestMeta): Promise<GoogleOutcome> {
  const user = await prisma.user.findUnique({
    where: { email: profile.email },
    select: { id: true, status: true, emailVerifiedAt: true, preferredLanguageCode: true },
  });

  if (!user || user.status === "pending_verification") {
    if (await isIdentifierBanned(null, profile.email)) return { kind: "error", error: "blocked" };
    return { kind: "signup", profile };
  }
  if ((await resolveAuthRole(user.id)) !== "user") return { kind: "error", error: "staff" };
  // Заблокированный пользователь входит в кабинет и видит статус блокировки (ТЗ 3.11)
  const blocked = user.status === "suspended" || user.status === "banned" || user.status === "deletion_pending";
  if (user.status !== "active" && !blocked) return { kind: "error", error: "blocked" };

  await issueSession(user.id, "user", meta);
  const now = new Date();
  // Google подтвердил почту — отметим, если раньше не была подтверждена
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: now, ...(user.emailVerifiedAt ? {} : { emailVerifiedAt: now }) } });
  await writeAudit({ actorUserId: user.id, actorRole: "user", action: "auth.login", entityType: "user", entityId: user.id, newValues: { method: "google" }, meta });
  return { kind: "signed_in", lang: safeLang(user.preferredLanguageCode) };
}
