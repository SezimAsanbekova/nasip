import Link from "next/link";
import { HeartIcon, ShieldCheckIcon } from "@/components/landing/icons";
import type { CandidateCard } from "@/lib/dating/candidates";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import { FavoriteToggle } from "./candidate-actions";

type Texts = Dictionary["candidates"];

/** Кольцо процента совпадения */
function MatchRing({ value, label }: { value: number; label: string }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-white/90 shadow-md backdrop-blur" title={label} aria-label={label}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="18" cy="18" r={r} fill="none" stroke="var(--color-rose-soft)" strokeWidth="3" />
        <circle cx="18" cy="18" r={r} fill="none" stroke="var(--color-rose)" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(value / 100) * c} ${c}`} />
      </svg>
      <span className="relative text-[0.62rem] font-extrabold tracking-tight text-navy tabular-nums">{value}%</span>
    </span>
  );
}

/** Карточка кандидата (ТЗ 3.8): крупное фото (у девушек — размытое до симпатии), имя и возраст поверх фото. */
export function CandidateCardView({ c, href, t, marital, femaleCandidates }: { c: CandidateCard; href: string; t: Texts; marital: Record<string, string>; femaleCandidates: boolean }) {
  const place = [...new Set([c.city, c.region].filter((v): v is string => Boolean(v)))].join(", ");
  const blurred = femaleCandidates && !c.matched;
  const status = c.matched ? t.matched : c.likedMe ? t.likedMe : c.liked ? t.liked : null;

  return (
    <article className="group relative overflow-hidden rounded-[1.75rem] bg-white shadow-[0_12px_35px_-20px_rgb(var(--shadow-tint)/0.45)] ring-1 ring-line transition-[translate,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_24px_50px_-22px_rgb(var(--shadow-tint)/0.55)]">
      <Link href={href} className="block focus-visible:outline-none" aria-label={c.firstName}>
        <div className="relative aspect-[3/4] overflow-hidden bg-blush">
          {c.photoId ? (
            // eslint-disable-next-line @next/next/no-img-element -- приватное фото через route handler с проверкой прав
            <img src={`/api/photos/${c.photoId}`} alt="" draggable={false} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
          ) : (
            <div className="flex h-full items-center justify-center">
              <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white font-display text-4xl font-bold text-rose shadow-sm">{c.firstName.slice(0, 1)}</span>
            </div>
          )}

          {/* Затемнение снизу — под текстом */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-navy/85 via-navy/35 to-transparent" />

          <div className="absolute top-3 left-3">
            <MatchRing value={c.match} label={t.match.replace("{n}", String(c.match))} />
          </div>

          {status ? (
            <span className={`absolute top-[4.25rem] left-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.68rem] font-bold shadow ${c.matched ? "bg-emerald-500 text-white" : "bg-white/90 text-rose-dark"}`}>
              <HeartIcon className="h-3 w-3" strokeWidth={2.4} />
              {status}
            </span>
          ) : null}

          <div className="absolute inset-x-0 bottom-0 p-4 text-white">
            {blurred && c.photoId ? <p className="mb-2 inline-flex rounded-full bg-white/20 px-2.5 py-1 text-[0.65rem] font-semibold backdrop-blur">{t.blurredNote}</p> : null}
            <h3 className="flex items-center gap-1.5 font-display text-xl leading-tight font-bold">
              <span className="truncate">
                {c.firstName}
                {c.age !== null ? <span className="font-semibold text-white/80">, {c.age}</span> : null}
              </span>
              {c.isVerified ? <ShieldCheckIcon className="h-5 w-5 shrink-0 text-emerald-300" strokeWidth={2.2} aria-label={t.verified} /> : null}
            </h3>
            {place ? <p className="mt-0.5 truncate text-sm text-white/85">{place}</p> : null}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 px-4 py-3">
          {[c.nationality, marital[c.maritalStatus]].filter(Boolean).map((chip) => (
            <span key={chip} className="truncate rounded-full bg-blush px-2.5 py-1 text-[0.7rem] font-semibold text-navy/75">
              {chip}
            </span>
          ))}
        </div>
      </Link>
      <div className="absolute top-3 right-3">
        <FavoriteToggle profileId={c.profileId} on={c.favorite} labels={{ on: t.actions.unfavorite, off: t.actions.favorite }} compact />
      </div>
    </article>
  );
}
