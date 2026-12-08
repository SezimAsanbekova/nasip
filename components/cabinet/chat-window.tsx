"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { sendAction } from "@/app/[lang]/cabinet/chats/actions";
import type { ChatMessage } from "@/lib/chat/chat";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

/**
 * Окно переписки. Новые сообщения подтягиваются опросом раз в 3 секунды
 * (пока вкладка видна), своё сообщение появляется сразу.
 */

type Texts = Dictionary["chat"];
const POLL_MS = 3000;
const MAX = 1000;

function CheckMarks({ read }: { read: boolean }) {
  return (
    <svg viewBox="0 0 20 12" className={`h-3 w-5 ${read ? "text-sky-200" : "text-white/70"}`} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m1 6.5 3.5 3.5L11 2" />
      {read ? <path d="m8 9.5.5.5L15 2" /> : null}
    </svg>
  );
}

const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Bishkek" });

export function ChatWindow({
  chatId,
  initial,
  initialOtherRead,
  canWrite: initialCanWrite,
  locale,
  t,
}: {
  chatId: string;
  initial: ChatMessage[];
  initialOtherRead: number;
  canWrite: boolean;
  locale: string;
  t: Texts;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [otherRead, setOtherRead] = useState(initialOtherRead);
  const [canWrite, setCanWrite] = useState(initialCanWrite);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ tone: "warn" | "error"; text: string } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastSeq = messages.reduce((m, x) => Math.max(m, x.seq), 0);
  const lastSeqRef = useRef(lastSeq);
  useEffect(() => {
    lastSeqRef.current = lastSeq;
  }, [lastSeq]);

  // Переписку открыли — сообщения отмечены прочитанными; обновляем цифру непрочитанных в меню
  useEffect(() => {
    const timer = setTimeout(() => router.refresh(), 400);
    return () => clearTimeout(timer);
  }, [router]);

  // Прокрутка вниз при новых сообщениях
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const merge = useCallback((incoming: ChatMessage[]) => {
    if (!incoming.length) return;
    setMessages((prev) => {
      const byId = new Map(prev.map((m) => [m.id, m]));
      for (const m of incoming) byId.set(m.id, m);
      return [...byId.values()].sort((a, b) => a.seq - b.seq);
    });
  }, []);

  // Опрос новых сообщений, пока вкладка видна
  useEffect(() => {
    let stopped = false;
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        let res = await fetch(`/api/chat/${chatId}/messages?after=${lastSeqRef.current}&read=1`, { cache: "no-store" });
        if (res.status === 401) {
          // Истёк короткий вход — продлеваем и повторяем один раз
          const refreshed = await fetch("/api/auth/refresh", { method: "POST" });
          if (!refreshed.ok) return router.refresh();
          res = await fetch(`/api/chat/${chatId}/messages?after=${lastSeqRef.current}&read=1`, { cache: "no-store" });
        }
        if (!res.ok || stopped) return;
        const data = (await res.json()) as { messages: ChatMessage[]; otherReadSequence: number; canWrite: boolean };
        merge(data.messages);
        setOtherRead(data.otherReadSequence);
        setCanWrite(data.canWrite);
      } catch {
        // сеть пропала — следующий опрос попробует снова
      }
    };
    void poll();
    const id = setInterval(poll, POLL_MS);
    const onVisible = () => void poll();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [chatId, merge, router]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setNotice(null);
    try {
      const result = await sendAction(chatId, body, crypto.randomUUID());
      if (result.ok) {
        merge([result.message]);
        setText("");
        if (result.held) setNotice({ tone: "warn", text: t.heldNote });
        else if (result.contactsRemoved) setNotice({ tone: "warn", text: t.contactsRemoved });
      } else {
        if (result.message) merge([result.message]);
        setNotice({ tone: "error", text: t.errors[result.error] });
        // Автоблокировка — кабинет покажет экран блокировки
        if (result.error === "blocked_gross") setTimeout(() => router.refresh(), 1500);
        if (result.error === "closed") setCanWrite(false);
      }
    } catch {
      setNotice({ tone: "error", text: t.errors.network });
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  // Enter — отправить, Shift+Enter — новая строка
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bishkek" });
  const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "Asia/Bishkek" });
  // «Сегодня» / «Вчера» — от времени последнего обновления списка (не вызываем Date.now() при отрисовке)
  const [now] = useState(() => Date.now());
  const today = dayKey(new Date(now).toISOString());
  const yesterday = dayKey(new Date(now - 86_400_000).toISOString());
  const dayLabel = (iso: string) => {
    const k = dayKey(iso);
    return k === today ? t.today : k === yesterday ? t.yesterday : date.format(new Date(iso));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={listRef} className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4 sm:px-5" aria-live="polite">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 py-10 text-center">
            <p className="font-display text-lg font-bold text-navy">{t.noMessages}</p>
            <p className="max-w-xs text-sm text-muted">{t.rules}</p>
          </div>
        ) : null}
        {messages.map((m, i) => {
          const showDay = i === 0 || dayKey(messages[i - 1].createdAt) !== dayKey(m.createdAt);
          const failed = m.status === "blocked";
          const held = m.status === "flagged" || m.status === "pending";
          return (
            <div key={m.id}>
              {showDay ? (
                <p className="my-3 text-center">
                  <span className="rounded-full bg-white/80 px-3 py-1 text-[0.7rem] font-semibold text-muted ring-1 ring-line">{dayLabel(m.createdAt)}</span>
                </p>
              ) : null}
              <div className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[80%] rounded-3xl px-4 py-2.5 text-[0.95rem] leading-snug break-words whitespace-pre-wrap shadow-sm ${
                    m.mine
                      ? failed
                        ? "rounded-br-lg bg-red-50 text-red-800 ring-1 ring-red-200"
                        : held
                          ? "rounded-br-lg bg-amber-50 text-amber-900 ring-1 ring-amber-200"
                          : "rounded-br-lg bg-rose-btn text-white"
                      : "rounded-bl-lg bg-white text-navy ring-1 ring-line"
                  }`}
                >
                  {m.body}
                  <span className={`mt-1 flex items-center justify-end gap-1 text-[0.65rem] ${m.mine && !failed && !held ? "text-white/80" : "text-muted"}`}>
                    {time.format(new Date(m.createdAt))}
                    {m.mine ? failed ? <span className="font-bold">· {t.notDelivered}</span> : held ? <span className="font-bold">· {t.held}</span> : <CheckMarks read={otherRead >= m.seq} /> : null}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-line bg-white/90 px-3 pt-3 pb-3 backdrop-blur sm:px-5">
        {notice ? (
          <p role="status" className={`mb-2 rounded-2xl px-3.5 py-2 text-xs font-medium ${notice.tone === "error" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-900"}`}>
            {notice.text}
          </p>
        ) : null}
        {canWrite ? (
          <form onSubmit={send} className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, MAX))}
              onKeyDown={onKey}
              rows={1}
              maxLength={MAX}
              placeholder={t.placeholder}
              aria-label={t.placeholder}
              className="max-h-40 min-h-12 flex-1 resize-none rounded-3xl border border-line bg-cream px-4 py-3 text-navy outline-none [field-sizing:content] focus:border-rose focus:ring-4 focus:ring-rose/15"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              aria-label={t.send}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-rose-btn text-white shadow-md shadow-rose-btn/30 transition-[background-color,transform] hover:bg-rose-btn-hover active:scale-95 disabled:opacity-50"
            >
              {sending ? (
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 translate-x-px" aria-hidden="true">
                  <path d="M5 12h13M12 5l7 7-7 7" />
                </svg>
              )}
            </button>
          </form>
        ) : (
          <p className="rounded-2xl bg-blush px-4 py-3 text-center text-sm text-muted">{t.cantWrite}</p>
        )}
        {canWrite ? (
          <p className="mt-1.5 flex justify-between gap-3 px-1 text-[0.68rem] text-muted">
            <span>{t.hint}</span>
            {text.length > 800 ? <span className="tabular-nums">{t.counter.replace("{n}", String(text.length))}</span> : null}
          </p>
        ) : null}
      </div>
    </div>
  );
}
