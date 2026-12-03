import Link from "next/link";
import { localeLabels, locales, type Locale } from "@/lib/i18n/config";

/** Переключатель языка, сохраняющий текущий раздел админки (path — без префикса языка). */
export function AdminLangSwitch({ lang, path, label }: { lang: Locale; path: string; label: string }) {
  return (
    <nav aria-label={label} className="flex rounded-full border border-line bg-white p-0.5 text-xs font-bold">
      {locales.map((l) => (
        <Link
          key={l}
          href={`/${l}${path}`}
          hrefLang={l === "kg" ? "ky" : l}
          aria-current={l === lang ? "page" : undefined}
          className={`rounded-full px-2.5 py-1.5 transition-colors ${l === lang ? "bg-rose-btn text-white" : "text-muted hover:text-rose"}`}
        >
          {localeLabels[l]}
        </Link>
      ))}
    </nav>
  );
}
