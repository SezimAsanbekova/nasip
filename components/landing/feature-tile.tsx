"use client";

import { useState } from "react";
import { CrescentIcon, HeartIcon, LockIcon } from "./icons";

const ICONS = [CrescentIcon, LockIcon, HeartIcon];

/**
 * Плитка преимущества на главной: нажали — закрашивается цветом оформления
 * (розовым или голубым), нажали ещё раз — снова светлая.
 */
export function FeatureTile({ label, index, compact = false }: { label: string; index: number; compact?: boolean }) {
  const [on, setOn] = useState(false);
  const Icon = ICONS[index % ICONS.length];
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => setOn((v) => !v)}
      className={`group relative flex w-full flex-col items-center gap-1.5 overflow-hidden text-center transition-all duration-300 active:scale-95 ${
        compact ? "rounded-2xl px-2 py-3" : "rounded-[1.25rem] px-1.5 py-3 sm:flex-row sm:justify-center sm:gap-4 sm:px-5 sm:py-4 sm:text-left"
      } ${on ? "bg-rose-btn text-white shadow-lg shadow-rose/30" : "text-navy"}`}
    >
      {/* Волна заливки при нажатии */}
      <span className={`pointer-events-none absolute inset-0 origin-center rounded-[inherit] bg-rose-btn transition-transform duration-500 ease-out ${on ? "scale-100" : "scale-0"}`} aria-hidden="true" />
      <span
        className={`relative flex shrink-0 items-center justify-center transition-colors duration-300 ${compact ? "h-8 w-8 rounded-xl" : "h-9 w-9 rounded-xl sm:h-12 sm:w-12 sm:rounded-2xl"} ${
          on ? "bg-white/25 text-white" : "bg-blush text-rose group-hover:bg-rose-soft"
        }`}
      >
        <Icon className={`${compact ? "h-4 w-4" : "h-5 w-5 sm:h-7 sm:w-7"} ${on ? "" : "wiggle-on-hover"}`} strokeWidth={on ? 2.2 : 1.8} />
      </span>
      <span className={`relative leading-tight font-semibold transition-colors duration-300 ${compact ? "text-[0.72rem]" : "text-[0.72rem] sm:text-base"} ${on ? "text-white" : "text-navy"}`}>{label}</span>
    </button>
  );
}
