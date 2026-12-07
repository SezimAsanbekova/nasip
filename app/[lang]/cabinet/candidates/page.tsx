import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { authInputClass } from "@/components/auth/form-kit";
import { CandidateCardView } from "@/components/cabinet/candidate-card";
import { ArrowRightIcon } from "@/components/landing/icons";
import { Select } from "@/components/ui/select";
import { requireUser } from "@/lib/auth/user";
import { getViewer, listCandidates, PAGE_SIZE, type CandidateFilters } from "@/lib/dating/candidates";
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

function parseFilters(sp: Search): CandidateFilters {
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
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{dict.candidates.title}</h1>
        <p className="mt-1 max-w-2xl text-muted">{dict.candidates.subtitle}</p>
      </div>
      <Suspense fallback={<PanelSkeleton />}>
        <Candidates lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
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
  const any = { value: "", label: t.filters.any };
  const sel = `${authInputClass} py-2.5 text-sm`;
  const activeFilters = ["ageFrom", "ageTo", "region", "nationality", "marital", "children", "prayer", "hijab", "education", "verified", "online"].some((k) => one(sp[k]));

  return (
    <div className="space-y-5">
      {/* Вкладки */}
      <nav className="flex flex-wrap gap-2">
        {(["all", "favorites", "hidden"] as const).map((v) => {
          const active = f.view === v;
          const count = v === "favorites" ? counts.favorites : v === "hidden" ? counts.hidden : null;
          return (
            <Link
              key={v}
              href={hrefWith(base, sp, { view: v === "all" ? null : v, page: null })}
              aria-current={active ? "page" : undefined}
              className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${active ? "bg-rose-btn text-white shadow-md shadow-rose-btn/25" : "border border-line bg-white text-navy/75 hover:text-rose"}`}
            >
              {t.views[v]}
              {count ? <span className="ml-1.5 opacity-70">{count}</span> : null}
            </Link>
          );
        })}
      </nav>

      {/* Фильтры: обычная форма GET — работает и без JavaScript */}
      {f.view === "all" ? (
        <details className="group rounded-3xl border border-line bg-white" open={activeFilters}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 font-semibold text-navy">
            {t.filters.title}
            <span className="text-sm text-muted transition-transform group-open:rotate-180">⌄</span>
          </summary>
          <form method="get" action={base} className="grid gap-4 border-t border-line px-5 py-5 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted">{t.filters.age}</p>
              <div className="flex items-center gap-2">
                <input name="ageFrom" type="number" inputMode="numeric" min={18} max={99} defaultValue={f.ageFrom} placeholder={t.filters.from} aria-label={`${t.filters.age} ${t.filters.from}`} className={`${authInputClass} py-2.5 text-sm`} />
                <span className="text-muted">—</span>
                <input name="ageTo" type="number" inputMode="numeric" min={18} max={99} defaultValue={f.ageTo} placeholder={t.filters.to} aria-label={`${t.filters.age} ${t.filters.to}`} className={`${authInputClass} py-2.5 text-sm`} />
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted">{t.filters.region}</p>
              <Select name="region" aria-label={t.filters.region} defaultValue={f.region ?? ""} className={sel} options={[any, ...regions.map((r) => ({ value: r.id, label: r.translations[0]?.name ?? r.id }))]} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted">{t.filters.nationality}</p>
              <Select name="nationality" aria-label={t.filters.nationality} defaultValue={f.nationality ?? ""} className={sel} options={[any, ...nationalities.map((n) => ({ value: n.id, label: n.translations[0]?.name ?? n.id }))]} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted">{t.filters.marital}</p>
              <Select name="marital" aria-label={t.filters.marital} defaultValue={f.marital ?? ""} className={sel} options={[any, ...OPTIONS.maritalStatus.map((m) => ({ value: m, label: pf.options.maritalStatus[m] }))]} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted">{t.filters.children}</p>
              <Select name="children" aria-label={t.filters.children} defaultValue={f.children ?? ""} className={sel} options={[any, { value: "no", label: t.filters.childrenNo }, { value: "yes", label: t.filters.childrenYes }]} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted">{t.filters.prayer}</p>
              <Select name="prayer" aria-label={t.filters.prayer} defaultValue={f.prayer ?? ""} className={sel} options={[any, ...OPTIONS.religiousPractice.map((p) => ({ value: p, label: pf.options.religiousPractice[p] }))]} />
            </div>
            {femaleCandidates ? (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-muted">{t.filters.hijab}</p>
                <Select name="hijab" aria-label={t.filters.hijab} defaultValue={f.hijab ?? ""} className={sel} options={[any, ...OPTIONS.hijab.map((h) => ({ value: h, label: pf.options.hijab[h] }))]} />
              </div>
            ) : null}
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted">{t.filters.education}</p>
              <Select name="education" aria-label={t.filters.education} defaultValue={f.education ?? ""} className={sel} options={[any, ...OPTIONS.education.map((e) => ({ value: e, label: pf.options.education[e] }))]} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted">{t.sort.label}</p>
              <Select name="sort" aria-label={t.sort.label} defaultValue={f.sort} className={sel} options={(["match", "new", "online"] as const).map((s) => ({ value: s, label: t.sort[s] }))} />
            </div>
            <div className="flex flex-col justify-end gap-2 sm:col-span-2 lg:col-span-3">
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm text-navy">
                  <input type="checkbox" name="verified" value="1" defaultChecked={f.verified} className="h-4 w-4 accent-rose" />
                  {t.filters.verified}
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-sm text-navy">
                  <input type="checkbox" name="online" value="1" defaultChecked={f.online} className="h-4 w-4 accent-rose" />
                  {t.filters.online}
                </label>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <button type="submit" className="rounded-full bg-rose-btn px-6 py-2.5 text-sm font-bold text-white shadow-md shadow-rose-btn/25 hover:bg-rose-btn-hover">
                  {t.filters.apply}
                </button>
                {activeFilters ? (
                  <Link href={base} className="text-sm font-semibold text-muted hover:text-rose">
                    {t.filters.reset}
                  </Link>
                ) : null}
              </div>
            </div>
          </form>
        </details>
      ) : null}

      <p className="text-sm font-semibold text-muted">{t.found.replace("{n}", String(total))}</p>

      {cards.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => (
            <li key={c.profileId}>
              <CandidateCardView c={c} href={`${base}/${c.profileId}`} t={t} marital={pf.options.maritalStatus} femaleCandidates={femaleCandidates} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-3xl border border-dashed border-line bg-white/60 px-6 py-10 text-center text-muted">{t.empty[f.view]}</p>
      )}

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
