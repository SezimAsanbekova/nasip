import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { CheckIcon, HeartIcon, PlayIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { getCabinetHome } from "@/lib/cabinet";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { getSettingNumber } from "@/lib/settings";

type Texts = Dictionary["cabinet"]["home"];

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

const STATUS_STYLE = {
  draft: "bg-blush text-navy/70 ring-line",
  pending: "bg-amber-50 text-amber-800 ring-amber-200",
  approved: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  rejected: "bg-red-50 text-red-700 ring-red-200",
  changes_requested: "bg-amber-50 text-amber-800 ring-amber-200",
} as const;

async function Home({ lang, t }: { lang: Locale; t: Texts }) {
  const user = await requireUser(lang);
  const [home, slaHours] = await Promise.all([getCabinetHome(user.id), getSettingNumber("profile_moderation_sla_hours")]);
  const approved = home.profileStatus === "approved";
  // Путь пользователя (ТЗ 3): сколько шагов уже пройдено
  const doneSteps = approved ? 3 : home.profileStatus === "draft" ? 1 : 2;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{fill(t.greeting, { name: user.firstName ?? "" })}</h1>
        <p className="mt-1 text-muted">{t.subtitle}</p>
      </div>

      <section className="rounded-3xl border border-line bg-white p-5 sm:p-6" aria-labelledby="profile-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="profile-title" className="font-display text-lg font-semibold text-navy">{t.profileTitle}</h2>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ring-1 ${STATUS_STYLE[home.profileStatus]}`}>{t.status[home.profileStatus]}</span>
        </div>
        <p className="mt-2 text-sm text-navy/80">{fill(t.statusText[home.profileStatus], { hours: slaHours ?? 24 })}</p>
        <div className="mt-4">
          <div className="flex justify-between text-xs font-semibold text-muted">
            <span>{fill(t.completion, { percent: home.completion })}</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-blush" role="progressbar" aria-valuenow={home.completion} aria-valuemin={0} aria-valuemax={100} aria-label={t.profileTitle}>
            <div className="h-full rounded-full bg-rose-btn transition-[width]" style={{ width: `${home.completion}%` }} />
          </div>
        </div>
        {home.profileStatus === "draft" ? <p className="mt-4 rounded-2xl bg-blush/70 px-4 py-3 text-sm text-navy/80">{t.profileSoon}</p> : null}
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="rounded-3xl border border-line bg-white p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-muted">
            <PlayIcon className="h-4 w-4 text-rose" strokeWidth={2} />
            {t.callsTitle}
          </p>
          {approved ? (
            <p className="mt-2 font-display text-3xl font-bold text-navy tabular-nums">{fill(t.callsValue, { left: home.callsLeft, limit: home.callLimit })}</p>
          ) : (
            <p className="mt-2 text-sm text-navy/70">{t.callsLocked}</p>
          )}
        </section>
        <section className="rounded-3xl border border-line bg-white p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-muted">
            <HeartIcon className="h-4 w-4 text-rose" strokeWidth={2} />
            {t.likesTitle}
          </p>
          {home.newLikes > 0 ? (
            <p className="mt-2 font-display text-3xl font-bold text-navy tabular-nums">{home.newLikes}</p>
          ) : (
            <p className="mt-2 text-sm text-navy/70">{t.likesNone}</p>
          )}
        </section>
      </div>

      <section className="rounded-3xl border border-line bg-white p-5 sm:p-6" aria-labelledby="path-title">
        <h2 id="path-title" className="font-display text-lg font-semibold text-navy">{t.pathTitle}</h2>
        <ol className="mt-4 space-y-3">
          {t.path.map((step, i) => {
            const done = i < doneSteps;
            const current = i === doneSteps;
            return (
              <li key={step} className="flex items-center gap-3">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                    done ? "bg-emerald-500 text-white" : current ? "bg-rose-btn text-white shadow-md shadow-rose-btn/30" : "bg-blush text-muted"
                  }`}
                >
                  {done ? <CheckIcon className="h-4 w-4" strokeWidth={3} /> : i + 1}
                </span>
                <span className={`text-sm ${done ? "text-navy/60" : current ? "font-semibold text-navy" : "text-navy/60"}`}>{step}</span>
                {done ? <span className="sr-only">— {t.done}</span> : null}
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

export default async function CabinetHomePage({ params }: PageProps<"/[lang]/cabinet">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Home lang={lang} t={dict.cabinet.home} />
    </Suspense>
  );
}
