import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, ACCESS_TTL_SECONDS, REFRESH_COOKIE, verifyAccessToken, type AccessClaims } from "@/lib/auth/tokens";
import { defaultLocale, hasLocale, LOCALE_COOKIE, locales, type Locale } from "@/lib/i18n/config";

/** Выбор языка: явный выбор (cookie) → Accept-Language ('ky' → kg) → ru. */
function detectLocale(request: NextRequest): Locale {
  const fromCookie = request.cookies.get(LOCALE_COOKIE)?.value;
  if (fromCookie && hasLocale(fromCookie)) return fromCookie;

  const accept = request.headers.get("accept-language") ?? "";
  const preferred = accept
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { lang: tag.toLowerCase().split("-")[0], q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);

  for (const { lang } of preferred) {
    if (lang === "ky") return "kg";
    if (lang === "ru") return "ru";
  }
  return defaultLocale;
}

type AuthState = {
  claims: AccessClaims | null;
  /** Новый access-токен, выпущенный по refresh-токену */
  refreshedToken?: string;
  /** Refresh-токен отклонён — cookie нужно стереть */
  clear?: boolean;
};

/**
 * Оптимистичная проверка (без БД): подпись и срок access-токена.
 * Истёк — продлеваем через /api/auth/refresh, где сессия проверяется в БД.
 * Окончательная проверка прав — на сервере (requireAdmin и т.п.).
 */
async function resolveAuth(request: NextRequest): Promise<AuthState> {
  const claims = await verifyAccessToken(request.cookies.get(ACCESS_COOKIE)?.value);
  if (claims) return { claims };

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return { claims: null };

  try {
    const response = await fetch(new URL("/api/auth/refresh", request.nextUrl.origin), {
      method: "POST",
      headers: { cookie: `${REFRESH_COOKIE}=${refreshToken}` },
      cache: "no-store",
    });
    if (response.status === 401) return { claims: null, clear: true };
    if (!response.ok) return { claims: null };

    const { accessToken } = (await response.json()) as { accessToken?: string };
    const refreshed = await verifyAccessToken(accessToken);
    return refreshed ? { claims: refreshed, refreshedToken: accessToken } : { claims: null };
  } catch (error) {
    console.error("[proxy] token refresh failed", error);
    return { claims: null };
  }
}

/**
 * Куда пускать: сотрудник (админ, модератор) — только в /admin (кроме страницы входа),
 * пользователь — никуда в /admin, гость — в /admin только на страницу входа.
 */
function routeFor(claims: AccessClaims | null, locale: Locale, rest: string): string | null {
  const isAdminArea = rest === "/admin" || rest.startsWith("/admin/");
  const isAdminLogin = rest === "/admin/login" || rest.startsWith("/admin/login/");

  if (claims?.role === "admin" || claims?.role === "moderator") {
    return !isAdminArea || isAdminLogin ? `/${locale}/admin` : null;
  }
  if (claims?.role === "user") {
    return isAdminArea ? `/${locale}` : null;
  }
  return isAdminArea && !isAdminLogin ? `/${locale}/admin/login` : null;
}

function applyAuthCookies(response: NextResponse, auth: AuthState) {
  if (auth.refreshedToken) {
    response.cookies.set(ACCESS_COOKIE, auth.refreshedToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: ACCESS_TTL_SECONDS,
    });
  }
  if (auth.clear) {
    response.cookies.delete(ACCESS_COOKIE);
    response.cookies.delete(REFRESH_COOKIE);
  }
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const current = locales.find((locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`));
  const auth = await resolveAuth(request);

  if (!current) {
    const locale = detectLocale(request);
    const url = request.nextUrl.clone();
    url.pathname = auth.claims?.role === "admin" || auth.claims?.role === "moderator" ? `/${locale}/admin` : `/${locale}${pathname === "/" ? "" : pathname}`;
    return applyAuthCookies(NextResponse.redirect(url), auth);
  }

  const rest = pathname.slice(current.length + 1) || "/";
  const target = routeFor(auth.claims, current, rest);
  if (target) {
    const url = request.nextUrl.clone();
    url.pathname = target;
    url.search = "";
    return applyAuthCookies(NextResponse.redirect(url), auth);
  }

  // Свежий токен нужен и этому же запросу — серверные компоненты читают его из cookie
  if (auth.refreshedToken) request.cookies.set(ACCESS_COOKIE, auth.refreshedToken);
  if (auth.clear) {
    request.cookies.delete(ACCESS_COOKIE);
    request.cookies.delete(REFRESH_COOKIE);
  }
  const response = NextResponse.next({ request: { headers: request.headers } });

  // Запоминаем выбранный язык, чтобы «/» в следующий раз открывал его же
  if (request.cookies.get(LOCALE_COOKIE)?.value !== current) {
    response.cookies.set(LOCALE_COOKIE, current, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
    });
  }
  return applyAuthCookies(response, auth);
}

export const config = {
  // Пропускаем служебные пути и статические файлы (всё, где есть точка)
  matcher: ["/((?!_next|api|.*\\..*).*)"],
};
