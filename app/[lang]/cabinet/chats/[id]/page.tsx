import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { BlockButton } from "@/components/cabinet/block-button";
import { CallButton } from "@/components/cabinet/call-button";
import { ChatMenu } from "@/components/cabinet/chat-menu";
import { ChatWindow } from "@/components/cabinet/chat-window";
import { ShieldCheckIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { hasAcceptedRules } from "@/lib/calls/calls";
import { callPrice, som } from "@/lib/wallet/wallet";
import { getChat, listMessages, markRead } from "@/lib/chat/chat";
import { hasLocale, htmlLang } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

/** Плашки над перепиской — в одном спокойном стиле с шапкой чата */
const notice = "border-b border-line bg-white/95 px-4 py-1.5 text-center text-xs font-medium text-navy/60";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: PageProps<"/[lang]/cabinet/chats/[id]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).chat.metaTitle, robots: { index: false, follow: false } };
}

/** Переписка. Адрес (ID чата) читается внутри Suspense — оболочка кабинета показывается сразу. */
export default function ChatPage({ params }: PageProps<"/[lang]/cabinet/chats/[id]">) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Conversation params={params} />
    </Suspense>
  );
}

async function Conversation({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang, id } = await params;
  if (!hasLocale(lang) || !UUID_RE.test(id)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.chat;
  const user = await requireUser(lang);
  const chat = await getChat(user.id, id);
  if (!chat) notFound();
  const messages = await listMessages(user.id, id);
  const last = messages.at(-1)?.seq ?? 0;
  if (last) await markRead(user.id, id, last);
  const [rulesAccepted, price] = await Promise.all([hasAcceptedRules(user.id), callPrice()]);

  return (
    <div className="space-y-3">
      <Link href={`/${lang}/cabinet/chats`} className="hidden text-sm font-semibold text-rose hover:text-rose-dark lg:inline-flex">
        ← {t.back}
      </Link>
      {/* Телефон: чат на весь экран поверх шапки и вкладок, как в WhatsApp. Компьютер: карточка в кабинете */}
      <section className="fixed inset-0 z-[52] flex h-dvh flex-col overflow-hidden bg-[linear-gradient(180deg,var(--color-cream),var(--color-blush))] lg:static lg:z-auto lg:h-[calc(100dvh-10rem)] lg:min-h-[24rem] lg:rounded-[1.75rem] lg:ring-1 lg:ring-line">
        {/* Шапка: собеседник */}
        <header className="relative z-20 flex items-center gap-2 border-b border-line bg-white/95 px-2 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 backdrop-blur sm:px-4 lg:gap-3 lg:px-5 lg:py-3">
          {/* Назад к списку — только на телефоне (на компьютере ссылка над чатом) */}
          <Link href={`/${lang}/cabinet/chats`} aria-label={t.back} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-navy transition-colors hover:bg-blush hover:text-rose lg:hidden">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </Link>
          <Link href={`/${lang}/cabinet/candidates/${chat.other.profileId}`} className="flex min-w-0 flex-1 items-center gap-3">
            <span className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-blush lg:h-11 lg:w-11 lg:rounded-2xl">
              {chat.other.photoId ? (
                // eslint-disable-next-line @next/next/no-img-element -- приватное фото с проверкой прав
                <img src={`/api/photos/${chat.other.photoId}`} alt="" className="h-full w-full object-cover" draggable={false} />
              ) : (
                <span className="flex h-full w-full items-center justify-center font-display text-lg font-bold text-rose">{chat.other.firstName.slice(0, 1)}</span>
              )}
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 font-display text-lg leading-tight font-bold text-navy">
                <span className="truncate">
                  {chat.other.firstName}
                  {chat.other.age !== null ? <span className="font-semibold text-navy/55">, {chat.other.age}</span> : null}
                </span>
                {chat.other.isVerified ? <ShieldCheckIcon className="h-4 w-4 shrink-0 text-emerald-600" strokeWidth={2.2} /> : null}
              </span>
              <span className="block truncate text-xs text-muted">{chat.other.city ?? t.profile}</span>
            </span>
          </Link>
          {!chat.closed ? <CallButton lang={lang} chatId={chat.id} rulesAccepted={rulesAccepted} disabled={!chat.canWrite} price={som(price)} t={dict.calls} /> : null}
          {!chat.closed ? <ChatMenu lang={lang} chatId={chat.id} profileId={chat.other.profileId} otherUserId={chat.other.userId} name={chat.other.firstName} t={t} candidates={dict.candidates} blockTexts={dict.block} blockedByMe={chat.blockedByMe} wallpaper={chat.wallpaper} canWrite={chat.canWrite} /> : null}
        </header>

        {chat.closed ? <p className={notice}>{t.closedNote}</p> : null}
        {/* Личная блокировка: кто заблокировал — видит, кого и может снять; второму — просто «недоступно» */}
        {!chat.closed && chat.blockedByMe ? (
          <div className={`${notice} flex flex-wrap items-center justify-center gap-x-3 gap-y-1`}>
            {dict.block.byMe.replace("{name}", chat.other.firstName)}
            <BlockButton userId={chat.other.userId} name={chat.other.firstName} blocked t={dict.block} variant="link" />
          </div>
        ) : !chat.closed && chat.blockedByOther ? (
          <p className={notice}>{dict.block.byOther}</p>
        ) : null}
        {/* Вали (ТЗ 3.10): плашка видна обоим; «одобрение вали» — чат закрыт до его согласия */}
        {chat.waitingWali ? (
          <div className={notice}>
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-navy">
              <ShieldCheckIcon className="h-4 w-4 text-rose" strokeWidth={2.2} />
              {dict.wali.chat.waiting}
            </p>
            <p>{dict.wali.chat.waitingText}</p>
          </div>
        ) : chat.waliPresent && !chat.closed ? (
          <p className={`${notice} flex items-center justify-center gap-1.5`}>
            <ShieldCheckIcon className="h-3.5 w-3.5 text-rose" strokeWidth={2.2} />
            {dict.wali.chat.present}
          </p>
        ) : null}

        <ChatWindow chatId={chat.id} initial={messages} initialOtherRead={chat.otherReadSequence} canWrite={chat.canWrite} wallpaper={chat.wallpaper} otherName={chat.other.firstName} locale={htmlLang[lang]} t={t} callEvents={dict.calls.chatEvent} />
      </section>
    </div>
  );
}
