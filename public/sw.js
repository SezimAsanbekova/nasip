/* Nasip — service worker: приложение (PWA), главная страница без интернета, push-уведомления.
 *
 * Что хранится в памяти браузера:
 *  - главные страницы /ru и /kg (и открытые правила / политика) вместе с их стилями, шрифтами и скриптами;
 *  - страница «Нет подключения» и иконки.
 * Кабинет, переписка, фото, /api — НЕ сохраняются никогда (личные данные).
 */

// Новая версия — старая память у всех пользователей удаляется при обновлении
const VERSION = "nasip-v2";
const STATIC_CACHE = `${VERSION}-static`;
const PAGES_CACHE = `${VERSION}-pages`;
const OFFLINE_URL = "/offline.html";
const HOME_PAGES = ["/ru", "/kg"];
/** Публичные страницы, которые можно открыть без интернета (если уже открывались) */
const PUBLIC_PAGE = /^\/(ru|kg)(\/(rules|privacy|terms))?\/?$/;
const PRECACHE = [OFFLINE_URL, "/icons/logo.svg", "/icons/icon-192.png", "/manifest.webmanifest"];

/** Файлы, на которые ссылается страница (стили, скрипты, шрифты из /_next/static) */
function assetsOf(text) {
  return [...new Set(text.match(/\/_next\/static\/[^"'\s)\\]+/g) || [])];
}

/** Сохранить главную страницу и всё, что нужно для её показа без интернета */
async function warmPage(path) {
  const res = await fetch(path, { credentials: "same-origin", cache: "no-store" });
  if (!res.ok || res.redirected) return;
  const pages = await caches.open(PAGES_CACHE);
  await pages.put(path, res.clone());
  const html = await res.text();
  const store = await caches.open(STATIC_CACHE);
  const assets = assetsOf(html);
  await Promise.allSettled(
    assets.map(async (url) => {
      const r = await fetch(url);
      if (!r.ok) return;
      await store.put(url, r.clone());
      // В стилях — ссылки на шрифты
      if (url.includes(".css")) await Promise.allSettled(assetsOf(await r.text()).map((f) => store.add(f)));
    }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const store = await caches.open(STATIC_CACHE);
      await Promise.allSettled(PRECACHE.map((u) => store.add(u)));
      await Promise.allSettled(HOME_PAGES.map(warmPage));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Старые версии кэша — удаляем
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

/** Сохраняем только «свои» успешные ответы */
const cacheable = (res) => res && res.ok && res.type === "basic" && !res.redirected;

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  // ---------- переходы по страницам ----------
  if (request.mode === "navigate") {
    const path = url.pathname === "/" ? "/ru" : url.pathname.replace(/\/$/, "");
    const isPublic = PUBLIC_PAGE.test(url.pathname) || url.pathname === "/";
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(request);
          // Главная и публичные страницы — обновляем копию на случай офлайна
          if (isPublic && cacheable(res)) {
            const copy = res.clone();
            void caches.open(PAGES_CACHE).then((c) => c.put(path, copy));
          }
          return res;
        } catch {
          const cached = isPublic ? await caches.match(path, { cacheName: PAGES_CACHE }) : null;
          return cached || (await caches.match(OFFLINE_URL)) || Response.error();
        }
      })(),
    );
    return;
  }

  // Данные для переходов внутри сайта (RSC) — только из сети
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return;

  // ---------- стили, скрипты, шрифты, иконки ----------
  const isStatic = url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname === OFFLINE_URL || /^\/(icon|apple-icon)/.test(url.pathname) || url.pathname === "/manifest.webmanifest";
  if (!isStatic) return;
  // Всегда сначала из сети: в разработке файлы меняются под тем же именем,
  // и старая копия из памяти ломала страницу. Из памяти — только без интернета.
  event.respondWith(
    (async () => {
      const store = await caches.open(STATIC_CACHE);
      try {
        const res = await fetch(request);
        if (cacheable(res)) void store.put(request, res.clone());
        return res;
      } catch {
        return (await store.match(request)) || Response.error();
      }
    })(),
  );
});

// ---------- push-уведомления (ТЗ 3.14) ----------

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Nasip", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // Сайт открыт и виден — уведомление покажет сам сайт (колокольчик, окно звонка)
      if (windows.some((w) => w.visibilityState === "visible")) return;
      await self.registration.showNotification(data.title || "Nasip", {
        body: data.body || "",
        icon: "/icons/icon-192.png",
        badge: "/icons/badge-96.png",
        tag: data.tag || undefined,
        renotify: Boolean(data.call),
        requireInteraction: Boolean(data.call),
        // Android: звонок — длинная вибрация, остальное — короткая (iPhone вибрацию задаёт сам)
        vibrate: data.call ? [600, 300, 600, 300, 600, 300, 600] : [200],
        data: { url: data.url || "/" },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) {
        if (new URL(w.url).origin === self.location.origin) {
          await w.focus();
          return w.navigate(url);
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
