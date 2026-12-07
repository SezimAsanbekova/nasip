"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * Оформление главной под посетителя: при первом заходе окно спрашивает пол.
 * Женщина — розовая палитра (по умолчанию), мужчина — нежно-голубая.
 * Выбор хранится в браузере; сменить можно кнопкой в шапке.
 */

const KEY = "nasip-palette";
const OPEN_EVENT = "nasip:palette-open";
type Palette = "male" | "female";

/** Палитра до первой отрисовки страницы — без вспышки другого цвета. */
export const PALETTE_SCRIPT = `try{var p=localStorage.getItem("${KEY}");if(p==="male"||p==="female")document.documentElement.dataset.palette=p}catch(e){}`;

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-palette"] });
  return () => observer.disconnect();
}
const current = () => (document.documentElement.dataset.palette as Palette | undefined) ?? null;

export function choose(palette: Palette) {
  document.documentElement.dataset.palette = palette;
  try {
    localStorage.setItem(KEY, palette);
  } catch {
    // Приватный режим: палитра работает, но не запоминается
  }
}

type Texts = { title: string; subtitle: string; male: string; female: string; note: string };

function MaleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7" aria-hidden="true">
      <circle cx="10" cy="14" r="5.5" />
      <path d="M14 10 20 4M15 4h5v5" />
    </svg>
  );
}

function FemaleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7" aria-hidden="true">
      <circle cx="12" cy="9" r="5.5" />
      <path d="M12 14.5V22M8.5 18.5h7" />
    </svg>
  );
}

/** Окно выбора: само при первом заходе, повторно — по кнопке в шапке. */
export function PaletteChoice({ t }: { t: Texts }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      saved = "female";
    }
    // Небольшая пауза — человек сначала видит страницу, потом вопрос
    const timer = saved ? undefined : setTimeout(() => setOpen(true), 600);
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, reopen);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(OPEN_EVENT, reopen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Закрыли без выбора — остаётся розовая, и больше не спрашиваем
      if (!current()) choose("female");
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  const pick = (palette: Palette) => {
    choose(palette);
    setOpen(false);
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="palette-title" className="fixed inset-0 z-[60] flex items-center justify-center bg-navy/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md animate-pop-in rounded-[2rem] bg-white p-7 text-center shadow-2xl sm:p-9">
        <h2 id="palette-title" className="font-display text-2xl font-bold text-navy sm:text-3xl">{t.title}</h2>
        <p className="mt-2 text-muted">{t.subtitle}</p>
        <div className="mt-7 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => pick("male")}
            autoFocus
            className="group flex flex-col items-center gap-3 rounded-3xl border-2 border-[#cfe5f2] bg-[#f1f8fc] px-4 py-6 font-bold text-[#2f7fae] transition-[border-color,translate,box-shadow] duration-300 hover:-translate-y-1 hover:border-[#58a7d3] hover:shadow-lg hover:shadow-[#58a7d3]/20"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#58a7d3] text-white shadow-md shadow-[#58a7d3]/30 transition-transform duration-300 group-hover:scale-110">
              <MaleIcon />
            </span>
            {t.male}
          </button>
          <button
            type="button"
            onClick={() => pick("female")}
            className="group flex flex-col items-center gap-3 rounded-3xl border-2 border-[#f6d5e3] bg-[#fff3f7] px-4 py-6 font-bold text-[#d9558b] transition-[border-color,translate,box-shadow] duration-300 hover:-translate-y-1 hover:border-[#ec6a9c] hover:shadow-lg hover:shadow-[#ec6a9c]/20"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ec6a9c] text-white shadow-md shadow-[#ec6a9c]/30 transition-transform duration-300 group-hover:scale-110">
              <FemaleIcon />
            </span>
            {t.female}
          </button>
        </div>
        <p className="mt-5 text-xs text-muted">{t.note}</p>
      </div>
    </div>
  );
}

/** Кнопка в шапке: значок текущего оформления, по нажатию — снова окно выбора. */
export function PaletteButton({ label }: { label: string }) {
  const palette = useSyncExternalStore(subscribe, current, () => null);
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}
      aria-label={label}
      title={label}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-rose transition-colors hover:border-rose [&_svg]:h-4.5 [&_svg]:w-4.5"
    >
      {palette === "male" ? <MaleIcon /> : <FemaleIcon />}
    </button>
  );
}

/**
 * Вошедший пользователь: цвет — по полу из анкеты (он мог зайти с другого устройства
 * или выбрать на главной не то). Ничего не рисует.
 */
export function PaletteSync({ genderId }: { genderId: number | null }) {
  useEffect(() => {
    if (genderId === 1) choose("male");
    else if (genderId === 2) choose("female");
  }, [genderId]);
  return null;
}
