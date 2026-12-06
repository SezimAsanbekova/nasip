import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, ACCESS_TTL_SECONDS, PANEL_HEADER, REFRESH_COOKIE, verifyAccessToken, type AccessClaims } from "@/lib/auth/tokens";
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

const inArea = (rest: string, area: string) => rest === area || rest.startsWith(`${area}/`);

type Route = { redirect: string } | { rewrite: string } | null;

/**
 * Куда пускать:
 * - администратор — только /admin (вход /admin/login для него закрыт);
 * - модератор — только /moderator: это те же страницы панели (rewrite на /admin),
 *   но адрес свой; вход — общий /login сайта;
 * - пользователь — никуда в /admin и /moderator; вход и регистрация ведут в кабинет;
 * - гость — /admin только на страницу входа, /moderator и /cabinet — на общий вход.
 */
function routeFor(claims: AccessClaims | null, locale: Locale, rest: string): Route {
  const admin = inArea(rest, "/admin");
  const adminLogin = inArea(rest, "/admin/login");
  const moderator = inArea(rest, "/moderator");
  const cabinet = inArea(rest, "/cabinet");
  const authPage = inArea(rest, "/login") || inArea(rest, "/register");
  const tail = (area: string) => rest.slice(area.length);

  if (claims?.role === "admin") {
    if (moderator) return { redirect: `/${locale}/admin${tail("/moderator")}` };
    return !admin || adminLogin ? { redirect: `/${locale}/admin` } : null;
  }
  if (claims?.role === "moderator") {
    if (moderator) return { rewrite: `/${locale}/admin${tail("/moderator")}` };
    if (admin && !adminLogin) return { redirect: `/${locale}/moderator${tail("/admin")}` };
    return { redirect: `/${locale}/moderator` };
  }
  if (claims?.role === "user") {
    if (admin || moderator) return { redirect: `/${locale}` };
    return authPage ? { redirect: `/${locale}/cabinet` } : null;
  }
  if (moderator || cabinet) return { redirect: `/${locale}/login` };
  return admin && !adminLogin ? { redirect: `/${locale}/admin/login` } : null;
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
    url.pathname =
      auth.claims?.role === "admin" ? `/${locale}/admin` : auth.claims?.role === "moderator" ? `/${locale}/moderator` : `/${locale}${pathname === "/" ? "" : pathname}`;
    return applyAuthCookies(NextResponse.redirect(url), auth);
  }

  const rest = pathname.slice(current.length + 1) || "/";
  const route = routeFor(auth.claims, current, rest);
  if (route && "redirect" in route) {
    const url = request.nextUrl.clone();
    url.pathname = route.redirect;
    // Внутри панели сохраняем параметры (фильтры, вкладки) при переходе /admin ↔ /moderator
    if (!route.redirect.endsWith("/admin") && !route.redirect.endsWith("/moderator")) url.search = request.nextUrl.search;
    else url.search = "";
    return applyAuthCookies(NextResponse.redirect(url), auth);
  }

  // Свежий токен нужен и этому же запросу — серверные компоненты читают его из cookie
  if (auth.refreshedToken) request.cookies.set(ACCESS_COOKIE, auth.refreshedToken);
  if (auth.clear) {
    request.cookies.delete(ACCESS_COOKIE);
    request.cookies.delete(REFRESH_COOKIE);
  }
  // Заголовок панели нельзя подделать снаружи: удаляем входящий и ставим сами
  request.headers.delete(PANEL_HEADER);
  let response: NextResponse;
  if (route && "rewrite" in route) {
    request.headers.set(PANEL_HEADER, "moderator");
    const url = request.nextUrl.clone();
    url.pathname = route.rewrite;
    response = NextResponse.rewrite(url, { request: { headers: request.headers } });
  } else {
    response = NextResponse.next({ request: { headers: request.headers } });
  }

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
