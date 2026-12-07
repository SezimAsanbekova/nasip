import Link from "next/link";
import { HeartIcon, ShieldCheckIcon } from "@/components/landing/icons";
import type { CandidateCard } from "@/lib/dating/candidates";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import { FavoriteToggle } from "./candidate-actions";

type Texts = Dictionary["candidates"];

/** Карточка кандидата (ТЗ 3.8): фото (у девушек — размытое), имя, возраст, город, процент совпадения. */
export function CandidateCardView({ c, href, t, marital, femaleCandidates }: { c: CandidateCard; href: string; t: Texts; marital: Record<string, string>; femaleCandidates: boolean }) {
  const place = [...new Set([c.city, c.region].filter((v): v is string => Boolean(v)))].join(", ");
  const blurred = femaleCandidates && !c.matched;
  const matchTone = c.match >= 80 ? "bg-emerald-500" : c.match >= 50 ? "bg-rose-btn" : "bg-navy/60";

  return (
    <article className="group relative overflow-hidden rounded-3xl border border-line bg-white transition-[translate,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_20px_45px_-22px_rgb(var(--shadow-tint)/0.45)]">
      <Link href={href} className="block focus-visible:outline-none" aria-label={c.firstName}>
        <div className="relative aspect-[4/5] overflow-hidden bg-blush">
          {c.photoId ? (
            // eslint-disable-next-line @next/next/no-img-element -- приватное фото через route handler с проверкой прав
            <img src={`/api/photos/${c.photoId}`} alt="" draggable={false} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-muted">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-3xl font-bold text-rose shadow-sm">{c.firstName.slice(0, 1)}</span>
              <span className="text-xs">{t.noPhoto}</span>
            </div>
          )}
          <span className={`absolute top-3 left-3 rounded-full px-2.5 py-1 text-xs font-bold text-white shadow ${matchTone}`}>{t.match.replace("{n}", String(c.match))}</span>
          {blurred && c.photoId ? (
            <span className="absolute inset-x-3 bottom-3 rounded-full bg-white/85 px-3 py-1.5 text-center text-[0.7rem] font-semibold text-navy/80 backdrop-blur">{t.blurredNote}</span>
          ) : null}
        </div>
        <div className="p-4">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate font-display text-lg font-bold text-navy">
              {c.firstName}
              {c.age !== null ? <span className="font-semibold text-navy/60">, {c.age}</span> : null}
            </h3>
            {c.isVerified ? <ShieldCheckIcon className="h-4.5 w-4.5 shrink-0 text-emerald-600" strokeWidth={2.2} aria-label={t.verified} /> : null}
          </div>
          {place ? <p className="truncate text-sm text-muted">{place}</p> : null}
          <p className="mt-1 truncate text-xs text-navy/70">{[c.nationality, marital[c.maritalStatus]].filter(Boolean).join(" · ")}</p>
          {c.matched || c.likedMe || c.liked ? (
            <p className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.7rem] font-bold ${c.matched ? "bg-emerald-50 text-emerald-700" : "bg-rose-soft text-rose-dark"}`}>
              <HeartIcon className="h-3.5 w-3.5" strokeWidth={2.2} />
              {c.matched ? t.matched : c.likedMe ? t.likedMe : t.liked}
            </p>
          ) : null}
        </div>
      </Link>
      <div className="absolute top-2.5 right-2.5">
        <FavoriteToggle profileId={c.profileId} on={c.favorite} labels={{ on: t.actions.unfavorite, off: t.actions.favorite }} compact />
      </div>
    </article>
  );
}
