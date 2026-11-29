import Link from "next/link";
import { localeLabels, locales, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { HeartIcon } from "./icons";

/** Основная кнопка-«таблетка», нежно-розовая. */
export const primaryButton =
  "bg-rose-btn text-white shadow-lg shadow-rose-btn/25 transition-[background-color,box-shadow,translate] duration-300 hover:bg-rose-btn-hover hover:shadow-xl hover:shadow-rose-btn/35 hover:-translate-y-0.5";

export function Logo({ lang, tone = "light" }: { lang: Locale; tone?: "light" | "dark" }) {
  const dark = tone === "dark";
  return (
    <Link href={`/${lang}`} className="group flex items-center gap-2" aria-label="Nasip">
      <HeartIcon
        className={`h-9 w-9 transition-transform duration-500 group-hover:scale-110 ${dark ? "text-rose-light" : "text-rose"}`}
        strokeWidth={2.4}
      />
      <span className={`font-display text-2xl font-extrabold tracking-tight ${dark ? "text-white" : "text-navy"}`}>Nasip</span>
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
          <nav aria-label={dict.langLabel} className="flex rounded-full border border-line bg-white p-0.5 text-xs font-bold">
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
            className="hidden rounded-full border-2 border-line bg-white px-5 py-2 text-sm font-bold text-navy transition-colors hover:border-rose hover:text-rose sm:block"
          >
            {dict.login}
          </Link>
          <Link href={`/${lang}/register`} className={`relative overflow-hidden rounded-full px-5 py-2.5 text-sm font-bold ${primaryButton}`}>
            <span className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-shine bg-linear-to-r from-transparent via-white/50 to-transparent" />
            <span className="relative">{dict.cta}</span>
          </Link>
        </div>
      </div>
      <span className="scroll-progress absolute inset-x-0 bottom-0 h-[3px] bg-brand" aria-hidden="true" />
    </header>
  );
}
