import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { refreshAccessToken } from "@/lib/auth/session";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "@/lib/auth/tokens";

/**
 * Продление access-токена по refresh-токену из httpOnly-cookie.
 * Вызывается из proxy.ts, когда access-токен истёк, и может вызываться клиентом.
 */
export async function POST() {
  const store = await cookies();
  const result = await refreshAccessToken(store.get(REFRESH_COOKIE)?.value);

  if (!result) {
    const response = NextResponse.json({ error: "invalid_session" }, { status: 401 });
    response.cookies.delete(ACCESS_COOKIE);
    response.cookies.delete(REFRESH_COOKIE);
    return response;
  }

  const response = NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(ACCESS_COOKIE, result.accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: result.maxAge,
  });
  return response;
}
