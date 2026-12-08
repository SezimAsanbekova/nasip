import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { CandidateCardView } from "@/components/cabinet/candidate-card";
import { CandidateFilters, ResultsFade, SortSelect } from "@/components/cabinet/candidate-filters";
import { ArrowRightIcon, HeartIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { getViewer, listCandidates, PAGE_SIZE, type CandidateFilters as Filters } from "@/lib/dating/candidates";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { OPTIONS } from "@/lib/profile/fields";
import { prisma } from "@/lib/prisma";

type Search = Record<string, string | string[] | undefined>;

export async function generateMetadata({ params }: PageProps<"/[lang]/cabinet/candidates">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).candidates.metaTitle, robots: { index: false, follow: false } };
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const int = (v: string, min: number, max: number) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseFilters(sp: Search): Filters {
  const pick = <T extends string>(v: string, allowed: readonly T[]) => (allowed as readonly string[]).includes(v) ? (v as T) : undefined;
  return {
    ageFrom: int(one(sp.ageFrom), 18, 99),
    ageTo: int(one(sp.ageTo), 18, 99),
    region: UUID_RE.test(one(sp.region)) ? one(sp.region) : undefined,
    nationality: UUID_RE.test(one(sp.nationality)) ? one(sp.nationality) : undefined,
    marital: pick(one(sp.marital), OPTIONS.maritalStatus),
    children: pick(one(sp.children), ["yes", "no"] as const),
    prayer: pick(one(sp.prayer), OPTIONS.religiousPractice),
    hijab: pick(one(sp.hijab), OPTIONS.hijab),
    education: pick(one(sp.education), OPTIONS.education),
    verified: one(sp.verified) === "1",
    online: one(sp.online) === "1",
    sort: pick(one(sp.sort), ["match", "new", "online"] as const) ?? "match",
    view: pick(one(sp.view), ["all", "favorites", "hidden"] as const) ?? "all",
    page: int(one(sp.page), 1, 999) ?? 1,
  };
}

/** Ссылка с текущими фильтрами и изменёнными параметрами. */
function hrefWith(base: string, sp: Search, changes: Record<string, string | null>) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string" && v) params.set(k, v);
  for (const [k, v] of Object.entries(changes)) {
    if (v) params.set(k, v);
    else params.delete(k);
  }
  const q = params.toString();
  return q ? `${base}?${q}` : base;
}

export default async function CandidatesPage({ params, searchParams }: PageProps<"/[lang]/cabinet/candidates">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Candidates lang={lang} dict={dict} searchParams={searchParams} />
    </Suspense>
  );
}

async function Candidates({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Search> }) {
  const t = dict.candidates;
  const pf = dict.profileForm;
  const sp = await searchParams;
  const user = await requireUser(lang);
  const viewer = await getViewer(user.id);
  const base = `/${lang}/cabinet/candidates`;

  if (!viewer?.canBrowse) {
    return (
      <section className="rounded-3xl border border-line bg-white p-8 text-center">
        <h2 className="font-display text-xl font-bold text-navy">{t.locked.title}</h2>
        <p className="mx-auto mt-2 max-w-md text-muted">{t.locked.text}</p>
        <Link href={`/${lang}/cabinet/profile`} className="mt-5 inline-flex items-center gap-2 rounded-full bg-rose-btn px-6 py-3 text-sm font-bold text-white shadow-md shadow-rose-btn/25 hover:bg-rose-btn-hover">
          {t.locked.action}
          <ArrowRightIcon className="h-4 w-4" strokeWidth={2.2} />
        </Link>
      </section>
    );
  }

  const f = parseFilters(sp);
  const [{ cards, total, counts }, regions, nationalities] = await Promise.all([
    listCandidates(viewer, user.id, f, lang),
    prisma.region.findMany({ where: { isActive: true, parentId: null }, orderBy: { sortOrder: "asc" }, select: { id: true, translations: { where: { languageCode: lang }, select: { name: true } } } }),
    prisma.nationality.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" }, select: { id: true, translations: { where: { languageCode: lang }, select: { name: true } } } }),
  ]);
  const femaleCandidates = viewer.genderId === 1;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // Выбранные фильтры — «таблетками» с крестиком
  const regionName = (id?: string) => regions.find((r) => r.id === id)?.translations[0]?.name;
  const natName = (id?: string) => nationalities.find((n) => n.id === id)?.translations[0]?.name;
  const chips: { key: string[]; label: string }[] = [];
  if (f.ageFrom || f.ageTo) chips.push({ key: ["ageFrom", "ageTo"], label: `${t.filters.age}: ${f.ageFrom ?? 18}–${f.ageTo ?? 99}` });
  if (f.region) chips.push({ key: ["region"], label: regionName(f.region) ?? t.filters.region });
  if (f.nationality) chips.push({ key: ["nationality"], label: natName(f.nationality) ?? t.filters.nationality });
  if (f.marital) chips.push({ key: ["marital"], label: pf.options.maritalStatus[f.marital as keyof typeof pf.options.maritalStatus] });
  if (f.children) chips.push({ key: ["children"], label: f.children === "yes" ? t.filters.childrenYes : t.filters.childrenNo });
  if (f.prayer) chips.push({ key: ["prayer"], label: `${t.filters.prayer}: ${pf.options.religiousPractice[f.prayer as keyof typeof pf.options.religiousPractice]}` });
  if (f.hijab) chips.push({ key: ["hijab"], label: `${t.filters.hijab}: ${pf.options.hijab[f.hijab as keyof typeof pf.options.hijab]}` });
  if (f.education) chips.push({ key: ["education"], label: pf.options.education[f.education as keyof typeof pf.options.education] });
  if (f.verified) chips.push({ key: ["verified"], label: t.filters.verified });
  if (f.online) chips.push({ key: ["online"], label: t.filters.online });

  const keep = Object.fromEntries(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""));
  const options = {
    regions: regions.map((r) => ({ value: r.id, label: r.translations[0]?.name ?? r.id })),
    nationalities: nationalities.map((n) => ({ value: n.id, label: n.translations[0]?.name ?? n.id })),
    marital: OPTIONS.maritalStatus.map((m) => ({ value: m, label: pf.options.maritalStatus[m] })),
    prayer: OPTIONS.religiousPractice.map((p) => ({ value: p, label: pf.options.religiousPractice[p] })),
    hijab: femaleCandidates ? OPTIONS.hijab.map((h) => ({ value: h, label: pf.options.hijab[h] })) : null,
    education: OPTIONS.education.map((e) => ({ value: e, label: pf.options.education[e] })),
  };

  return (
    <div className="space-y-6">
      {/* Шапка */}
      {/* Без overflow-hidden на самом блоке — иначе обрезается выпадающий список сортировки */}
      <div className="relative z-10 rounded-[2rem] bg-[linear-gradient(120deg,var(--color-blush),var(--color-rose-soft))] px-6 py-7 ring-1 ring-line sm:px-8">
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2rem]" aria-hidden="true">
          <div className="absolute -top-16 -right-10 h-48 w-48 rounded-full bg-white/50 blur-2xl" />
        </div>
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{t.title}</h1>
            <p className="mt-1 max-w-xl text-sm text-navy/70 sm:text-base">{t.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {f.view === "all" ? (
              <>
                <SortSelect base={base} keep={keep} value={f.sort} t={t} />
                <CandidateFilters
                  base={base}
                  keep={keep}
                  values={{ ageFrom: f.ageFrom, ageTo: f.ageTo, region: f.region, nationality: f.nationality, marital: f.marital, children: f.children, prayer: f.prayer, hijab: f.hijab, education: f.education, verified: f.verified, online: f.online }}
                  defaults={{ ageFrom: viewer.preferences?.minAge ?? 18, ageTo: viewer.preferences?.maxAge ?? 35 }}
                  activeCount={chips.length}
                  t={t}
                  options={options}
                />
              </>
            ) : null}
          </div>
        </div>
      </div>

      {/* Вкладки и выбранные фильтры */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="inline-flex rounded-full border border-line bg-white p-1">
          {(["all", "favorites", "hidden"] as const).map((v) => {
            const active = f.view === v;
            const count = v === "favorites" ? counts.favorites : v === "hidden" ? counts.hidden : null;
            return (
              <Link
                key={v}
                href={hrefWith(base, sp, { view: v === "all" ? null : v, page: null })}
                aria-current={active ? "page" : undefined}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${active ? "bg-rose-btn text-white shadow-md shadow-rose-btn/25" : "text-navy/70 hover:text-rose"}`}
              >
                {t.views[v]}
                {count ? <span className={`ml-1.5 ${active ? "text-white/80" : "text-muted"}`}>{count}</span> : null}
              </Link>
            );
          })}
        </nav>
        <p className="text-sm font-semibold text-muted">{t.found.replace("{n}", String(total))}</p>
      </div>

      {f.view === "all" && chips.length ? (
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <Link
              key={chip.key.join()}
              href={hrefWith(base, sp, Object.fromEntries([...chip.key.map((k) => [k, null]), ["page", null]]))}
              className="group inline-flex items-center gap-1.5 rounded-full bg-rose-soft px-3.5 py-1.5 text-sm font-semibold text-rose-dark transition-colors hover:bg-rose hover:text-white"
              aria-label={`${chip.label} — ${t.filters.remove}`}
            >
              {chip.label}
              <span aria-hidden="true" className="text-base leading-none opacity-70 group-hover:opacity-100">×</span>
            </Link>
          ))}
          <Link href={hrefWith(base, {}, { sort: f.sort === "match" ? null : f.sort })} className="px-2 text-sm font-semibold text-muted hover:text-rose">
            {t.filters.reset}
          </Link>
        </div>
      ) : null}



      <ResultsFade>
      {cards.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-3">
          {cards.map((c) => (
            <li key={c.profileId}>
              <CandidateCardView c={c} href={`${base}/${c.profileId}`} t={t} marital={pf.options.maritalStatus} femaleCandidates={femaleCandidates} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-[2rem] border border-dashed border-line bg-white/70 px-6 py-14 text-center">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-blush text-rose">
            <HeartIcon className="h-7 w-7" strokeWidth={2} />
          </span>
          <p className="mx-auto mt-4 max-w-sm text-muted">{t.empty[f.view]}</p>
        </div>
      )}

      </ResultsFade>

      {pages > 1 ? (
        <div className="flex items-center justify-between gap-3">
          {f.page > 1 ? (
            <Link href={hrefWith(base, sp, { page: String(f.page - 1) })} className="rounded-full border border-line bg-white px-5 py-2.5 text-sm font-semibold text-navy hover:text-rose">
              ← {t.prev}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted">{t.page.replace("{n}", String(f.page)).replace("{total}", String(pages))}</span>
          {f.page < pages ? (
            <Link href={hrefWith(base, sp, { page: String(f.page + 1) })} className="rounded-full border border-line bg-white px-5 py-2.5 text-sm font-semibold text-navy hover:text-rose">
              {t.next} →
            </Link>
          ) : (
            <span />
          )}
        </div>
      ) : null}
    </div>
  );
}
