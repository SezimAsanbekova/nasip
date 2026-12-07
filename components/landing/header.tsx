import Link from "next/link";
import { PaletteButton } from "./palette-choice";
import { localeLabels, locales, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";

/** Основная кнопка-«таблетка», нежно-розовая. */
export const primaryButton =
  "bg-rose-btn text-white shadow-lg shadow-rose-btn/25 transition-[background-color,box-shadow,translate] duration-300 hover:bg-rose-btn-hover hover:shadow-xl hover:shadow-rose-btn/35 hover:-translate-y-0.5";

/**
 * Знак: два домика стоят рядом, и в месте, где они соприкасаются, вырезано сердце.
 * Левая половина голубая (он), правая розовая (она) — сердце соединяет обе.
 * Тот же знак в app/icon.svg и в письмах (lib/email/logo.ts).
 */
export function LogoMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="nasip-mark-him" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#A9D6EE" />
          <stop offset="1" stopColor="#58A7D3" />
        </linearGradient>
        <linearGradient id="nasip-mark-her" x1="1" y1="0" x2="0.6" y2="1">
          <stop offset="0" stopColor="#F7A8C8" />
          <stop offset="1" stopColor="#EC6A9C" />
        </linearGradient>
        <clipPath id="nasip-mark-shape">
          <rect width="40" height="40" rx="12" />
        </clipPath>
        <mask id="nasip-heart-cut">
          <rect width="40" height="40" fill="#fff" />
          <path d={MARK_HEART} transform="translate(11.36 15.24) scale(0.72)" fill="#000" />
        </mask>
      </defs>
      <g clipPath="url(#nasip-mark-shape)">
        <rect width="20" height="40" fill="url(#nasip-mark-him)" />
        <rect x="20" width="20" height="40" fill="url(#nasip-mark-her)" />
      </g>
      <g fill="#fff" mask="url(#nasip-heart-cut)">
        <path d="M7 19.5 13.5 13 19.6 19.1V31H7Z" />
        <path d="M20.4 19.1 26.5 13 33 19.5V31H20.4Z" />
      </g>
    </svg>
  );
}

const MARK_HEART =
  "M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4Z";

export function Logo({ lang, tone = "light" }: { lang: Locale; tone?: "light" | "dark" }) {
  const dark = tone === "dark";
  return (
    <Link href={`/${lang}`} className="group flex items-center gap-2.5" aria-label="Nasip">
      <LogoMark className="h-9 w-9 shadow-md shadow-rose/25 rounded-xl transition-transform duration-500 group-hover:scale-105 group-hover:-rotate-6" />
      <span className={`font-display text-[1.6rem] leading-none font-bold tracking-[-0.02em] ${dark ? "text-white" : "text-navy-2"}`}>
        Nasip
      </span>
    </Link>
  );
}

export function Header({ lang, dict }: { lang: Locale; dict: Dictionary["nav"] }) {
  const links = [
    { href: "#how", label: dict.how },
    { href: "#family", label: dict.family },
    { href: "#safety", label: dict.safety },
    { href: "#faq", label: dict.faq },
  ];

  return (
    <header className="sticky top-0 z-50 bg-cream/85 backdrop-blur-xl">
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between gap-4 px-5 sm:px-10">
        <Logo lang={lang} />

        <nav className="hidden items-center gap-8 lg:flex" aria-label="Main">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="text-sm font-semibold text-navy/80 transition-colors hover:text-rose">
              {l.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <PaletteButton label={dict.paletteChange} />
          <nav aria-label={dict.langLabel} className="flex rounded-full border border-line bg-surface p-0.5 text-xs font-bold">
            {locales.map((l) => (
              <Link
                key={l}
                href={`/${l}`}
                hrefLang={l === "kg" ? "ky" : l}
                aria-current={l === lang ? "page" : undefined}
                className={`rounded-full px-2.5 py-1.5 transition-colors ${l === lang ? "bg-rose-btn text-white" : "text-muted hover:text-rose"}`}
              >
                {localeLabels[l]}
              </Link>
            ))}
          </nav>
          <Link
            href={`/${lang}/login`}
            className="rounded-full border-2 border-line bg-surface px-4 py-1.5 text-sm font-bold whitespace-nowrap text-navy transition-colors hover:border-rose hover:text-rose sm:px-5 sm:py-2"
          >
            {dict.login}
          </Link>
          {/* На телефоне «Создать анкету» — крупной кнопкой на первом экране, в шапке не помещается */}
          <Link href={`/${lang}/register`} className={`relative hidden overflow-hidden rounded-full px-5 py-2.5 text-sm font-bold whitespace-nowrap sm:block ${primaryButton}`}>
            <span className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-shine bg-linear-to-r from-transparent via-white/50 to-transparent" />
            <span className="relative">{dict.cta}</span>
          </Link>
        </div>
      </div>
      <span className="scroll-progress absolute inset-x-0 bottom-0 h-[3px] bg-brand" aria-hidden="true" />
    </header>
  );
}
