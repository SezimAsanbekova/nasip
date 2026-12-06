import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { GOOGLE_STATE_TTL_SECONDS, googleAuthUrl, googleConfig, safeLang } from "@/lib/auth/google";
import { GOOGLE_STATE_COOKIE, signGoogleState } from "@/lib/auth/tokens";

/** Кнопка «Войти через Google»: запоминаем state и PKCE-ключ, уводим на Google. */
export async function GET(request: NextRequest) {
  const lang = safeLang(request.nextUrl.searchParams.get("lang"));
  const config = googleConfig();
  if (!config) return NextResponse.redirect(new URL(`/${lang}/login?google=unavailable`, request.nextUrl.origin));

  const { url, state, verifier } = googleAuthUrl(config);
  (await cookies()).set(GOOGLE_STATE_COOKIE, await signGoogleState({ state, verifier, lang }, GOOGLE_STATE_TTL_SECONDS), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    // lax: cookie должна вернуться при переходе с accounts.google.com обратно на сайт
    sameSite: "lax",
    path: "/api/auth/google",
    maxAge: GOOGLE_STATE_TTL_SECONDS,
  });
  return NextResponse.redirect(url);
}
