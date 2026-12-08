"use client";

import { useEffect, useState } from "react";
import { wallpaperAction } from "@/app/[lang]/cabinet/chats/actions";
import { CheckIcon } from "@/components/landing/icons";
import { WALLPAPER_KEYS, WALLPAPERS, type WallpaperKey } from "@/lib/chat/wallpapers";

/** Событие «фон выбран» — окно переписки меняет фон сразу */
export const WALLPAPER_EVENT = "nasip:chat-wallpaper";

type Texts = { title: string; text: string; names: Record<WallpaperKey, string>; done: string; forMe: string; forBoth: string; bothHint: string; reset: string; cancel: string };

/** Окно выбора фона переписки: сетка превью с мини-пузырями сообщений. */
export function WallpaperPicker({ chatId, current, t, onClose, canShare }: { chatId: string; current: WallpaperKey; t: Texts; onClose: () => void; canShare: boolean }) {
  const [selected, setSelected] = useState<WallpaperKey>(current);
  const [saving, setSaving] = useState(false);

  /** Закрыть без сохранения — вернуть прежний фон */
  const cancel = () => {
    window.dispatchEvent(new CustomEvent(WALLPAPER_EVENT, { detail: current }));
    onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cancel();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  });

  /** Нажали на фон — показываем, как он выглядит; сохраняем кнопкой ниже */
  const preview = (key: WallpaperKey) => {
    setSelected(key);
    window.dispatchEvent(new CustomEvent(WALLPAPER_EVENT, { detail: key }));
  };

  const save = async (forBoth: boolean) => {
    setSaving(true);
    await wallpaperAction(chatId, selected, forBoth);
    setSaving(false);
    onClose();
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="wp-title" className="fixed inset-0 z-[70] flex items-end justify-center bg-navy/40 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && cancel()}>
      <div className="flex max-h-[90vh] w-full max-w-lg animate-fade-up flex-col overflow-hidden rounded-t-[2rem] bg-white shadow-2xl sm:rounded-[2rem]">
        <div className="px-6 pt-6 pb-3">
          <h2 id="wp-title" className="font-display text-xl font-bold text-navy">{t.title}</h2>
          <p className="mt-1 text-sm text-muted">{t.text}</p>
        </div>
        <ul className="grid flex-1 grid-cols-3 gap-3 overflow-y-auto px-6 pb-4 sm:grid-cols-4">
          {WALLPAPER_KEYS.map((key) => {
            const on = key === selected;
            const dark = key === "night";
            return (
              <li key={key}>
                <button type="button" onClick={() => preview(key)} aria-pressed={on} className="group w-full text-center">
                  <span className={`relative block aspect-[3/4] overflow-hidden rounded-2xl p-2 transition ${on ? "ring-3 ring-rose ring-offset-2" : "ring-1 ring-line group-hover:ring-rose/40"}`} style={WALLPAPERS[key]}>
                    {/* мини-переписка, чтобы было видно, как будет выглядеть */}
                    <span className={`block h-3 w-2/3 rounded-full ${dark ? "bg-white/90" : "bg-white"} shadow-sm`} />
                    <span className="mt-1.5 ml-auto block h-3 w-1/2 rounded-full bg-rose-btn shadow-sm" />
                    <span className={`mt-1.5 block h-3 w-3/5 rounded-full ${dark ? "bg-white/90" : "bg-white"} shadow-sm`} />
                    {on ? (
                      <span className="absolute right-1.5 bottom-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-rose-btn text-white shadow">
                        <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} />
                      </span>
                    ) : null}
                  </span>
                  <span className={`mt-1.5 block text-xs font-semibold ${on ? "text-rose-dark" : "text-navy/75"}`}>{t.names[key]}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="space-y-2 border-t border-line px-6 py-4">
          {/* Кому поставить фон: только себе или сразу обоим */}
          <div className={`grid gap-2 ${canShare ? "sm:grid-cols-2" : ""}`}>
            <button type="button" disabled={saving} onClick={() => save(false)} className="rounded-full border-2 border-rose-btn bg-white px-5 py-3 text-sm font-bold text-rose-dark transition-colors hover:bg-rose-soft disabled:opacity-60">
              {t.forMe}
            </button>
            {canShare ? (
              <button type="button" disabled={saving} onClick={() => save(true)} className="rounded-full bg-rose-btn px-5 py-3 text-sm font-bold text-white shadow-lg shadow-rose-btn/25 transition-colors hover:bg-rose-btn-hover disabled:opacity-60">
                {t.forBoth}
              </button>
            ) : null}
          </div>
          {canShare ? <p className="text-center text-xs text-muted">{t.bothHint}</p> : null}
          <div className="flex items-center justify-between pt-1">
            <button type="button" onClick={() => preview("default")} className="text-sm font-semibold text-muted hover:text-rose">
              {t.reset}
            </button>
            <button type="button" onClick={cancel} className="text-sm font-semibold text-muted hover:text-navy">
              {t.cancel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
