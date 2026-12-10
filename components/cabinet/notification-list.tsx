"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { markAllReadAction, markReadAction } from "@/app/[lang]/cabinet/notifications/actions";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import type { RenderedNotification } from "@/lib/notifications/render";
import { NotificationIcon, timeAgo } from "./notification-item";

/** Полный список уведомлений (страница «Уведомления»). */
export function NotificationList({ initial, locale, t }: { initial: RenderedNotification[]; locale: string; t: Dictionary["notifications"] }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [now] = useState(() => Date.now());
  const [pending, start] = useTransition();
  const unread = items.some((n) => !n.isRead);

  if (items.length === 0) return <p className="rounded-3xl border border-dashed border-line bg-white/70 px-6 py-12 text-center text-muted">{t.emptyAll}</p>;

  return (
    <section className="overflow-hidden rounded-[1.75rem] bg-white shadow-[0_10px_30px_-22px_rgb(var(--shadow-tint)/0.5)] ring-1 ring-line">
      {unread ? (
        <div className="flex justify-end border-b border-line px-5 py-3">
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                await markAllReadAction();
                setItems((list) => list.map((x) => ({ ...x, isRead: true })));
              })
            }
            className="text-sm font-semibold text-rose hover:underline disabled:opacity-60"
          >
            {t.markAll}
          </button>
        </div>
      ) : null}
      <ul className="divide-y divide-line/70">
        {items.map((n) => (
          <li key={n.id}>
            <button
              type="button"
              onClick={() => {
                if (!n.isRead) void markReadAction(n.id);
                router.push(n.href);
              }}
              className={`flex w-full items-start gap-3.5 px-5 py-4 text-left transition-colors hover:bg-blush/60 sm:px-6 ${n.isRead ? "" : "bg-rose-soft/40"}`}
            >
              <NotificationIcon category={n.category} type={n.type} />
              <span className="min-w-0 flex-1">
                <span className={`block text-[0.95rem] leading-snug text-navy ${n.isRead ? "font-medium" : "font-bold"}`}>{n.title}</span>
                {n.body ? <span className="mt-0.5 block text-sm leading-relaxed text-navy/70">{n.body}</span> : null}
                <span className="mt-1 block text-xs text-muted">{timeAgo(n.createdAt, now, locale)}</span>
              </span>
              {!n.isRead ? <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-rose-btn" aria-hidden="true" /> : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
