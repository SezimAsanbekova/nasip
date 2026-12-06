import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { fetchGoogleProfile, GOOGLE_SIGNUP_TTL_SECONDS, googleConfig, signInWithGoogle, type GoogleError } from "@/lib/auth/google";
import { getRequestMeta } from "@/lib/auth/request";
import { GOOGLE_SIGNUP_COOKIE, GOOGLE_STATE_COOKIE, signGoogleSignupToken, verifyGoogleState } from "@/lib/auth/tokens";

/** Возврат с Google: проверяем state, получаем почту, входим или ведём на «Почти готово». */
export async function GET(request: NextRequest) {
  const store = await cookies();
  const saved = await verifyGoogleState(store.get(GOOGLE_STATE_COOKIE)?.value);
  store.delete({ name: GOOGLE_STATE_COOKIE, path: "/api/auth/google" });

  const lang = saved?.lang === "kg" ? "kg" : "ru";
  const go = (path: string) => NextResponse.redirect(new URL(path, request.nextUrl.origin));
  const fail = (error: GoogleError) => go(`/${lang}/login?google=${error}`);

  const params = request.nextUrl.searchParams;
  if (params.get("error")) return fail("cancelled"); // человек закрыл окно Google или отказался
  const config = googleConfig();
  if (!config) return fail("unavailable");
  const code = params.get("code");
  // state защищает от подделки: ответ должен прийти на тот же запрос, что начали мы
  if (!saved || !code || params.get("state") !== saved.state) return fail("failed");

  const profile = await fetchGoogleProfile(config, code, saved.verifier);
  if (profile === "unverified") return fail("unverified");
  if (!profile) return fail("failed");

  const outcome = await signInWithGoogle(profile, await getRequestMeta());
  if (outcome.kind === "error") return fail(outcome.error);
  if (outcome.kind === "signed_in") return go(`/${outcome.lang}/cabinet`);

  store.set(GOOGLE_SIGNUP_COOKIE, await signGoogleSignupToken(outcome.profile, GOOGLE_SIGNUP_TTL_SECONDS), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: GOOGLE_SIGNUP_TTL_SECONDS,
  });
  return go(`/${lang}/register/google`);
}
