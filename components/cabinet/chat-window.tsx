"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  sendAction,
  typingAction,
  wallpaperAction,
} from "@/app/[lang]/cabinet/chats/actions";
import {
  DARK_WALLPAPERS,
  isWallpaper,
  WALLPAPERS,
  type WallpaperKey,
} from "@/lib/chat/wallpapers";
import { callEventText } from "@/lib/calls/format";
import { VideoIcon } from "./call-icons";
import { EmojiPicker } from "./emoji-picker";
import { WALLPAPER_EVENT } from "./wallpaper-picker";
import type { ChatMessage } from "@/lib/chat/chat";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

/**
 * Окно переписки. Новые сообщения подтягиваются опросом раз в 3 секунды
 * (пока вкладка видна), своё сообщение появляется сразу.
 */

type Texts = Dictionary["chat"];
const POLL_MS = 2000;
/** «Печатает…» отправляем не чаще раза в 3 секунды */
const TYPING_EVERY_MS = 3000;

/** Сообщение только из 1–3 эмодзи — показываем крупно, без «пузыря» (как в мессенджерах) */
const EMOJI_ONLY =
  /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\u200d|\ufe0f|\s){1,24}$/u;
const isBigEmoji = (text: string) =>
  EMOJI_ONLY.test(text) &&
  !/[0-9#*]/.test(text) &&
  [...new Intl.Segmenter().segment(text.trim())].length <= 3;
const MAX = 1000;

function CheckMarks({
  read,
  muted = false,
}: {
  read: boolean;
  muted?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 20 12"
      className={`h-3 w-5 ${muted ? (read ? "text-sky-500" : "text-muted") : read ? "text-sky-200" : "text-white/70"}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m1 6.5 3.5 3.5L11 2" />
      {read ? <path d="m8 9.5.5.5L15 2" /> : null}
    </svg>
  );
}

function DayChip({ label }: { label: string }) {
  return (
    <p className="my-3 text-center">
      <span className="rounded-lg bg-white/90 px-2.5 py-1 text-[0.72rem] font-medium text-navy/60 shadow-[0_1px_0.5px_rgb(0_0_0/0.13)]">
        {label}
      </span>
    </p>
  );
}

const dayKey = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Bishkek" });

export function ChatWindow({
  chatId,
  initial,
  initialOtherRead,
  canWrite: initialCanWrite,
  wallpaper: initialWallpaper,
  otherName,
  locale,
  t,
  callEvents,
}: {
  chatId: string;
  initial: ChatMessage[];
  initialOtherRead: number;
  canWrite: boolean;
  wallpaper: string | null;
  otherName: string;
  locale: string;
  t: Texts;
  /** Тексты отметок о видеозвонках */
  callEvents: Record<
    "completed" | "missed" | "declined" | "cancelled" | "failed",
    string
  >;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  const [otherRead, setOtherRead] = useState(initialOtherRead);
  const [otherTyping, setOtherTyping] = useState(false);
  /** Служебное сообщение, у которого человек нажал «Убрать у себя» */
  const [removedAt, setRemovedAt] = useState<string | null>(null);
  const [wallpaper, setWallpaper] = useState<WallpaperKey>(
    isWallpaper(initialWallpaper) ? initialWallpaper : "default",
  );
  const dark = DARK_WALLPAPERS.includes(wallpaper);

  // Фон выбран в меню чата — меняем сразу
  useEffect(() => {
    const on = (e: Event) => {
      const key = (e as CustomEvent<string>).detail;
      if (isWallpaper(key)) setWallpaper(key);
    };
    window.addEventListener(WALLPAPER_EVENT, on);
    return () => window.removeEventListener(WALLPAPER_EVENT, on);
  }, []);
  const typingSentAt = useRef(0);
  const [canWrite, setCanWrite] = useState(initialCanWrite);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "warn" | "error";
    text: string;
  } | null>(null);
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
  }, [messages.length, otherTyping]);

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
        let res = await fetch(
          `/api/chat/${chatId}/messages?after=${lastSeqRef.current}&read=1`,
          { cache: "no-store" },
        );
        if (res.status === 401) {
          // Истёк короткий вход — продлеваем и повторяем один раз
          const refreshed = await fetch("/api/auth/refresh", {
            method: "POST",
          });
          if (!refreshed.ok) return router.refresh();
          res = await fetch(
            `/api/chat/${chatId}/messages?after=${lastSeqRef.current}&read=1`,
            { cache: "no-store" },
          );
        }
        if (!res.ok || stopped) return;
        const data = (await res.json()) as {
          messages: ChatMessage[];
          otherReadSequence: number;
          otherTyping: boolean;
          wallpaper: string | null;
          canWrite: boolean;
        };
        merge(data.messages);
        // Собеседник поставил фон «для обоих» — у нас он тоже меняется
        if (data.messages.some((m) => m.kind === "system" && !m.mine))
          setWallpaper(
            isWallpaper(data.wallpaper) ? data.wallpaper : "default",
          );
        setOtherRead(data.otherReadSequence);
        setOtherTyping(data.otherTyping && !data.messages.some((m) => !m.mine));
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

  /** Набираю текст — собеседник увидит «печатает…» */
  const onType = (value: string) => {
    setText(value.slice(0, MAX));
    const now = Date.now();
    if (value.trim() && now - typingSentAt.current > TYPING_EVERY_MS) {
      typingSentAt.current = now;
      void typingAction(chatId, true);
    } else if (!value.trim() && typingSentAt.current) {
      typingSentAt.current = 0;
      void typingAction(chatId, false);
    }
  };

  /** Эмодзи — в место курсора */
  const insertEmoji = (emoji: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = (text.slice(0, start) + emoji + text.slice(end)).slice(0, MAX);
    onType(next);
    requestAnimationFrame(() => {
      el?.focus();
      const pos = start + emoji.length;
      el?.setSelectionRange(pos, pos);
    });
  };

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setNotice(null);
    try {
      const result = await sendAction(chatId, body, crypto.randomUUID());
      typingSentAt.current = 0;
      if (result.ok) {
        merge([result.message]);
        setText("");
        if (result.held) setNotice({ tone: "warn", text: t.heldNote });
        else if (result.contactsRemoved)
          setNotice({ tone: "warn", text: t.contactsRemoved });
      } else {
        if (result.message) merge([result.message]);
        setNotice({ tone: "error", text: t.errors[result.error] });
        // Автоблокировка — кабинет покажет экран блокировки
        if (result.error === "blocked_gross")
          setTimeout(() => router.refresh(), 1500);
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

  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Bishkek",
  });
  const date = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    timeZone: "Asia/Bishkek",
  });
  // «Сегодня» / «Вчера» — от времени последнего обновления списка (не вызываем Date.now() при отрисовке)
  const [now] = useState(() => Date.now());
  const today = dayKey(new Date(now).toISOString());
  const yesterday = dayKey(new Date(now - 86_400_000).toISOString());
  const lastSystemId = messages.findLast((m) => m.kind === "system")?.id;
  const showDay = (i: number) =>
    i === 0 ||
    dayKey(messages[i - 1].createdAt) !== dayKey(messages[i].createdAt);
  const dayLabel = (iso: string) => {
    const k = dayKey(iso);
    return k === today
      ? t.today
      : k === yesterday
        ? t.yesterday
        : date.format(new Date(iso));
  };

  return (
    <div
      className="flex min-h-0 flex-1 flex-col transition-[background] duration-300"
      style={WALLPAPERS[wallpaper]}
    >
      <div
        ref={listRef}
        className="flex-1 overflow-y-auto px-2.5 py-3 sm:px-5"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="mx-auto flex h-full max-w-sm flex-col items-center justify-center gap-2 py-10 text-center">
            {/* Подложка — чтобы текст читался на любом фоне */}
            <div
              className={`rounded-3xl px-5 py-4 backdrop-blur ${dark ? "bg-navy/50" : "bg-white/75"}`}
            >
              <p
                className={`font-display text-lg font-bold ${dark ? "text-white" : "text-navy"}`}
              >
                {t.noMessages}
              </p>
              <p
                className={`mt-1 max-w-xs text-sm ${dark ? "text-white/75" : "text-muted"}`}
              >
                {t.rules}
              </p>
            </div>
          </div>
        ) : null}
        {messages.map((m, i) => {
          if (m.kind === "system" && m.body.startsWith("call:")) {
            const text = callEventText(m.body, callEvents);
            const missed =
              !m.body.startsWith("call:completed") ||
              text === callEvents.failed;
            return (
              <div key={m.id}>
                {showDay(i) ? <DayChip label={dayLabel(m.createdAt)} /> : null}
                <div className="my-2 flex justify-center">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[0.72rem] font-medium shadow-[0_1px_0.5px_rgb(0_0_0/0.13)] ${dark ? "bg-navy/70 text-white" : "bg-white text-navy/75"}`}
                  >
                    <VideoIcon
                      className={`h-3.5 w-3.5 ${missed ? "text-red-500" : dark ? "text-white/70" : "text-muted"}`}
                    />
                    {text}
                    <span className={dark ? "text-white/55" : "text-muted"}>
                      {time.format(new Date(m.createdAt))}
                    </span>
                  </span>
                </div>
              </div>
            );
          }
          if (m.kind === "system") {
            const key = m.body.startsWith("wallpaper:")
              ? m.body.slice("wallpaper:".length)
              : "";
            const name = isWallpaper(key) ? t.wallpaper.names[key] : key;
            const isReset = key === "default";
            const text = m.mine
              ? isReset
                ? t.wallpaper.resetByMe
                : t.wallpaper.changedByMe.replace("{name}", name)
              : (isReset
                  ? t.wallpaper.resetByOther
                  : t.wallpaper.changedByOther
                )
                  .replace("{who}", otherName)
                  .replace("{name}", name);
            return (
              <div key={m.id}>
                {showDay(i) ? <DayChip label={dayLabel(m.createdAt)} /> : null}
                <div className="my-2 flex flex-col items-center gap-1 text-center">
                  <span
                    className={`rounded-lg px-2.5 py-1 text-[0.72rem] font-medium shadow-[0_1px_0.5px_rgb(0_0_0/0.13)] ${dark ? "bg-navy/70 text-white" : "bg-white text-navy/75"}`}
                  >
                    🎨 {text}
                  </span>
                  {!m.mine &&
                  !isReset &&
                  m.id === lastSystemId &&
                  wallpaper !== "default" &&
                  removedAt !== m.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        setRemovedAt(m.id);
                        setWallpaper("default");
                        void wallpaperAction(chatId, "default", false);
                      }}
                      className={`text-xs font-semibold underline-offset-2 hover:underline ${dark ? "text-white/80" : "text-rose"}`}
                    >
                      {t.wallpaper.removeMine}
                    </button>
                  ) : removedAt === m.id ? (
                    <span
                      className={`text-xs ${dark ? "text-white/70" : "text-muted"}`}
                    >
                      {t.wallpaper.removed}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          }
          const failed = m.status === "blocked";
          const held = m.status === "flagged" || m.status === "pending";
          // Подряд идущие сообщения одного человека прижаты друг к другу; «хвостик» — только у первого
          const prev = messages[i - 1];
          const first =
            showDay(i) ||
            !prev ||
            prev.kind === "system" ||
            prev.mine !== m.mine;
          const stamp = (
            <>
              {time.format(new Date(m.createdAt))}
              {m.mine ? (
                failed ? (
                  <span className="font-bold">· {t.notDelivered}</span>
                ) : held ? (
                  <span className="font-bold">· {t.held}</span>
                ) : (
                  <CheckMarks read={otherRead >= m.seq} muted />
                )
              ) : null}
            </>
          );
          return (
            <div key={m.id} className={first ? "mt-2" : "mt-0.5"}>
              {showDay(i) ? <DayChip label={dayLabel(m.createdAt)} /> : null}
              <div
                className={`flex ${m.mine ? "justify-end" : "justify-start"}`}
              >
                {isBigEmoji(m.body) && !failed && !held ? (
                  <div
                    className={`max-w-[80%] px-1 ${m.mine ? "text-right" : "text-left"}`}
                  >
                    <span className="block text-5xl leading-tight">
                      {m.body}
                    </span>
                    <span
                      className={`mt-0.5 inline-flex items-center gap-1 rounded-full px-1.5 text-[0.65rem] ${dark ? "bg-navy/50 text-white/80" : "bg-white/80 text-muted"}`}
                    >
                      {stamp}
                    </span>
                  </div>
                ) : (
                  <div
                    className={`relative max-w-[82%] rounded-[1.1rem] px-3 py-1.5 text-[0.95rem] leading-snug [overflow-wrap:anywhere] whitespace-pre-wrap text-navy shadow-[0_1px_0.5px_rgb(0_0_0/0.13)] sm:max-w-[70%] ${
                      m.mine
                        ? `${first ? "rounded-tr-[0.3rem]" : ""} ${failed ? "bg-red-50 text-red-800" : held ? "bg-amber-50 text-amber-900" : "bg-rose-soft"}`
                        : `${first ? "rounded-tl-[0.3rem]" : ""} bg-white`
                    }`}
                  >
                    {m.body}
                    {/* Место под время в последней строке — время стоит справа в той же строке, как в WhatsApp */}
                    <span
                      className={`inline-block ${m.mine ? (failed || held ? "w-32" : "w-[4.25rem]") : "w-10"}`}
                      aria-hidden="true"
                    />
                    <span className="absolute right-2.5 bottom-1 flex items-center gap-0.5 text-[0.65rem] leading-none text-navy/45">
                      {stamp}
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {otherTyping ? (
          <div className="flex justify-start pt-1" aria-live="polite">
            <div className="mt-2 flex items-center gap-2 rounded-[1.1rem] rounded-tl-[0.3rem] bg-white px-3.5 py-2.5 shadow-[0_1px_0.5px_rgb(0_0_0/0.13)]">
              <span className="flex gap-1" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="h-2 w-2 animate-bounce rounded-full bg-rose/70"
                    style={{ animationDelay: `${i * 150}ms` }}
                  />
                ))}
              </span>
              <span className="text-xs text-muted">{t.typing}</span>
            </div>
          </div>
        ) : null}
      </div>

      <div className="px-2 pt-1 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:px-4 lg:pb-3">
        {notice ? (
          <p
            role="status"
            className={`mb-2 rounded-2xl px-3.5 py-2 text-xs font-medium shadow-[0_1px_2px_rgb(0_0_0/0.15)] ${notice.tone === "error" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-900"}`}
          >
            {notice.text}
          </p>
        ) : null}
        {canWrite ? (
          <form onSubmit={send} className="flex items-end gap-1.5 sm:gap-2">
            <div className="flex min-w-0 flex-1 items-end rounded-[1.6rem] bg-white shadow-[0_1px_2px_rgb(0_0_0/0.15)]">
              <EmojiPicker onPick={insertEmoji} label={t.emoji} />
              <textarea
                ref={inputRef}
                value={text}
                onChange={(e) => onType(e.target.value)}
                onBlur={() => {
                  if (typingSentAt.current) {
                    typingSentAt.current = 0;
                    void typingAction(chatId, false);
                  }
                }}
                onKeyDown={onKey}
                rows={1}
                maxLength={MAX}
                placeholder={t.placeholder}
                aria-label={t.placeholder}
                className="max-h-40 min-h-12 min-w-0 flex-1 resize-none bg-transparent py-3 pr-4 text-navy outline-none [field-sizing:content] placeholder:text-navy/40"
              />
            </div>
            <button
              type="submit"
              disabled={sending || !text.trim()}
              aria-label={t.send}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-rose-btn text-white shadow-[0_1px_2px_rgb(0_0_0/0.2)] transition-[background-color,transform] hover:bg-rose-btn-hover active:scale-95 disabled:bg-rose-btn"
            >
              {sending ? (
                <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-5 w-5 translate-x-px"
                  aria-hidden="true"
                >
                  <path d="M5 12h13M12 5l7 7-7 7" />
                </svg>
              )}
            </button>
          </form>
        ) : (
          <p className="rounded-2xl bg-white/90 px-4 py-3 text-center text-sm text-muted shadow-[0_1px_2px_rgb(0_0_0/0.15)]">
            {t.cantWrite}
          </p>
        )}
        {/* Только счётчик для длинного сообщения — подсказка о правилах не нужна под полем */}
        {canWrite && text.length > 800 ? (
          <p className="mt-1 px-3 text-right text-[0.68rem] text-navy/50 tabular-nums">
            {t.counter.replace("{n}", String(text.length))}
          </p>
        ) : null}
      </div>
    </div>
  );
}
