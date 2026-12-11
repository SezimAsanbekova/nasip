"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { useEffect, useState, type ComponentType } from "react";
import {
  GearIcon,
  HeartIcon,
  UsersIcon,
  WalletIcon,
} from "@/components/landing/icons";

function ChatIcon({
  className = "",
  strokeWidth = 2,
}: {
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 5h16v11H9l-5 4Z" />
    </svg>
  );
}

function UserIcon({
  className = "",
  strokeWidth = 2,
}: {
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
    </svg>
  );
}

const ITEMS = [
  { segment: null, path: "", key: "home", Icon: UserIcon },
  {
    segment: "candidates",
    path: "/candidates",
    key: "candidates",
    Icon: UsersIcon,
  },
  { segment: "likes", path: "/likes", key: "likes", Icon: HeartIcon },
  { segment: "chats", path: "/chats", key: "chats", Icon: ChatIcon },
  { segment: "wali", path: "/wali", key: "wali", Icon: ShieldIcon },
  { segment: "wallet", path: "/wallet", key: "wallet", Icon: WalletIcon },
  { segment: "settings", path: "/settings", key: "settings", Icon: GearIcon },
] as const;

/** Разделы кабинета (ТЗ 3.7). Новые разделы появляются здесь по мере готовности. */
const WALI_ITEMS = [
  { segment: "guardian", path: "/guardian", key: "guardian", Icon: ShieldIcon },
  { segment: "settings", path: "/settings", key: "settings", Icon: GearIcon },
] as const;

function ShieldIcon({
  className = "",
  strokeWidth = 2,
}: {
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6Z" />
    </svg>
  );
}

/** На телефоне в нижней панели — только главные разделы, остальные спрятаны под «Ещё» */
const MAIN_KEYS = new Set(["home", "candidates", "likes", "chats"]);

function MoreIcon({
  className = "",
  strokeWidth = 2,
}: {
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="5" cy="12" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="19" cy="12" r="1.4" />
    </svg>
  );
}

type NavIcon = ComponentType<{ className?: string; strokeWidth?: number }>;

function Badge({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="absolute -top-1 left-[calc(50%+0.4rem)] flex h-[1.1rem] min-w-[1.1rem] items-center justify-center rounded-full bg-rose-btn px-1 text-[0.62rem] leading-none font-bold text-white ring-2 ring-white">
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** Одна вкладка нижней панели: иконка в «таблетке» (у активной — цветная), подпись снизу */
function TabInner({
  Icon,
  label,
  active,
  n,
}: {
  Icon: NavIcon;
  label: string;
  active: boolean;
  n?: number;
}) {
  return (
    <>
      <span
        className={`relative flex h-8 w-14 items-center justify-center rounded-full transition-colors ${active ? "bg-rose-btn/15 text-rose-dark" : "text-navy/60"}`}
      >
        <Icon
          className="h-[1.35rem] w-[1.35rem]"
          strokeWidth={active ? 2.3 : 1.9}
        />
        <Badge n={n} />
      </span>
      <span
        className={`max-w-full truncate px-0.5 text-[0.68rem] leading-tight ${active ? "font-bold text-rose-dark" : "font-medium text-navy/65"}`}
      >
        {label}
      </span>
    </>
  );
}

/**
 * Нижняя панель вкладок для телефона и планшета (как в мессенджерах).
 * Если разделов больше пяти — главные четыре видны, остальные открываются из «Ещё».
 */
function BottomTabs({
  lang,
  items,
  labels,
  counts,
  isActive,
  moreLabel,
}: {
  lang: string;
  items: readonly {
    segment: string | null;
    path: string;
    key: string;
    Icon: NavIcon;
  }[];
  labels: Record<string, string | undefined>;
  counts: Partial<Record<string, number>>;
  isActive: (s: string | null) => boolean;
  moreLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const many = items.length > 5;
  const main = many ? items.filter((it) => MAIN_KEYS.has(it.key)) : items;
  const rest = many ? items.filter((it) => !MAIN_KEYS.has(it.key)) : [];
  const restActive = rest.some((it) => isActive(it.segment));
  const restCount = rest.reduce((sum, it) => sum + (counts[it.key] ?? 0), 0);

  return (
    <div className="lg:hidden">
      {open ? (
        <div
          className="fixed inset-0 z-40 bg-navy/20 backdrop-blur-[2px]"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      ) : null}
      {open ? (
        <div className="fixed right-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 w-56 animate-fade-in overflow-hidden rounded-3xl bg-white p-1.5 shadow-[0_20px_50px_-15px_rgb(var(--shadow-tint)/0.55)] ring-1 ring-line">
          {rest.map(({ segment: s, path, key, Icon }) => {
            const active = isActive(s);
            return (
              <Link
                key={key}
                href={`/${lang}/cabinet${path}`}
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-[0.95rem] font-semibold transition-colors ${active ? "bg-rose-btn text-white" : "text-navy hover:bg-blush"}`}
              >
                <Icon className="h-5 w-5 shrink-0" strokeWidth={2} />
                <span className="flex-1 truncate">{labels[key]}</span>
                {counts[key] ? (
                  <span
                    className={`rounded-full px-1.5 text-xs font-bold ${active ? "bg-white text-rose-dark" : "bg-rose-btn text-white"}`}
                  >
                    {counts[key]}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ) : null}
      <div className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-xl items-stretch justify-around px-1">
          {main.map(({ segment: s, path, key, Icon }) => {
            const active = isActive(s);
            return (
              <Link
                key={key}
                href={`/${lang}/cabinet${path}`}
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
                className="flex min-w-0 flex-1 flex-col items-center gap-1 pt-2 pb-2.5 active:scale-95"
              >
                <TabInner
                  Icon={Icon}
                  label={labels[key] ?? ""}
                  active={active}
                  n={counts[key]}
                />
              </Link>
            );
          })}
          {many ? (
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className="flex min-w-0 flex-1 flex-col items-center gap-1 pt-2 pb-2.5 active:scale-95"
            >
              <TabInner
                Icon={MoreIcon}
                label={moreLabel}
                active={restActive || open}
                n={restCount}
              />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function CabinetNav({
  lang,
  t,
  badges = {},
  wali = false,
}: {
  lang: string;
  t: {
    label: string;
    home: string;
    candidates: string;
    likes: string;
    chats: string;
    wali: string;
    wallet: string;
    settings: string;
    guardian?: string;
    more: string;
  };
  badges?: Partial<Record<string, number>>;
  /** Аккаунт вали: свои разделы (подопечные и настройки) */
  wali?: boolean;
}) {
  const segment = useSelectedLayoutSegment();
  // Счётчик «Сообщения» обновляется без перезагрузки (событие от колокольчика)
  const [live, setLive] = useState<{ chats?: number }>({});
  useEffect(() => {
    const on = (e: Event) =>
      setLive((e as CustomEvent<{ chats: number }>).detail);
    window.addEventListener("nasip:badges", on);
    return () => window.removeEventListener("nasip:badges", on);
  }, []);
  const counts: Partial<Record<string, number>> = {
    ...badges,
    ...(live.chats !== undefined && !wali ? { chats: live.chats } : {}),
  };
  const items = wali ? WALI_ITEMS : ITEMS;
  // Анкета (/cabinet/profile) — часть раздела «Профиль»
  const isActive = (s: string | null) =>
    segment === s || (s === null && segment === "profile");
  return (
    <nav aria-label={t.label}>
      <BottomTabs
        lang={lang}
        items={items}
        labels={t as unknown as Record<string, string | undefined>}
        counts={counts}
        isActive={isActive}
        moreLabel={t.more}
      />
      {/* Компьютер: боковое меню */}
      <div className="hidden rounded-3xl border border-line bg-white p-2 lg:flex lg:flex-col lg:gap-1">
        {items.map(({ segment: s, path, key, Icon }) => {
          const active = isActive(s);
          return (
            <Link
              key={key}
              href={`/${lang}/cabinet${path}`}
              aria-current={active ? "page" : undefined}
              className={`flex min-w-0 items-center justify-center gap-1.5 rounded-full px-2 py-2 text-[0.8rem] font-semibold transition-colors sm:gap-2.5 sm:px-4 sm:text-sm lg:justify-start lg:rounded-2xl lg:py-2.5 ${
                active
                  ? "bg-rose-btn text-white shadow-md shadow-rose-btn/25"
                  : "text-navy/75 hover:bg-blush hover:text-rose"
              }`}
            >
              <Icon
                className="h-4 w-4 shrink-0 sm:h-4.5 sm:w-4.5"
                strokeWidth={2}
              />
              <span className="truncate">{t[key as keyof typeof t]}</span>
              {counts[key] ? (
                <span
                  className={`flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[0.68rem] font-bold lg:ml-auto ${active ? "bg-white text-rose-dark" : "bg-rose-btn text-white"}`}
                >
                  {counts[key]}
                </span>
              ) : null}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
