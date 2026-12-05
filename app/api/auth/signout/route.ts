import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "@/lib/auth/tokens";

/**
 * Стирает cookie сессии и уводит на ?next (только относительный путь этого сайта).
 * Используется, когда токен ещё подписан верно, но сессия в БД уже недействительна.
 */
export function GET(request: NextRequest) {
  const next = request.nextUrl.searchParams.get("next") ?? "/";
  const safe = next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
  const response = NextResponse.redirect(new URL(safe, request.nextUrl.origin));
  response.cookies.delete(ACCESS_COOKIE);
  response.cookies.delete(REFRESH_COOKIE);
  return response;
}
