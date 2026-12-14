import type { Metadata } from "next";
import { PausedScreen } from "@/components/cabinet/pause-card";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { LikeActions } from "@/components/cabinet/like-actions";
import { openChatAction } from "../chats/actions";
import { ArrowRightIcon, HeartIcon, ShieldCheckIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { getViewer } from "@/lib/dating/candidates";
import { getLikeCounts, listLikes, type LikeItem, type LikesTab } from "@/lib/dating/likes";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";

type Search = Record<string, string | string[] | undefined>;
const TABS = ["incoming", "sent", "mutual"] as const satisfies readonly LikesTab[];

export async function generateMetadata({ params }: PageProps<"/[lang]/cabinet/likes">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).likes.metaTitle, robots: { index: false, follow: false } };
}

/** Симпатии (ТЗ 3.7, 3.9): три вкладки, ответ взаимностью, вежливый отказ, отзыв своей симпатии. */
export default async function LikesPage({ params, searchParams }: PageProps<"/[lang]/cabinet/likes">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Likes lang={lang} dict={dict} searchParams={searchParams} />
    </Suspense>
  );
}

const STATE_STYLE = {
  pending: "bg-amber-50 text-amber-800",
  declined: "bg-line/60 text-muted",
  expired: "bg-line/60 text-muted",
} as const;

async function Likes({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Search> }) {
  const t = dict.likes;
  const sp = await searchParams;
  const tab: LikesTab = TABS.find((x) => x === sp.tab) ?? "incoming";
  const user = await requireUser(lang);
  const viewer = await getViewer(user.id);
  const base = `/${lang}/cabinet/likes`;

  if (viewer?.paused) return <PausedScreen t={dict.pause} />;
  if (!viewer?.canBrowse) {
    const tc = dict.candidates.locked;
    return (
      <section className="rounded-3xl border border-line bg-white p-8 text-center">
        <h1 className="font-display text-xl font-bold text-navy">{tc.title}</h1>
        <p className="mx-auto mt-2 max-w-md text-muted">{tc.text}</p>
        <Link href={`/${lang}/cabinet/profile`} className="mt-5 inline-flex items-center gap-2 rounded-full bg-rose-btn px-6 py-3 text-sm font-bold text-white shadow-md shadow-rose-btn/25 hover:bg-rose-btn-hover">
          {tc.action}
          <ArrowRightIcon className="h-4 w-4" strokeWidth={2.2} />
        </Link>
      </section>
    );
  }

  const [items, counts] = await Promise.all([listLikes(viewer, user.id, tab, lang), getLikeCounts(user.id)]);
  const badge: Partial<Record<LikesTab, number>> = { incoming: counts.incoming, mutual: counts.mutual };

  return (
    <div className="space-y-6">
      {/* Шапка */}
      <div className="relative rounded-[2rem] bg-[linear-gradient(120deg,var(--color-blush),var(--color-rose-soft))] px-6 py-7 ring-1 ring-line sm:px-8">
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2rem]" aria-hidden="true">
          <HeartIcon className="absolute -right-6 -bottom-8 h-40 w-40 text-white/60" strokeWidth={1.2} />
        </div>
        <div className="relative">
          <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{t.title}</h1>
          <p className="mt-1 max-w-xl text-sm text-navy/70 sm:text-base">{t.subtitle}</p>
        </div>
      </div>

      {/* Вкладки */}
      <nav className="grid grid-cols-3 gap-1 rounded-3xl border border-line bg-white p-1 sm:inline-flex sm:rounded-full">
        {TABS.map((x) => {
          const active = tab === x;
          return (
            <Link
              key={x}
              href={x === "incoming" ? base : `${base}?tab=${x}`}
              aria-current={active ? "page" : undefined}
              className={`flex items-center justify-center gap-1.5 rounded-2xl px-2 py-2 text-center text-xs leading-tight font-semibold transition-colors sm:rounded-full sm:px-4 sm:text-sm sm:whitespace-nowrap ${active ? "bg-rose-btn text-white shadow-md shadow-rose-btn/25" : "text-navy/70 hover:text-rose"}`}
            >
              {t.tabs[x]}
              {badge[x] ? <span className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[0.68rem] font-bold ${active ? "bg-white text-rose-dark" : "bg-rose-soft text-rose-dark"}`}>{badge[x]}</span> : null}
            </Link>
          );
        })}
      </nav>

      {items.length ? (
        <ul className="grid gap-4 sm:grid-cols-2">
          {items.map((it) => (
            <li key={it.profileId}>
              <LikeCard it={it} tab={tab} lang={lang} t={t} verified={dict.candidates.verified} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-[2rem] border border-dashed border-line bg-white/70 px-6 py-14 text-center">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-blush text-rose">
            <HeartIcon className="h-7 w-7" strokeWidth={2} />
          </span>
          <p className="mx-auto mt-4 max-w-sm text-muted">{t.empty[tab]}</p>
          {tab !== "mutual" ? (
            <Link href={`/${lang}/cabinet/candidates`} className="mt-5 inline-flex items-center gap-2 rounded-full bg-rose-btn px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-rose-btn/25 hover:bg-rose-btn-hover">
              {t.toCandidates}
              <ArrowRightIcon className="h-4 w-4" strokeWidth={2.2} />
            </Link>
          ) : null}
        </div>
      )}
    </div>
  );
}

function ago(at: Date, t: Dictionary["likes"]["ago"]) {
  const days = Math.floor((Date.now() - at.getTime()) / 86_400_000);
  return days <= 0 ? t.today : days === 1 ? t.yesterday : t.days.replace("{n}", String(days));
}

function LikeCard({ it, tab, lang, t, verified }: { it: LikeItem; tab: LikesTab; lang: Locale; t: Dictionary["likes"]; verified: string }) {
  const href = `/${lang}/cabinet/candidates/${it.profileId}`;
  const actions =
    tab === "incoming" ? (
      <LikeActions profileId={it.profileId} kind="incoming" t={t} mutualHref={`/${lang}/cabinet/likes?tab=mutual`} />
    ) : tab === "sent" && it.state === "pending" ? (
      <LikeActions profileId={it.profileId} kind="sent" t={t} />
    ) : tab === "mutual" ? (
      <div className="flex flex-wrap items-center gap-2">
        <form action={openChatAction.bind(null, lang, it.profileId)}>
          <button type="submit" className="rounded-full bg-rose-btn px-4 py-2 text-sm font-bold text-white shadow-md shadow-rose-btn/25 hover:bg-rose-btn-hover">
            {t.write}
          </button>
        </form>
        <Link href={href} className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-navy hover:border-rose/40 hover:text-rose">
          {t.open}
        </Link>
      </div>
    ) : null;

  return (
    <article className="flex h-full flex-col gap-3 rounded-[1.75rem] bg-white p-3 shadow-[0_10px_30px_-22px_rgb(var(--shadow-tint)/0.5)] ring-1 ring-line">
      <div className="flex min-w-0 flex-1 gap-3 sm:gap-4">
        <Link href={href} className="relative block h-32 w-24 shrink-0 overflow-hidden rounded-2xl bg-blush sm:h-auto sm:min-h-36 sm:w-32" aria-label={it.firstName}>
          {it.photoId ? (
            // eslint-disable-next-line @next/next/no-img-element -- приватное фото через route handler с проверкой прав
            <img src={`/api/photos/${it.photoId}`} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center font-display text-4xl font-bold text-rose">{it.firstName.slice(0, 1)}</span>
          )}
          {tab === "mutual" ? (
            <span className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-center rounded-full bg-emerald-500 py-1 text-white">
              <HeartIcon className="h-3 w-3" strokeWidth={2.6} />
            </span>
          ) : null}
        </Link>

        <div className="flex min-w-0 flex-1 flex-col gap-2 py-1 pr-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <Link href={href} className="flex items-center gap-1.5 font-display text-lg leading-tight font-bold text-navy hover:text-rose">
                <span className="truncate">
                  {it.firstName}
                  {it.age !== null ? <span className="font-semibold text-navy/55">, {it.age}</span> : null}
                </span>
                {it.isVerified ? <ShieldCheckIcon className="h-4 w-4 shrink-0 text-emerald-600" strokeWidth={2.2} aria-label={verified} /> : null}
              </Link>
              {it.place ? <p className="truncate text-sm text-muted">{it.place}</p> : null}
            </div>
            <span className="shrink-0 text-[0.7rem] font-semibold text-muted">{ago(it.at, t.ago)}</span>
          </div>

          {it.message ? (
            <p className="rounded-2xl bg-blush px-3 py-2 text-sm leading-snug break-words text-navy/85">
              <span className="line-clamp-3 [overflow-wrap:anywhere]">«{it.message}»</span>
            </p>
          ) : null}
          {it.state ? <span className={`self-start rounded-full px-2.5 py-1 text-[0.7rem] font-bold ${STATE_STYLE[it.state]}`}>{t.states[it.state]}</span> : null}
          {it.blurred && it.photoId && tab !== "mutual" ? <p className="text-[0.7rem] text-muted">{t.blurredNote}</p> : null}

          {/* На компьютере кнопки — в колонке с текстом */}
          {actions ? <div className="mt-auto hidden pt-1 sm:block">{actions}</div> : null}
        </div>
      </div>
      {/* На телефоне — под карточкой на всю ширину */}
      {actions ? <div className="sm:hidden">{actions}</div> : null}
    </article>
  );
}
