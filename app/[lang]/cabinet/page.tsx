import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { ArrowRightIcon, CheckIcon, HeartIcon, ShieldCheckIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { getCabinetHome, getProfileOverview, type CabinetHome, type ProfileOverview } from "@/lib/cabinet";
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

function PrivatePhoto({ id, className }: { id: string; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- приватный файл через route handler с проверкой владельца
  return <img src={`/api/cabinet/photos/${id}`} alt="" className={className} draggable={false} />;
}

function PinIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}

function PencilIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" />
    </svg>
  );
}

function LockIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function PauseIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" className={className} aria-hidden="true">
      <path d="M9 6v12M15 6v12" />
    </svg>
  );
}

/** Цифра с подписью в шапке профиля (как «публикации / подписчики» в Instagram) */
function Stat({ value, label, href }: { value: string | number; label: string; href?: string }) {
  const inner = (
    <>
      <span className="block font-display text-[1.35rem] leading-tight font-bold text-navy tabular-nums">{value}</span>
      <span className="block text-[0.72rem] font-medium text-muted">{label}</span>
    </>
  );
  return href ? (
    <Link href={href} className="flex-1 py-1 text-center transition-colors hover:bg-blush">
      {inner}
    </Link>
  ) : (
    <div className="flex-1 py-1 text-center">{inner}</div>
  );
}

/**
 * Шапка профиля в стиле соцсетей: обложка с приветствием, круглое фото в цветном кольце,
 * имя, место, статус и три цифры. Это и есть «как вас видят кандидаты» — без лишнего текста.
 */
function ProfileHeader({ p, t, home, greeting, editHref, likesHref, statusKey }: { p: ProfileOverview; t: Texts; home: CabinetHome; greeting: string; editHref: string; likesHref: string; statusKey: keyof Texts["status"] }) {
  const photo = p.photos.find((ph) => ph.status === "approved" && ph.isPrimary) ?? p.photos.find((ph) => ph.status === "approved") ?? p.photos[0];
  const place = [...new Set([p.city, p.region].filter((v): v is string => Boolean(v)).map((v) => v.trim()))].join(", ");
  const live = p.visible && (p.status === "approved" || p.status === "pending");
  return (
    <section className="overflow-hidden rounded-[2rem] bg-white shadow-[0_18px_45px_-28px_rgb(var(--shadow-tint)/0.55)] ring-1 ring-line">
      {/* Обложка */}
      <div className="relative h-28 overflow-hidden bg-[linear-gradient(120deg,var(--color-rose-dark),var(--color-rose),var(--color-rose-light))] px-5 pt-4 sm:h-32">
        <div className="pointer-events-none absolute -top-10 -right-8 h-40 w-40 rounded-full bg-white/20 blur-2xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-16 left-1/3 h-36 w-36 rounded-full bg-white/15 blur-2xl" aria-hidden="true" />
        <HeartIcon className="pointer-events-none absolute top-5 right-6 h-10 w-10 rotate-12 text-white/25" strokeWidth={1.6} />
        <HeartIcon className="pointer-events-none absolute top-14 right-20 h-6 w-6 -rotate-12 text-white/20" strokeWidth={1.8} />
        <p className="relative font-display text-[1.05rem] font-semibold text-white/95">{greeting}</p>
      </div>

      <div className="px-5 pb-5 sm:px-6">
        <div className="-mt-12 flex items-end justify-between gap-3">
          {/* Фото в цветном кольце */}
          <span className="relative rounded-full bg-[conic-gradient(from_200deg,var(--color-rose-light),var(--color-rose),var(--color-rose-dark),var(--color-rose-light))] p-[3px] shadow-lg shadow-rose/20">
            <span className="block h-24 w-24 overflow-hidden rounded-full bg-blush ring-4 ring-white">
              {photo ? (
                <PrivatePhoto id={photo.id} className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center font-display text-4xl font-bold text-rose">{p.firstName.slice(0, 1)}</span>
              )}
            </span>
          </span>
          {p.submitted ? (
            <Link href={editHref} className="relative mb-1 inline-flex items-center gap-1.5 rounded-full bg-blush px-4 py-2 text-sm font-semibold text-navy transition-colors hover:bg-rose-soft hover:text-rose-dark">
              <PencilIcon className="h-4 w-4" />
              {t.editProfile}
            </Link>
          ) : null}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <h1 className="font-display text-2xl leading-tight font-bold text-navy">
            {p.firstName}
            {p.age !== null ? <span className="font-semibold text-navy/55">, {p.age}</span> : null}
          </h1>
          {p.isVerified ? <ShieldCheckIcon className="h-5 w-5 text-emerald-600" strokeWidth={2.2} aria-label={t.verified} /> : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          {place ? (
            <span className="inline-flex items-center gap-1">
              <PinIcon className="h-4 w-4 text-rose" />
              {place}
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className={`h-2 w-2 rounded-full ${live ? "bg-emerald-500" : statusKey === "rejected" ? "bg-red-500" : "bg-amber-400"}`} />
            <span className={live ? "text-emerald-700" : "text-navy/70"}>{t.status[statusKey]}</span>
          </span>
        </div>

        {/* Цифры */}
        <div className="mt-4 flex divide-x divide-line overflow-hidden rounded-2xl bg-cream/70 ring-1 ring-line [&>*]:py-2.5">
          <Stat value={home.newLikes} label={t.statLikes} href={likesHref} />
          <Stat value={p.status === "approved" ? `${home.callsLeft}/${home.callLimit}` : "—"} label={t.statCalls} />
          <Stat value={`${p.completion}%`} label={t.statProfile} href={editHref} />
        </div>
      </div>
    </section>
  );
}

/** Коротко о себе: «таблетки» фактов и пара строк текста */
function AboutCard({ p, t, pf }: { p: ProfileOverview; t: Texts; pf: ProfileTexts }) {
  const facts = [
    p.nationality,
    p.heightCm ? `${p.heightCm} см` : null,
    p.occupation,
    p.religiousPractice ? `${pf.labels.religiousPractice}: ${(pf.options.religiousPractice as Record<string, string>)[p.religiousPractice] ?? p.religiousPractice}` : null,
    pf.options.maritalStatus[p.maritalStatus],
  ].filter((v): v is string => Boolean(v));
  if (!facts.length && !p.aboutMe) return null;
  return (
    <section className="rounded-[1.75rem] bg-white p-5 ring-1 ring-line sm:p-6">
      <h2 className="text-xs font-bold tracking-wider text-muted uppercase">{t.aboutTitle}</h2>
      {facts.length ? (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {facts.map((f) => (
            <li key={f} className="rounded-full bg-blush px-3 py-1 text-[0.78rem] font-semibold text-navy/80">
              {f}
            </li>
          ))}
        </ul>
      ) : null}
      {p.aboutMe ? <p className="mt-3 line-clamp-3 text-[0.92rem] leading-relaxed text-navy/75">{p.aboutMe}</p> : null}
    </section>
  );
}

/** Шаги «Путь к никаху»: пройденные — с галочкой, текущий — подсвечен */
function Journey({ t, done }: { t: Texts; done: number }) {
  return (
    <section className="rounded-[1.75rem] bg-white p-5 ring-1 ring-line sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold text-navy">{t.pathTitle}</h2>
        <span className="rounded-full bg-blush px-2.5 py-1 text-xs font-bold text-rose-dark tabular-nums">
          {done}/{t.path.length}
        </span>
      </div>
      <ol className="mt-4">
        {t.path.map((step, i) => {
          const passed = i < done;
          const current = i === done;
          const last = i === t.path.length - 1;
          return (
            <li key={step} className="relative flex gap-3 pb-3.5 last:pb-0">
              {!last ? <span className={`absolute top-7 bottom-0 left-[0.8125rem] w-0.5 ${passed ? "bg-rose-btn" : "bg-line"}`} aria-hidden="true" /> : null}
              <span
                className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  passed ? "bg-rose-btn text-white" : current ? "bg-white text-rose-dark ring-2 ring-rose-btn" : "bg-cream text-muted ring-1 ring-line"
                }`}
              >
                {passed ? <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                {current ? <span className="absolute inset-0 animate-ping rounded-full ring-2 ring-rose-btn/40" aria-hidden="true" /> : null}
              </span>
              <span className={`pt-1 text-sm ${passed ? "font-medium text-navy/60" : current ? "font-bold text-navy" : "text-muted"}`}>
                {step}
                {current ? <span className="ml-2 rounded-full bg-rose-btn px-2 py-0.5 text-[0.65rem] font-bold text-white">{t.pathNow}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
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
  // Сколько шагов пути пройдено: регистрация → анкета и фото → проверка → симпатия → чат и звонок
  const done = 1 + (p.submitted && p.photos.length ? 1 : 0) + (p.status === "approved" ? 1 : 0) + (home.hasMatch ? 1 : 0) + (home.hasCall ? 1 : 0);
  // Плашка со статусом — только когда нужно что-то знать или сделать (одобрена — достаточно точки в шапке)
  const showStatus = p.submitted && (p.status !== "approved" || p.remark);
  const icons = [ShieldCheckIcon, LockIcon, PauseIcon];

  return (
    <div className="space-y-4 sm:space-y-5">
      <ProfileHeader p={p} t={t} home={home} greeting={fill(t.greeting, { name: user.firstName ?? p.firstName })} editHref={editHref} likesHref={`/${lang}/cabinet/likes`} statusKey={statusKey} />

      {!p.submitted ? (
        // Анкета ещё не отправлена — главное действие на странице
        <section className="rounded-[1.75rem] bg-[linear-gradient(120deg,var(--color-rose-dark),var(--color-rose),var(--color-rose-light))] p-6 text-white shadow-lg shadow-rose/20 sm:p-8">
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

      {showStatus ? (
        <div className={`rounded-2xl px-4 py-3 text-sm ring-1 ${STATUS_STYLE[statusKey]}`}>
          <p>{fill(t.statusText[statusKey], { hours: slaHours ?? 24 })}</p>
          {p.remark ? <p className="mt-1 font-semibold">{fill(pf.reason, { reason: p.remark })}</p> : null}
        </div>
      ) : null}

      <div className="grid items-start gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4 sm:space-y-5">
          {p.submitted ? <AboutCard p={p} t={t} pf={pf} /> : null}

          {/* Фото сеткой, как в Instagram */}
          <section className="rounded-[1.75rem] bg-white p-5 ring-1 ring-line sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xs font-bold tracking-wider text-muted uppercase">{t.photosTitle}</h2>
              <Link href={`${editHref}?step=photos`} className="text-sm font-semibold text-rose hover:text-rose-dark">
                {t.managePhotos}
              </Link>
            </div>
            <ul className="mt-3 grid grid-cols-3 gap-1.5 sm:grid-cols-5">
              {p.photos.map((ph) => (
                <li key={ph.id} className={`relative overflow-hidden rounded-xl ${ph.isPrimary ? "ring-2 ring-rose ring-offset-1" : ""}`}>
                  <PrivatePhoto id={ph.id} className={`aspect-square w-full object-cover ${ph.status === "rejected" ? "opacity-50 grayscale" : ""}`} />
                  {ph.status !== "approved" ? (
                    <span className={`absolute inset-x-1 bottom-1 rounded-full px-1.5 py-0.5 text-center text-[0.6rem] font-bold shadow-sm ${PHOTO_STATUS[ph.status]}`}>{pf.photos.status[ph.status]}</span>
                  ) : null}
                </li>
              ))}
              {p.photos.length < 5 ? (
                <li>
                  <Link href={`${editHref}?step=photos`} className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line text-muted transition-colors hover:border-rose/50 hover:text-rose">
                    <span className="text-2xl leading-none">+</span>
                    <span className="text-[0.7rem] font-semibold">{t.addPhoto}</span>
                  </Link>
                </li>
              ) : null}
            </ul>
            <p className="mt-3 flex items-start gap-1.5 text-xs text-muted">
              <LockIcon className="mt-px h-3.5 w-3.5 shrink-0" />
              {p.genderId === 2 ? pf.photos.privacy : pf.photos.privacyMale}
            </p>
          </section>
        </div>

        <aside className="space-y-4 sm:space-y-5">
          <Journey t={t} done={done} />

          {/* Скоро — компактно, без длинных описаний */}
          <section className="rounded-[1.75rem] bg-white p-5 ring-1 ring-line sm:p-6">
            <h2 className="text-xs font-bold tracking-wider text-muted uppercase">{t.moreTitle}</h2>
            <ul className="mt-3 grid grid-cols-3 gap-2">
              {t.more.map((item, i) => {
                const Icon = icons[i] ?? CheckIcon;
                return (
                  <li key={item.title} className="flex flex-col items-center gap-1.5 rounded-2xl bg-cream/70 px-2 py-3 text-center ring-1 ring-line" title={item.text}>
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-blush text-rose">
                      <Icon className="h-4.5 w-4.5" strokeWidth={2} />
                    </span>
                    <span className="text-[0.72rem] leading-tight font-semibold text-navy">{item.title}</span>
                    <span className="rounded-full bg-white px-1.5 py-px text-[0.6rem] font-bold text-muted ring-1 ring-line">{t.soon}</span>
                  </li>
                );
              })}
            </ul>
          </section>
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
