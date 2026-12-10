"use client";

import { useEffect, useState } from "react";

/**
 * PWA: регистрирует service worker (офлайн-главная, push) после загрузки страницы
 * и показывает плашку, когда пропал интернет.
 */
export function Pwa({ offlineText }: { offlineText: string }) {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      const register = () => void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
      if (document.readyState === "complete") register();
      else window.addEventListener("load", register, { once: true });
    }
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    void Promise.resolve().then(update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline) return null;
  return (
    <div role="status" className="fixed inset-x-3 bottom-3 z-[80] mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-navy px-4 py-3 text-sm text-white shadow-xl sm:bottom-5">
      <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-amber-400" />
      {offlineText}
    </div>
  );
}
