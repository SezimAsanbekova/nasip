import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { CandidateActions } from "@/components/cabinet/candidate-actions";
import { CandidateGallery } from "@/components/cabinet/candidate-gallery";
import { CheckIcon, CrescentIcon, HeartIcon, HomeIcon, RingsIcon, ShieldCheckIcon, SparkIcon, UsersIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { getCandidate, getViewer } from "@/lib/dating/candidates";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { prisma } from "@/lib/prisma";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: PageProps<"/[lang]/cabinet/candidates/[id]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).candidates.metaTitle, robots: { index: false, follow: false } };
}

/** Адрес страницы (язык и ID анкеты) читается внутри Suspense — оболочка кабинета показывается сразу. */
export default function CandidatePage({ params }: PageProps<"/[lang]/cabinet/candidates/[id]">) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <CandidateRoute params={params} />
    </Suspense>
  );
}

async function CandidateRoute({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="space-y-5">
      <Link href={`/${lang}/cabinet/candidates`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">
        ← {dict.candidates.back}
      </Link>
      <Candidate lang={lang} dict={dict} params={params} />
    </div>
  );
}

type IconProps = { className?: string; strokeWidth?: number };

/** Карточка-раздел с цветным значком в заголовке */
function Panel({ title, icon, className = "", children }: { title: string; icon: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`rounded-[1.75rem] bg-white p-5 shadow-[0_10px_30px_-22px_rgb(var(--shadow-tint)/0.5)] ring-1 ring-line sm:p-6 ${className}`}>
      <h2 className="mb-4 flex items-center gap-3 font-display text-lg font-bold text-navy">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-soft text-rose">{icon}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Строки «название — значение»; пустые не показываются */
function Rows({ rows }: { rows: [string, string | null | undefined][] }) {
  const shown = rows.filter((r): r is [string, string] => Boolean(r[1]));
  if (!shown.length) return <p className="text-sm text-muted">—</p>;
  return (
    <dl className="divide-y divide-line/70">
      {shown.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
          <dt className="text-sm text-muted">{k}</dt>
          <dd className="text-right text-sm font-semibold text-navy">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Tags({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((x) => (
        <li key={x} className="rounded-full bg-blush px-3 py-1.5 text-xs font-semibold text-navy/80 ring-1 ring-line">
          {x}
        </li>
      ))}
    </ul>
  );
}

/** Большое кольцо совпадения */
function MatchRing({ value, label }: { value: number; label: string }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      <div className="relative flex h-20 w-20 items-center justify-center">
        <svg viewBox="0 0 80 80" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
          <circle cx="40" cy="40" r={r} fill="none" stroke="white" strokeWidth="7" />
          <circle cx="40" cy="40" r={r} fill="none" stroke="var(--color-rose)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(value / 100) * c} ${c}`} />
        </svg>
        <p className="relative font-display text-lg font-extrabold tracking-tight text-navy tabular-nums">{value}%</p>
      </div>
      <p className="text-[0.65rem] font-bold tracking-wide text-muted uppercase">{label}</p>
    </div>
  );
}

function Check({ ok }: { ok: boolean }) {
  return ok ? (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
      <CheckIcon className="h-3 w-3" strokeWidth={3.2} />
    </span>
  ) : (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-line text-[0.7rem] font-bold text-muted">–</span>
  );
}

/** Мелкие значки для фактов (свои, чтобы не тянуть набор иконок) */
const I = {
  globe: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={p.strokeWidth ?? 2} strokeLinecap="round" className={p.className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" />
    </svg>
  ),
  ruler: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={p.strokeWidth ?? 2} strokeLinecap="round" className={p.className} aria-hidden="true">
      <path d="M4 17 17 4l3 3L7 20Z" />
      <path d="m8 13 1.5 1.5M11 10l1.5 1.5M14 7l1.5 1.5" />
    </svg>
  ),
  cap: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={p.strokeWidth ?? 2} strokeLinecap="round" strokeLinejoin="round" className={p.className} aria-hidden="true">
      <path d="m2 9 10-5 10 5-10 5Z" />
      <path d="M6 11v5c2 2 10 2 12 0v-5" />
    </svg>
  ),
  briefcase: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={p.strokeWidth ?? 2} strokeLinecap="round" strokeLinejoin="round" className={p.className} aria-hidden="true">
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18" />
    </svg>
  ),
  pin: (p: IconProps) => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={p.strokeWidth ?? 2} strokeLinecap="round" strokeLinejoin="round" className={p.className} aria-hidden="true">
      <path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Z" />
      <circle cx="12" cy="9" r="2.5" />
    </svg>
  ),
};

async function Candidate({ lang, dict, params }: { lang: Locale; dict: Dictionary; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = dict.candidates;
  const td = t.detail;
  const pf = dict.profileForm;
  const L = pf.labels;
  const o = pf.options as Record<string, Record<string, string>>;
  const opt = (field: string, v: string | null | undefined) => (v ? (o[field]?.[v] ?? v) : null);
  const yesNo = (v: boolean | null | undefined) => (v === null || v === undefined ? null : v ? pf.options.yesNo.yes : pf.options.yesNo.no);

  const user = await requireUser(lang);
  const viewer = await getViewer(user.id);
  if (!viewer?.canBrowse || !UUID_RE.test(id)) notFound();
  const c = await getCandidate(viewer, user.id, id, lang);
  if (!c) {
    return <p className="rounded-3xl border border-line bg-white px-6 py-10 text-center text-muted">{t.notFound}</p>;
  }

  const female = c.genderId === 2;
  const blurred = female && !c.matched;
  const place = [...new Set([c.city, c.district, c.region].filter((v): v is string => Boolean(v)))].join(", ");
  const madhab = c.madhab === "other" ? c.madhabOther : opt("madhab", c.madhab);
  const languages = [...(c.languages ?? []).filter((l) => l !== "other").map((l) => pf.options.languages[l as keyof typeof pf.options.languages] ?? l), ...(c.languagesOther ? [c.languagesOther] : [])];
  const interests = (c.interests ?? "").split(/[,;]/).map((x) => x.trim()).filter(Boolean);
  const prefs = c.preferences;
  const prefNames = prefs
    ? await Promise.all([
        prisma.regionTranslation.findMany({ where: { regionId: { in: prefs.regions.map((r) => r.regionId) }, languageCode: lang }, select: { name: true } }),
        prisma.nationalityTranslation.findMany({ where: { nationalityId: { in: prefs.nationalities.map((n) => n.nationalityId) }, languageCode: lang }, select: { name: true } }),
      ])
    : null;

  const quick: { icon: ReactNode; label: string; value: string | null }[] = [
    { icon: <I.globe className="h-4.5 w-4.5" />, label: L.nationalityId, value: c.nationality },
    { icon: <I.ruler className="h-4.5 w-4.5" />, label: L.heightCm, value: c.heightCm ? `${c.heightCm} см` : null },
    { icon: <CrescentIcon className="h-4.5 w-4.5" strokeWidth={2} />, label: L.religiousPractice, value: opt("religiousPractice", c.religiousPractice) },
    { icon: <I.cap className="h-4.5 w-4.5" />, label: L.education, value: opt("education", c.education) },
    { icon: <RingsIcon className="h-4.5 w-4.5" strokeWidth={2} />, label: L.maritalStatus, value: opt("maritalStatus", c.maritalStatus) },
    { icon: <I.briefcase className="h-4.5 w-4.5" />, label: L.occupation, value: c.occupation },
  ];

  const partner: string[] = prefs
    ? [
        `${pf.hints.ageRange}: ${prefs.minAge}–${prefs.maxAge}`,
        ...(prefNames?.[0].length ? prefNames[0].map((r) => r.name) : []),
        ...(prefNames?.[1].length ? prefNames[1].map((n) => n.name) : []),
        ...prefs.maritalStatuses.map((m) => opt("maritalStatus", m) ?? m),
        ...(prefs.acceptsChildren === false ? [pf.options.prefAcceptsChildren.no] : prefs.acceptsChildren ? [pf.options.prefAcceptsChildren.yes] : []),
        ...(prefs.religiosity && prefs.religiosity !== "any" ? [opt("prefReligiosity", prefs.religiosity) ?? prefs.religiosity] : []),
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* ---------- Главный блок: фото + кто это + действия ---------- */}
      <section className="overflow-hidden rounded-[2rem] bg-white shadow-[0_24px_60px_-30px_rgb(var(--shadow-tint)/0.55)] ring-1 ring-line">
        <div className="grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <div className="bg-cream lg:min-h-[34rem]">
            <CandidateGallery photos={c.photos.map((p) => p.id)} name={c.firstName} blurred={blurred} blurredNote={t.blurredNote} emptyNote={t.noPhoto} />
          </div>

          <div className="relative flex flex-col gap-6 bg-[linear-gradient(150deg,var(--color-cream)_0%,var(--color-blush)_55%,var(--color-rose-soft)_100%)] p-6 sm:p-8">
            <div className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full bg-white/60 blur-3xl" />

            <div className="relative flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {c.isVerified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1 text-xs font-bold text-white shadow-sm">
                      <ShieldCheckIcon className="h-3.5 w-3.5" strokeWidth={2.4} />
                      {t.verified}
                    </span>
                  ) : null}
                  {c.onlineRecently ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      {t.online}
                    </span>
                  ) : null}
                </div>
                <h1 className="mt-2 font-display text-3xl leading-tight font-extrabold break-words text-navy sm:text-4xl">
                  {c.firstName}
                  {c.age !== null ? <span className="font-bold text-navy/45">, {c.age}</span> : null}
                </h1>
                {place ? (
                  <p className="mt-2 flex items-center gap-1.5 text-navy/70">
                    <I.pin className="h-4.5 w-4.5 shrink-0 text-rose" />
                    {place}
                  </p>
                ) : null}
              </div>
              <MatchRing value={c.match} label={td.matchLabel} />
            </div>

            {/* Быстрые факты */}
            <ul className="relative grid gap-2.5 sm:grid-cols-2">
              {quick
                .filter((q) => q.value)
                .map((q) => (
                  <li key={q.label} className="flex min-w-0 items-center gap-3 overflow-hidden rounded-2xl bg-white/80 px-3.5 py-3 ring-1 ring-white backdrop-blur">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-soft text-rose">{q.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs leading-tight font-semibold break-words text-muted">{q.label}</span>
                      <span className="mt-0.5 block text-sm leading-snug font-bold break-words text-navy">{q.value}</span>
                    </span>
                  </li>
                ))}
            </ul>

            {/* Цитата «О себе» — первые строки */}
            {c.aboutMe ? (
              <blockquote className="relative rounded-2xl bg-white/70 px-5 py-4 text-[0.95rem] leading-relaxed text-navy/85 italic ring-1 ring-white">
                <span className="absolute -top-3 left-4 font-display text-5xl leading-none text-rose/40 not-italic" aria-hidden="true">“</span>
                <span className="line-clamp-3">{c.aboutMe}</span>
              </blockquote>
            ) : null}

            <div className="relative mt-auto">
              <CandidateActions profileId={c.id} name={c.firstName} status={{ sent: c.sent, incoming: c.incoming, matched: c.matched }} favorite={c.favorite} hidden={c.hidden} t={t} lang={lang} />
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Подробности ---------- */}
      <div className="grid items-start gap-5 lg:grid-cols-3">
        {c.aboutMe ? (
          <Panel title={t.sections.about} icon={<HeartIcon className="h-4.5 w-4.5" strokeWidth={2.2} />} className="lg:col-span-2">
            <p className="leading-relaxed whitespace-pre-line text-navy/85">{c.aboutMe}</p>
            {interests.length ? (
              <div className="mt-5">
                <p className="mb-2 text-xs font-bold tracking-wide text-muted uppercase">{L.interests}</p>
                <Tags items={interests} />
              </div>
            ) : null}
          </Panel>
        ) : null}

        {/* Почему совпадение такое */}
        <Panel title={td.matchTitle} icon={<SparkIcon className="h-4.5 w-4.5" strokeWidth={2.2} />} className={c.aboutMe ? "" : "lg:col-span-3"}>
          <div className="space-y-5">
            {[
              { title: td.fitsYou, items: c.fitsMe },
              { title: td.youFit, items: c.fitsThem },
            ].map((block) => (
              <div key={block.title}>
                <p className="mb-2 text-xs font-bold tracking-wide text-muted uppercase">{block.title}</p>
                {block.items.length ? (
                  <ul className="space-y-2">
                    {block.items.map((x) => (
                      <li key={x.key} className="flex items-center gap-2.5 text-sm text-navy">
                        <Check ok={x.ok} />
                        {td.criteria[x.key]}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">{td.noCriteria}</p>
                )}
              </div>
            ))}
          </div>
        </Panel>

        <Panel title={t.sections.religion} icon={<CrescentIcon className="h-4.5 w-4.5" strokeWidth={2.2} />}>
          <Rows rows={[[L.religiousPractice, opt("religiousPractice", c.religiousPractice)], [L.madhab, madhab], [L.quranReading, opt("quranReading", c.quranReading)], [L.hijab, female ? opt("hijab", c.hijab) : null], [L.beard, female ? null : opt("beard", c.beard)], [L.wifeWork, opt("wifeWork", c.wifeWork)]]} />
        </Panel>

        <Panel title={t.sections.family} icon={<HomeIcon className="h-4.5 w-4.5" strokeWidth={2.2} />}>
          <Rows rows={[[L.maritalStatus, opt("maritalStatus", c.maritalStatus)], [L.childrenCount, c.childrenCount ? String(c.childrenCount) : pf.options.yesNo.no], [L.childrenLiveTogether, c.childrenCount ? yesNo(c.childrenLiveTogether) : null], [L.desiredChildren, opt("desiredChildren", c.desiredChildren)], [L.housing, opt("housing", c.housing)], [L.readyToRelocate, yesNo(c.readyToRelocate)]]} />
        </Panel>

        <Panel title={t.sections.work} icon={<I.briefcase className="h-4.5 w-4.5" strokeWidth={2.2} />}>
          <Rows rows={[[L.education, opt("education", c.education)], [L.occupation, c.occupation], [L.employment, opt("employment", c.employment)], [L.weightKg, c.weightKg ? `${c.weightKg} кг` : null]]} />
          {languages.length ? (
            <div className="mt-4">
              <p className="mb-2 text-xs font-bold tracking-wide text-muted uppercase">{L.languages}</p>
              <Tags items={languages} />
            </div>
          ) : null}
        </Panel>

        {partner.length ? (
          <section className="relative overflow-hidden rounded-[1.75rem] bg-[linear-gradient(120deg,var(--color-rose-dark),var(--color-rose),var(--color-rose-light))] p-6 text-white shadow-lg shadow-rose/20 lg:col-span-3 sm:p-7">
            <div className="pointer-events-none absolute -right-10 -bottom-16 h-48 w-48 rounded-full bg-white/15 blur-2xl" />
            <h2 className="relative flex items-center gap-3 font-display text-lg font-bold">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/20">
                <UsersIcon className="h-4.5 w-4.5" strokeWidth={2.2} />
              </span>
              {t.sections.partner}
            </h2>
            <ul className="relative mt-4 flex flex-wrap gap-2">
              {partner.map((x) => (
                <li key={x} className="rounded-full bg-white/20 px-3.5 py-1.5 text-sm font-semibold backdrop-blur">
                  {x}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </div>
  );
}
