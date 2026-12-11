import Link from "next/link";
import { localeLabels, locales, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { LogoMark, primaryButton } from "./header";
import { HOUSES_CLOSE_UP, HousesIllustration } from "./houses-illustration";
import { ArrowRightIcon, HeartIcon } from "./icons";
import { animationDelay } from "./motion";
import { FeatureTile } from "./feature-tile";
import { PaletteButton } from "./palette-choice";

/**
 * Стартовый экран установленного приложения (PWA): один экран без прокрутки,
 * как у мобильных приложений, — иллюстрация, заголовок, преимущества и кнопки внизу под пальцем.
 * Показывается только в режиме приложения (standalone), в браузере — обычная главная.
 */
export function AppWelcome({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.hero;
  return (
    <div className="relative hidden min-h-[100dvh] flex-col overflow-hidden bg-[linear-gradient(170deg,#fdeef4_0%,#fff7fa_45%,#fde7f0_100%)] pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] male:bg-[linear-gradient(170deg,#e6f3fb_0%,#f5fbfe_45%,#e2f3f4_100%)] standalone:flex">
      <div className="pointer-events-none absolute -top-24 -right-20 h-72 w-72 rounded-full bg-rose-soft blur-3xl" />
      <div className="pointer-events-none absolute bottom-24 -left-24 h-64 w-64 rounded-full bg-surface/80 blur-3xl" />

      {/* Верх: логотип, цвет, язык */}
      <div className="relative flex items-center justify-between gap-3 px-5">
        <span className="flex items-center gap-2.5">
          <LogoMark className="h-9 w-9 rounded-xl shadow-md shadow-rose/25" />
          <span className="font-display text-[1.45rem] leading-none font-bold tracking-[-0.02em] text-navy-2">Nasip</span>
        </span>
        <span className="flex items-center gap-2">
          <PaletteButton label={dict.nav.paletteChange} />
          <nav aria-label={dict.nav.langLabel} className="flex rounded-full border border-line bg-surface p-0.5 text-xs font-bold">
            {locales.map((l) => (
              <Link key={l} href={`/${l}`} hrefLang={l === "kg" ? "ky" : l} aria-current={l === lang ? "page" : undefined} className={`rounded-full px-2.5 py-1.5 ${l === lang ? "bg-rose-btn text-white" : "text-muted"}`}>
                {localeLabels[l]}
              </Link>
            ))}
          </nav>
        </span>
      </div>

      {/* Иллюстрация */}
      <div className="relative mx-5 mt-4 h-[34dvh] min-h-52 animate-fade-up overflow-hidden rounded-[2rem] bg-surface/50 shadow-[0_24px_50px_-28px_rgb(var(--shadow-tint)/0.55)] ring-1 ring-white" style={animationDelay(80)}>
        <HousesIllustration className="h-full w-full" idPrefix="app-welcome" phrases={t.doorPhrases} viewBox={HOUSES_CLOSE_UP} />
      </div>

      {/* Текст */}
      <div className="relative mt-5 px-6">
        <p className="inline-flex animate-fade-up items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-[0.7rem] font-bold tracking-[0.12em] text-rose uppercase shadow-sm" style={animationDelay(160)}>
          <HeartIcon className="h-3 w-3" strokeWidth={2.6} />
          {t.eyebrow}
        </p>
        <h1 className="mt-3 animate-fade-up text-[1.85rem] leading-[1.12] font-extrabold tracking-tight text-balance text-navy" style={animationDelay(220)}>
          {t.title}
        </h1>
        <p className="mt-2.5 animate-fade-up text-[0.95rem] leading-relaxed text-navy/70" style={animationDelay(300)}>
          {t.subtitle}
        </p>
      </div>

      {/* Преимущества — одной строкой */}
      <ul className="relative mx-5 mt-5 grid animate-fade-up grid-cols-3 gap-2" style={animationDelay(380)}>
        {t.features.map((f, i) => (
          <li key={f} className="flex rounded-2xl bg-surface/85 shadow-[0_10px_24px_-18px_rgb(var(--shadow-tint)/0.5)] ring-1 ring-white backdrop-blur">
            <FeatureTile label={f} index={i} compact />
          </li>
        ))}
      </ul>

      {/* Кнопки внизу — под большим пальцем */}
      <div className="relative mt-auto space-y-2.5 px-5 pt-6">
        <Link href={`/${lang}/register`} className={`relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-2xl py-4 text-base font-bold ${primaryButton}`}>
          <span className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-shine bg-linear-to-r from-transparent via-white/50 to-transparent" />
          <span className="relative">{t.primaryCta}</span>
          <ArrowRightIcon className="relative h-5 w-5" strokeWidth={2.4} />
        </Link>
        {/* Кабинет: вошедший сразу попадёт внутрь, остальных сайт отправит на вход */}
        <Link href={`/${lang}/cabinet`} className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-line bg-surface py-3.5 text-[0.95rem] text-navy shadow-sm">
          <span className="text-navy/60">{dict.pwa.welcome.loginHint}</span>
          <span className="font-bold text-rose">{dict.pwa.welcome.login}</span>
        </Link>
      </div>
    </div>
  );
}
