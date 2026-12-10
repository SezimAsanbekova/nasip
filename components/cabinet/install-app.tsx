"use client";

import { useEffect, useState } from "react";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

type Texts = Dictionary["pwa"]["install"];
type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type Mode = "loading" | "installed" | "prompt" | "ios" | "other";

/** «Установить приложение»: кнопка (Chrome/Android) или подсказка (iPhone — через «Поделиться»). */
export function InstallApp({ t }: { t: Texts }) {
  const [mode, setMode] = useState<Mode>("loading");
  const [prompt, setPrompt] = useState<PromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as PromptEvent);
      setMode("prompt");
    };
    const onInstalled = () => setMode("installed");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    void Promise.resolve().then(() => {
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      setMode((m) => (standalone ? "installed" : m === "prompt" ? m : ios ? "ios" : "other"));
    });
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- статичная иконка приложения */}
      <img src="/icons/icon-192.png" alt="" className="h-14 w-14 shrink-0 rounded-2xl shadow-md" />
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-relaxed text-navy/80">{t.text}</p>
        {mode === "installed" ? <p className="mt-2 text-sm font-semibold text-emerald-700">{t.installed}</p> : null}
        {mode === "ios" ? <p className="mt-2 text-xs leading-relaxed text-muted">{t.ios}</p> : null}
        {mode === "other" ? <p className="mt-2 text-xs leading-relaxed text-muted">{t.other}</p> : null}
      </div>
      {mode === "prompt" && prompt ? (
        <button
          type="button"
          onClick={() =>
            void prompt.prompt().then(() =>
              prompt.userChoice.then((c) => {
                if (c.outcome === "accepted") setMode("installed");
              }),
            )
          }
          className="rounded-full bg-rose-btn px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-rose/20 hover:bg-rose-btn-hover"
        >
          {t.button}
        </button>
      ) : null}
    </div>
  );
}
