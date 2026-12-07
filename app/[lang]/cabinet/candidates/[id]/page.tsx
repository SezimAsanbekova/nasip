import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { CandidateActions } from "@/components/cabinet/candidate-actions";
import { ShieldCheckIcon } from "@/components/landing/icons";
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

export default async function CandidatePage({ params }: PageProps<"/[lang]/cabinet/candidates/[id]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="space-y-5">
      <Link href={`/${lang}/cabinet/candidates`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">
        ← {dict.candidates.back}
      </Link>
      <Suspense fallback={<PanelSkeleton />}>
        <Candidate lang={lang} dict={dict} params={params} />
      </Suspense>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-white p-5 sm:p-6">
      <h2 className="mb-3 font-display text-lg font-semibold text-navy">{title}</h2>
      {children}
    </section>
  );
}

function Facts({ rows }: { rows: [string, string | null | undefined][] }) {
  const shown = rows.filter((r): r is [string, string] => Boolean(r[1]));
  if (!shown.length) return null;
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {shown.map(([k, v]) => (
        <div key={k}>
          <dt className="text-muted">{k}</dt>
          <dd className="mt-0.5 font-semibold text-navy">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

async function Candidate({ lang, dict, params }: { lang: Locale; dict: Dictionary; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = dict.candidates;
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

  const blurred = c.genderId === 2 && !c.matched;
  const place = [...new Set([c.city, c.district, c.region].filter((v): v is string => Boolean(v)))].join(", ");
  const madhab = c.madhab === "other" ? c.madhabOther : opt("madhab", c.madhab);
  const languages = [...(c.languages ?? []).filter((l) => l !== "other").map((l) => pf.options.languages[l as keyof typeof pf.options.languages] ?? l), c.languagesOther].filter(Boolean).join(", ");
  const prefs = c.preferences;
  const prefNames = prefs
    ? await Promise.all([
        prisma.regionTranslation.findMany({ where: { regionId: { in: prefs.regions.map((r) => r.regionId) }, languageCode: lang }, select: { name: true } }),
        prisma.nationalityTranslation.findMany({ where: { nationalityId: { in: prefs.nationalities.map((n) => n.nationalityId) }, languageCode: lang }, select: { name: true } }),
      ])
    : null;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-5">
        {/* Фото */}
        <div className="overflow-hidden rounded-3xl border border-line bg-white">
          {c.photos.length ? (
            <div className="flex snap-x snap-mandatory gap-2 overflow-x-auto p-2">
              {c.photos.map((p) => (
                <div key={p.id} className="relative w-[85%] shrink-0 snap-center overflow-hidden rounded-2xl bg-blush sm:w-[60%]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- приватное фото с проверкой прав */}
                  <img src={`/api/photos/${p.id}`} alt="" draggable={false} className="aspect-[4/5] w-full object-cover" />
                  {blurred ? <span className="absolute inset-x-3 bottom-3 rounded-full bg-white/85 px-3 py-1.5 text-center text-xs font-semibold text-navy/80 backdrop-blur">{t.blurredNote}</span> : null}
                </div>
              ))}
            </div>
          ) : (
            <div className="flex aspect-[16/9] items-center justify-center bg-blush text-sm text-muted">{t.noPhoto}</div>
          )}
          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-3xl font-bold text-navy">
                {c.firstName}
                {c.age !== null ? <span className="font-semibold text-navy/60">, {c.age}</span> : null}
              </h1>
              {c.isVerified ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                  <ShieldCheckIcon className="h-3.5 w-3.5" strokeWidth={2.2} />
                  {t.verified}
                </span>
              ) : null}
              <span className="rounded-full bg-rose-soft px-2.5 py-0.5 text-xs font-bold text-rose-dark">{t.match.replace("{n}", String(c.match))}</span>
            </div>
            {place ? <p className="mt-1 text-muted">{place}</p> : null}
          </div>
        </div>

        {c.aboutMe ? (
          <Section title={t.sections.about}>
            <p className="leading-relaxed whitespace-pre-line text-navy/85">{c.aboutMe}</p>
            {c.interests ? <p className="mt-3 text-sm text-muted">{L.interests}: {c.interests}</p> : null}
          </Section>
        ) : null}

        <Section title={t.sections.basic}>
          <Facts rows={[[L.nationalityId, c.nationality], [L.heightCm, c.heightCm ? `${c.heightCm} см` : null], [L.weightKg, c.weightKg ? `${c.weightKg} кг` : null], [L.readyToRelocate, yesNo(c.readyToRelocate)]]} />
        </Section>
        <Section title={t.sections.family}>
          <Facts rows={[[L.maritalStatus, opt("maritalStatus", c.maritalStatus)], [L.childrenCount, c.childrenCount ? String(c.childrenCount) : pf.options.yesNo.no], [L.childrenLiveTogether, c.childrenCount ? yesNo(c.childrenLiveTogether) : null], [L.desiredChildren, opt("desiredChildren", c.desiredChildren)]]} />
        </Section>
        <Section title={t.sections.religion}>
          <Facts rows={[[L.religiousPractice, opt("religiousPractice", c.religiousPractice)], [L.madhab, madhab], [L.quranReading, opt("quranReading", c.quranReading)], [L.hijab, c.genderId === 2 ? opt("hijab", c.hijab) : null], [L.beard, c.genderId === 1 ? opt("beard", c.beard) : null], [L.wifeWork, opt("wifeWork", c.wifeWork)]]} />
        </Section>
        <Section title={t.sections.work}>
          <Facts rows={[[L.education, opt("education", c.education)], [L.occupation, c.occupation], [L.employment, opt("employment", c.employment)], [L.languages, languages || null], [L.housing, opt("housing", c.housing)]]} />
        </Section>
        {prefs ? (
          <Section title={t.sections.partner}>
            <Facts
              rows={[
                [pf.hints.ageRange, `${prefs.minAge}–${prefs.maxAge}`],
                [L.prefRegionIds, prefNames?.[0].length ? prefNames[0].map((r) => r.name).join(", ") : pf.any],
                [L.prefNationalityIds, prefNames?.[1].length ? prefNames[1].map((n) => n.name).join(", ") : pf.any],
                [L.prefMaritalStatuses, prefs.maritalStatuses.length ? prefs.maritalStatuses.map((m) => opt("maritalStatus", m)).join(", ") : pf.any],
                [L.prefAcceptsChildren, prefs.acceptsChildren === null ? pf.any : prefs.acceptsChildren ? pf.options.prefAcceptsChildren.yes : pf.options.prefAcceptsChildren.no],
                [L.prefReligiosity, opt("prefReligiosity", prefs.religiosity ?? "any")],
              ]}
            />
          </Section>
        ) : null}
      </div>

      <aside className="lg:sticky lg:top-24">
        <div className="rounded-3xl border border-line bg-white p-5">
          <CandidateActions profileId={c.id} name={c.firstName} status={{ sent: c.sent, incoming: c.incoming, matched: c.matched }} favorite={c.favorite} hidden={c.hidden} t={t} />
        </div>
      </aside>
    </div>
  );
}
