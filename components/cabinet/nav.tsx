"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { GearIcon, HeartIcon, UsersIcon } from "@/components/landing/icons";

function ChatIcon({ className = "", strokeWidth = 2 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M4 5h16v11H9l-5 4Z" />
    </svg>
  );
}

function UserIcon({ className = "", strokeWidth = 2 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
    </svg>
  );
}

const ITEMS = [
  { segment: null, path: "", key: "home", Icon: UserIcon },
  { segment: "candidates", path: "/candidates", key: "candidates", Icon: UsersIcon },
  { segment: "likes", path: "/likes", key: "likes", Icon: HeartIcon },
  { segment: "chats", path: "/chats", key: "chats", Icon: ChatIcon },
  { segment: "settings", path: "/settings", key: "settings", Icon: GearIcon },
] as const;

/** Разделы кабинета (ТЗ 3.7). Новые разделы появляются здесь по мере готовности. */
export function CabinetNav({ lang, t, badges = {} }: { lang: string; t: { label: string; home: string; candidates: string; likes: string; chats: string; settings: string }; badges?: Partial<Record<string, number>> }) {
  const segment = useSelectedLayoutSegment();
  return (
    <nav aria-label={t.label} className="grid grid-cols-2 gap-1 rounded-3xl border border-line bg-white p-1 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none sm:rounded-full lg:flex lg:flex-col lg:rounded-3xl lg:p-2">
      {ITEMS.map(({ segment: s, path, key, Icon }) => {
        // Анкета (/cabinet/profile) — часть раздела «Профиль»
        const active = segment === s || (s === null && segment === "profile");
        return (
          <Link
            key={key}
            href={`/${lang}/cabinet${path}`}
            aria-current={active ? "page" : undefined}
            className={`flex min-w-0 items-center justify-center gap-1.5 rounded-full px-2 py-2 text-[0.8rem] font-semibold transition-colors sm:gap-2.5 sm:px-4 sm:text-sm lg:justify-start lg:rounded-2xl lg:py-2.5 ${
              active ? "bg-rose-btn text-white shadow-md shadow-rose-btn/25" : "text-navy/75 hover:bg-blush hover:text-rose"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0 sm:h-4.5 sm:w-4.5" strokeWidth={2} />
            <span className="truncate">{t[key]}</span>
            {badges[key] ? (
              <span className={`flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[0.68rem] font-bold lg:ml-auto ${active ? "bg-white text-rose-dark" : "bg-rose-btn text-white"}`}>{badges[key]}</span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
