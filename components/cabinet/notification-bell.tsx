"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { markAllReadAction, markReadAction } from "@/app/[lang]/cabinet/notifications/actions";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import type { RenderedNotification } from "@/lib/notifications/render";
import { playSound, unlockSound } from "@/lib/sound";
import { NotificationIcon, timeAgo } from "./notification-item";

type Texts = Dictionary["notifications"];
type Latest = { id: string; chatId: string; name: string; photoId: string | null; text: string };
type CountResponse = { unread: number; chats: number; latest: Latest | null };

export function BellIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z" />
      <path d="M10 20a2.2 2.2 0 0 0 4 0" />
    </svg>
  );
}

/** Колокольчик в шапке кабинета: число непрочитанных и последние уведомления. */
export function NotificationBell({ lang, locale, t }: { lang: string; locale: string; t: Texts }) {
  const router = useRouter();
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<RenderedNotification[] | null>(null);
  const [anchor, setAnchor] = useState<{ top: number; right: number; wide: boolean } | null>(null);
  // Время «сейчас» для «5 минут назад» — ставится при загрузке списка (не при отрисовке)
  const [now, setNow] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const seen = useRef<{ unread: number | null; messageId: string | null }>({ unread: null, messageId: null });
  const [toast, setToast] = useState<Latest | null>(null);

  const loadList = useCallback(async () => {
    const res = await fetch(`/api/notifications?lang=${lang}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as { unread: number; items: RenderedNotification[] };
    setItems(data.items);
    setUnread(data.unread);
    setNow(Date.now());
  }, [lang]);

  // Звук разрешается после первого касания страницы
  useEffect(() => unlockSound(), []);

  const pathRef = useRef(pathname);
  useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  /**
   * Опрос раз в 5 секунд: непрочитанные уведомления и сообщения.
   * Новое сообщение — звук и плашка (если человек не в этом чате или вкладка свёрнута),
   * новое уведомление — мягкий звук. Счётчик «Сообщения» в меню обновляется сразу.
   */
  useEffect(() => {
    const load = () =>
      fetch("/api/notifications?count=1", { cache: "no-store" })
        .then((res) => (res.ok ? (res.json() as Promise<CountResponse>) : null))
        .then((data) => {
          if (!data) return;
          const first = seen.current.unread === null;
          const inChat = data.latest ? pathRef.current.endsWith(`/chats/${data.latest.chatId}`) && !document.hidden : false;
          if (!first && data.latest && data.latest.id !== seen.current.messageId) {
            playSound("message");
            if (!inChat) setToast(data.latest);
          } else if (!first && data.unread > (seen.current.unread ?? 0)) {
            playSound("notification");
          }
          seen.current = { unread: data.unread, messageId: data.latest?.id ?? seen.current.messageId };
          setUnread(data.unread);
          window.dispatchEvent(new CustomEvent("nasip:badges", { detail: { chats: data.chats } }));
        })
        .catch(() => {});
    void load();
    const timer = setInterval(() => void load(), 5_000);
    return () => clearInterval(timer);
  }, []);

  // Плашка о сообщении исчезает сама через 7 секунд
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  // Переход на другую страницу закрывает список
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  const toggle = () => {
    const r = button.current?.getBoundingClientRect();
    if (r) setAnchor({ top: r.bottom + 10, right: Math.max(12, window.innerWidth - r.right), wide: window.innerWidth >= 640 });
    if (!open) {
      setItems(null);
      void loadList();
    }
    setOpen((v) => !v);
  };

  const label = unread ? `${t.bell}: ${unread}` : t.bell;

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-expanded={open}
        title={t.bell}
        className="relative flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-navy transition-colors hover:border-rose/40 hover:text-rose"
      >
        <BellIcon className="h-5 w-5" />
        {unread ? (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-btn px-1 text-[0.65rem] font-bold text-white ring-2 ring-cream">{unread > 99 ? "99+" : unread}</span>
        ) : null}
      </button>

      {open && anchor
        ? createPortal(
            <>
              <div className="fixed inset-0 z-[58]" onClick={() => setOpen(false)} aria-hidden="true" />
              <div
                role="dialog"
                aria-label={t.bell}
                className="fixed inset-x-3 z-[59] flex max-h-[min(34rem,calc(100dvh-6rem))] animate-fade-in flex-col overflow-hidden rounded-[1.5rem] bg-white shadow-[0_24px_60px_-20px_rgb(var(--shadow-tint)/0.55)] ring-1 ring-line sm:inset-x-auto sm:w-[24rem]"
                style={{ top: anchor.top, right: anchor.wide ? anchor.right : undefined }}
              >
                <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                  <p className="font-display text-base font-bold text-navy">{t.title}</p>
                  {unread ? (
                    <button
                      type="button"
                      onClick={() =>
                        void markAllReadAction().then(() => {
                          setUnread(0);
                          setItems((list) => list?.map((x) => ({ ...x, isRead: true })) ?? null);
                        })
                      }
                      className="text-xs font-semibold text-rose hover:underline"
                    >
                      {t.markAll}
                    </button>
                  ) : null}
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  {items === null ? (
                    <div className="space-y-2 p-4">
                      {[0, 1, 2].map((i) => (
                        <div key={i} className="h-14 animate-pulse rounded-2xl bg-blush/70" />
                      ))}
                    </div>
                  ) : items.length === 0 ? (
                    <p className="px-4 py-10 text-center text-sm text-muted">{t.emptyAll}</p>
                  ) : (
                    <ul className="divide-y divide-line/70">
                      {items.map((n) => (
                        <li key={n.id}>
                          <button
                            type="button"
                            onClick={() => {
                              if (!n.isRead) {
                                void markReadAction(n.id);
                                setUnread((u) => Math.max(0, u - 1));
                              }
                              setOpen(false);
                              router.push(n.href);
                            }}
                            className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-blush/60 ${n.isRead ? "" : "bg-rose-soft/40"}`}
                          >
                            <NotificationIcon category={n.category} type={n.type} />
                            <span className="min-w-0 flex-1">
                              <span className={`block text-sm leading-snug text-navy ${n.isRead ? "font-medium" : "font-bold"}`}>{n.title}</span>
                              {n.body ? <span className="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-navy/70">{n.body}</span> : null}
                              <span className="mt-1 block text-[0.7rem] text-muted">{timeAgo(n.createdAt, now, locale)}</span>
                            </span>
                            {!n.isRead ? <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-rose-btn" aria-hidden="true" /> : null}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <Link href={`/${lang}/cabinet/notifications`} onClick={() => setOpen(false)} className="border-t border-line px-4 py-3 text-center text-sm font-semibold text-rose hover:bg-blush/60">
                  {t.all}
                </Link>
              </div>
            </>,
            document.body,
          )
        : null}
      {toast
        ? createPortal(
            <button
              type="button"
              onClick={() => {
                setToast(null);
                router.push(`/${lang}/cabinet/chats/${toast.chatId}`);
              }}
              className="fixed inset-x-3 top-3 z-[66] flex animate-fade-in items-center gap-3 rounded-2xl bg-white p-3 pr-4 text-left shadow-[0_20px_50px_-15px_rgb(var(--shadow-tint)/0.55)] ring-1 ring-line sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:w-[22rem]"
              role="status"
            >
              <span className="h-11 w-11 shrink-0 overflow-hidden rounded-2xl bg-blush">
                {toast.photoId ? (
                  // eslint-disable-next-line @next/next/no-img-element -- приватное фото с проверкой прав
                  <img src={`/api/photos/${toast.photoId}`} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center font-display text-lg font-bold text-rose">{toast.name.slice(0, 1)}</span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-rose">{t.message.received.title}</span>
                <span className="block truncate text-sm font-bold text-navy">{toast.name}</span>
                <span className="block truncate text-sm text-navy/70">{toast.text}</span>
              </span>
            </button>,
            document.body,
          )
        : null}
    </>
  );
}
