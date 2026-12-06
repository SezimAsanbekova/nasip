"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { DocumentIcon, GearIcon, HomeIcon } from "@/components/landing/icons";

const ITEMS = [
  { segment: null, path: "", key: "home", Icon: HomeIcon },
  { segment: "profile", path: "/profile", key: "profile", Icon: DocumentIcon },
  { segment: "settings", path: "/settings", key: "settings", Icon: GearIcon },
] as const;

/** Разделы кабинета (ТЗ 3.7). Новые разделы появляются здесь по мере готовности. */
export function CabinetNav({ lang, t }: { lang: string; t: { label: string; home: string; profile: string; settings: string } }) {
  const segment = useSelectedLayoutSegment();
  return (
    <nav aria-label={t.label} className="flex gap-1 overflow-x-auto rounded-full border border-line bg-white p-1 lg:flex-col lg:rounded-3xl lg:p-2">
      {ITEMS.map(({ segment: s, path, key, Icon }) => {
        const active = segment === s;
        return (
          <Link
            key={key}
            href={`/${lang}/cabinet${path}`}
            aria-current={active ? "page" : undefined}
            className={`flex shrink-0 items-center gap-2.5 rounded-full px-4 py-2 text-sm font-semibold transition-colors lg:rounded-2xl lg:py-2.5 ${
              active ? "bg-rose-btn text-white shadow-md shadow-rose-btn/25" : "text-navy/75 hover:bg-blush hover:text-rose"
            }`}
          >
            <Icon className="h-4.5 w-4.5" strokeWidth={2} />
            {t[key]}
          </Link>
        );
      })}
    </nav>
  );
}
