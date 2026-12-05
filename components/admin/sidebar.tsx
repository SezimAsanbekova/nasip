"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import type { ComponentType, SVGProps } from "react";
import {
  ChartIcon,
  DocumentIcon,
  FlagIcon,
  GearIcon,
  ListIcon,
  ShieldCheckIcon,
  UsersIcon,
  WalletIcon,
} from "@/components/landing/icons";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

type NavKey = keyof Dictionary["admin"]["panel"]["nav"];
type Item = { key: NavKey; icon: ComponentType<SVGProps<SVGSVGElement>>; path?: string };

/** Разделы админки по ТЗ 3.15–3.16. Без path — ещё не реализованы. */
const ITEMS: Item[] = [
  { key: "dashboard", icon: ChartIcon, path: "/admin" },
  { key: "moderation", icon: ShieldCheckIcon, path: "/admin/moderation" },
  { key: "users", icon: UsersIcon },
  { key: "reports", icon: FlagIcon },
  { key: "content", icon: DocumentIcon },
  { key: "finance", icon: WalletIcon },
  { key: "settings", icon: GearIcon },
  { key: "audit", icon: ListIcon },
];

export function AdminNav({ lang, t }: { lang: Locale; t: Dictionary["admin"]["panel"] }) {
  // Сегмент после /admin: null — дашборд, "users" — /admin/users и т.д.
  const active = (useSelectedLayoutSegment() ?? "dashboard") as NavKey;
  return (
    <nav aria-label={t.menu}>
      <ul className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        {ITEMS.map(({ key, icon: Icon, path }) => {
          const isActive = key === active;
          const base = "flex shrink-0 items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors";
          return (
            <li key={key}>
              {path ? (
                <Link
                  href={`/${lang}${path}`}
                  aria-current={isActive ? "page" : undefined}
                  className={`${base} ${isActive ? "bg-white text-rose shadow-[0_8px_24px_-12px_rgba(236,106,156,0.45)]" : "text-navy/80 hover:bg-white/70 hover:text-rose"}`}
                >
                  <Icon className="h-5 w-5 shrink-0" strokeWidth={1.9} />
                  {t.nav[key]}
                </Link>
              ) : (
                <span aria-disabled="true" className={`${base} cursor-default text-muted/70`}>
                  <Icon className="h-5 w-5 shrink-0" strokeWidth={1.9} />
                  {t.nav[key]}
                  <span className="ml-auto rounded-full bg-blush px-2 py-0.5 text-[0.65rem] font-bold tracking-wide text-muted uppercase">
                    {t.soon}
                  </span>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
