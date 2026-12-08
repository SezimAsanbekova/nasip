import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { ArrowRightIcon, CheckIcon, HeartIcon, PlayIcon, ShieldCheckIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { getCabinetHome, getProfileOverview, type ProfileOverview } from "@/lib/cabinet";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { getSettingNumber } from "@/lib/settings";
import { isWaliAccount } from "@/lib/wali/wali";

/** Профиль (ТЗ 3.7): как меня видят другие, статус проверки, фото, анкета. */

type Texts = Dictionary["cabinet"]["home"];
type ProfileTexts = Dictionary["profileForm"];

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

const STATUS_STYLE = {
  draft: "bg-blush text-navy/70 ring-line",
  pending: "bg-sky-50 text-sky-800 ring-sky-200",
  pendingHidden: "bg-amber-50 text-amber-800 ring-amber-200",
  approved: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  rejected: "bg-red-50 text-red-700 ring-red-200",
  changes_requested: "bg-amber-50 text-amber-800 ring-amber-200",
} as const;

const PHOTO_STATUS = {
  pending: "bg-amber-50/95 text-amber-800",
  approved: "bg-emerald-50/95 text-emerald-700",
  rejected: "bg-red-50/95 text-red-700",
} as const;

function Card({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-white p-5 sm:p-6">
      {title ? (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold text-navy">{title}</h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

function PrivatePhoto({ id, className }: { id: string; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- приватный файл через route handler с проверкой владельца
  return <img src={`/api/cabinet/photos/${id}`} alt="" className={className} draggable={false} />;
}

/** Карточка анкеты глазами кандидата: только опубликованное и только одобренные фото. */
function PreviewCard({ p, t, pf }: { p: ProfileOverview; t: Texts; pf: ProfileTexts }) {
  const photo = p.photos.find((ph) => ph.status === "approved" && ph.isPrimary) ?? p.photos.find((ph) => ph.status === "approved");
  // Город и область; если совпадают (Бишкек, Бишкек) — один раз
  const place = [...new Set([p.city, p.region].filter((v): v is string => Boolean(v)).map((v) => v.trim()))].join(", ");
  const facts = [
    p.nationality,
    p.heightCm ? `${p.heightCm} см` : null,
    p.occupation,
    p.religiousPractice ? `${pf.labels.religiousPractice}: ${(pf.options.religiousPractice as Record<string, string>)[p.religiousPractice] ?? p.religiousPractice}` : null,
    pf.options.maritalStatus[p.maritalStatus],
  ].filter((v): v is string => Boolean(v));

  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-white">
      <div className="relative aspect-[4/3] bg-blush sm:aspect-[16/9]">
        {photo ? (
          <PrivatePhoto id={photo.id} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-3xl font-bold text-rose shadow-sm">{p.firstName.slice(0, 1)}</span>
            <span className="max-w-60 text-sm">{p.photos.length ? t.photoPending : t.noPhoto}</span>
          </div>
        )}
        <span className="absolute top-3 left-3 rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-navy shadow-sm backdrop-blur">{t.previewBadge}</span>
      </div>
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-2xl font-bold text-navy">
            {p.firstName}
            {p.age !== null ? <span className="font-semibold text-navy/60">, {p.age}</span> : null}
          </h2>
          {p.isVerified ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
              <ShieldCheckIcon className="h-3.5 w-3.5" strokeWidth={2.2} />
              {t.verified}
            </span>
          ) : null}
        </div>
        {place ? <p className="mt-0.5 text-sm text-muted">{place}</p> : null}
        {facts.length ? (
          <ul className="mt-4 flex flex-wrap gap-2">
            {facts.map((f) => (
              <li key={f} className="rounded-full bg-blush px-3 py-1 text-xs font-semibold text-navy/80">
                {f}
              </li>
            ))}
          </ul>
        ) : null}
        {p.aboutMe ? <p className="mt-4 line-clamp-4 text-sm leading-relaxed text-navy/80">{p.aboutMe}</p> : null}
      </div>
    </div>
  );
}

async function Profile({ lang, t, pf }: { lang: Locale; t: Texts; pf: ProfileTexts }) {
  const user = await requireUser(lang);
  // У вали нет анкеты — его главная страница «Подопечные»
  if (await isWaliAccount(user.id)) redirect(`/${lang}/cabinet/guardian`);
  const [p, home, slaHours] = await Promise.all([getProfileOverview(user.id, lang), getCabinetHome(user.id), getSettingNumber("profile_moderation_sla_hours")]);
  if (!p) notFound();
  const statusKey = p.status === "pending" && !p.visible ? "pendingHidden" : p.status;
  const editHref = `/${lang}/cabinet/profile`;
  const approved = p.status === "approved";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{fill(t.greeting, { name: user.firstName ?? "" })}</h1>
          <p className="mt-1 text-muted">{t.subtitle}</p>
        </div>
        {p.submitted ? (
          <Link href={editHref} className="inline-flex items-center gap-2 rounded-full bg-rose-btn px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-rose-btn/25 transition-colors hover:bg-rose-btn-hover">
            {t.editProfile}
            <ArrowRightIcon className="h-4 w-4" strokeWidth={2.2} />
          </Link>
        ) : null}
      </div>

      {!p.submitted ? (
        // Анкета ещё не отправлена — главное действие на странице
        <section className="rounded-3xl bg-[linear-gradient(120deg,var(--color-rose-dark),var(--color-rose),var(--color-rose-light))] p-6 text-white shadow-lg shadow-rose/20 sm:p-8">
          <h2 className="font-display text-2xl font-bold">{t.startTitle}</h2>
          <p className="mt-2 max-w-xl text-white/90">{t.startText}</p>
          <div className="mt-5 max-w-sm">
            <div className="flex justify-between text-xs font-semibold text-white/85">
              <span>{fill(t.completion, { percent: p.completion })}</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/30">
              <div className="h-full rounded-full bg-white" style={{ width: `${p.completion}%` }} />
            </div>
          </div>
          <Link href={editHref} className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-bold text-rose-dark shadow-md transition-transform hover:-translate-y-0.5">
            {p.completion > 0 ? t.continueProfile : t.fillProfile}
            <ArrowRightIcon className="h-4 w-4" strokeWidth={2.4} />
          </Link>
        </section>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          {p.submitted ? <PreviewCard p={p} t={t} pf={pf} /> : null}

          <Card
            title={t.photosTitle}
            action={
              <Link href={`${editHref}?step=photos`} className="text-sm font-semibold text-rose hover:text-rose-dark">
                {t.managePhotos} →
              </Link>
            }
          >
            {p.photos.length ? (
              <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {p.photos.map((ph) => (
                  <li key={ph.id} className={`relative overflow-hidden rounded-2xl ${ph.isPrimary ? "ring-2 ring-rose" : "ring-1 ring-line"}`}>
                    <PrivatePhoto id={ph.id} className={`aspect-[4/5] w-full object-cover ${ph.status === "rejected" ? "opacity-50 grayscale" : ""}`} />
                    <span className={`absolute inset-x-1.5 bottom-1.5 rounded-full px-2 py-0.5 text-center text-[0.65rem] font-bold shadow-sm ${PHOTO_STATUS[ph.status]}`}>{pf.photos.status[ph.status]}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-2xl bg-blush/70 px-4 py-3 text-sm text-navy/80">{t.noPhotosYet}</p>
            )}
            <p className="mt-3 text-xs text-muted">{p.genderId === 2 ? pf.photos.privacy : pf.photos.privacyMale}</p>
          </Card>
        </div>

        <aside className="space-y-6">
          <Card title={t.profileTitle}>
            <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ring-1 ${STATUS_STYLE[statusKey]}`}>{t.status[statusKey]}</span>
            <p className="mt-3 text-sm text-navy/80">{fill(t.statusText[statusKey], { hours: slaHours ?? 24 })}</p>
            {p.remark ? <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{fill(pf.reason, { reason: p.remark })}</p> : null}
            <div className="mt-4">
              <p className="text-xs font-semibold text-muted">{fill(t.completion, { percent: p.completion })}</p>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-blush" role="progressbar" aria-valuenow={p.completion} aria-valuemin={0} aria-valuemax={100} aria-label={t.profileTitle}>
                <div className="h-full rounded-full bg-rose-btn" style={{ width: `${p.completion}%` }} />
              </div>
              {p.completion < 100 && p.submitted ? <p className="mt-2 text-xs text-muted">{t.completionHint}</p> : null}
            </div>
          </Card>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
            <Card>
              <p className="flex items-center gap-2 text-sm font-semibold text-muted">
                <PlayIcon className="h-4 w-4 text-rose" strokeWidth={2} />
                {t.callsTitle}
              </p>
              {approved ? (
                <p className="mt-2 font-display text-3xl font-bold text-navy tabular-nums">{fill(t.callsValue, { left: home.callsLeft, limit: home.callLimit })}</p>
              ) : (
                <p className="mt-2 text-sm text-navy/70">{t.callsLocked}</p>
              )}
            </Card>
            <Card>
              <p className="flex items-center gap-2 text-sm font-semibold text-muted">
                <HeartIcon className="h-4 w-4 text-rose" strokeWidth={2} />
                {t.likesTitle}
              </p>
              {home.newLikes > 0 ? (
                <Link href={`/${lang}/cabinet/likes`} className="mt-2 flex items-center justify-between gap-2 font-display text-3xl font-bold text-navy tabular-nums hover:text-rose">
                  {home.newLikes}
                  <ArrowRightIcon className="h-5 w-5 text-rose" strokeWidth={2.2} />
                </Link>
              ) : (
                <p className="mt-2 text-sm text-navy/70">{t.likesNone}</p>
              )}
            </Card>
          </div>

          <Card title={t.moreTitle}>
            <ul className="space-y-3">
              {t.more.map((item) => (
                <li key={item.title} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blush text-rose">
                    <CheckIcon className="h-3.5 w-3.5" strokeWidth={2.6} />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-navy">
                      {item.title} <span className="ml-1 rounded-full bg-blush px-2 py-0.5 text-[0.65rem] font-bold text-muted">{t.soon}</span>
                    </p>
                    <p className="text-xs text-muted">{item.text}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}

export default async function CabinetProfilePage({ params }: PageProps<"/[lang]/cabinet">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Profile lang={lang} t={dict.cabinet.home} pf={dict.profileForm} />
    </Suspense>
  );
}
