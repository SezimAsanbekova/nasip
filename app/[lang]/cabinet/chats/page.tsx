import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { ArrowRightIcon, ShieldCheckIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { listChats } from "@/lib/chat/chat";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { openChatAction } from "./actions";

export async function generateMetadata({ params }: PageProps<"/[lang]/cabinet/chats">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).chat.metaTitle, robots: { index: false, follow: false } };
}

/** Список переписок (ТЗ 3.7 «Сообщения»): все взаимные симпатии, сначала свежие. */
export default async function ChatsPage({ params }: PageProps<"/[lang]/cabinet/chats">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="space-y-6">
      <div className="rounded-[2rem] bg-[linear-gradient(120deg,var(--color-blush),var(--color-rose-soft))] px-6 py-7 ring-1 ring-line sm:px-8">
        <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{dict.chat.title}</h1>
        <p className="mt-1 max-w-xl text-sm text-navy/70 sm:text-base">{dict.chat.subtitle}</p>
      </div>
      <Suspense fallback={<PanelSkeleton />}>
        <Chats lang={lang} t={dict.chat} callEvent={dict.calls.listEvent} />
      </Suspense>
    </div>
  );
}

async function Chats({ lang, t, callEvent }: { lang: Locale; t: Dictionary["chat"]; callEvent: string }) {
  const user = await requireUser(lang);
  const chats = await listChats(user.id);
  const time = new Intl.DateTimeFormat(htmlLang[lang], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bishkek" });

  if (!chats.length) {
    return (
      <div className="rounded-[2rem] border border-dashed border-line bg-white/70 px-6 py-14 text-center">
        <p className="mx-auto max-w-sm text-muted">{t.empty}</p>
        <Link href={`/${lang}/cabinet/likes`} className="mt-5 inline-flex items-center gap-2 rounded-full bg-rose-btn px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-rose-btn/25 hover:bg-rose-btn-hover">
          {t.toLikes}
          <ArrowRightIcon className="h-4 w-4" strokeWidth={2.2} />
        </Link>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-line overflow-hidden rounded-[1.75rem] bg-white ring-1 ring-line">
      {chats.map((c) => {
        const inner = (
          <>
            <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-blush">
              {c.photoId ? (
                // eslint-disable-next-line @next/next/no-img-element -- приватное фото через route handler с проверкой прав
                <img src={`/api/photos/${c.photoId}`} alt="" className="h-full w-full object-cover" draggable={false} />
              ) : (
                <span className="flex h-full w-full items-center justify-center font-display text-xl font-bold text-rose">{c.firstName.slice(0, 1)}</span>
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5 font-semibold text-navy">
                  <span className="truncate">
                    {c.firstName}
                    {c.age !== null ? <span className="font-normal text-navy/55">, {c.age}</span> : null}
                  </span>
                  {c.isVerified ? <ShieldCheckIcon className="h-4 w-4 shrink-0 text-emerald-600" strokeWidth={2.2} /> : null}
                </span>
                <span className="shrink-0 text-[0.7rem] text-muted">{time.format(c.at)}</span>
              </span>
              <span className="mt-0.5 flex items-center justify-between gap-2">
                <span className={`truncate text-sm ${c.unread ? "font-semibold text-navy" : "text-muted"}`}>
                  {c.lastSystem && c.lastBody?.startsWith("call:") ? `📹 ${callEvent}` : c.lastSystem ? `🎨 ${t.wallpaper.listEvent}` : c.lastBody ? `${c.lastMine ? `${t.you}: ` : ""}${c.lastBody}` : t.newMatch}
                </span>
                {c.unread ? <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-rose-btn px-1.5 text-[0.68rem] font-bold text-white">{c.unread}</span> : null}
              </span>
            </span>
          </>
        );
        const cls = "flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-blush/60 sm:px-5";
        return (
          <li key={c.profileId}>
            {c.chatId ? (
              <Link href={`/${lang}/cabinet/chats/${c.chatId}`} className={cls}>
                {inner}
              </Link>
            ) : (
              // Чат ещё не открывали — создаётся при первом нажатии
              <form action={openChatAction.bind(null, lang, c.profileId)}>
                <button type="submit" className={cls}>
                  {inner}
                </button>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}
