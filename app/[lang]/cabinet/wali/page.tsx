import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { CancelInvite, NewLoginLink, RevokeWali, WaliInviteForm, WaliOnlyCalls, WaliPermissions } from "@/components/cabinet/wali-manager";
import { ShieldCheckIcon, UsersIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { prisma } from "@/lib/prisma";
import { listMyWalis } from "@/lib/wali/wali";

export async function generateMetadata({ params }: PageProps<"/[lang]/cabinet/wali">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).wali.metaTitle, robots: { index: false, follow: false } };
}

/** Вали (ТЗ 3.7): приглашение опекуна, настройка его прав, отзыв, журнал «что смотрел». */
export default async function WaliPage({ params }: PageProps<"/[lang]/cabinet/wali">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.wali;
  return (
    <div className="space-y-6">
      <div className="relative rounded-[2rem] bg-[linear-gradient(120deg,var(--color-blush),var(--color-rose-soft))] px-6 py-7 ring-1 ring-line sm:px-8">
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2rem]" aria-hidden="true">
          <UsersIcon className="absolute -right-4 -bottom-6 h-36 w-36 text-white/60" strokeWidth={1.2} />
        </div>
        <div className="relative">
          <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{t.title}</h1>
          <p className="mt-1 max-w-xl text-sm text-navy/70 sm:text-base">{t.subtitle}</p>
        </div>
      </div>
      <Suspense fallback={<PanelSkeleton />}>
        <Content lang={lang} t={t} calls={dict.calls} />
      </Suspense>
    </div>
  );
}

async function Content({ lang, t, calls }: { lang: Locale; t: Dictionary["wali"]; calls: Dictionary["calls"] }) {
  const user = await requireUser(lang);
  const [{ walis, invitations }, me] = await Promise.all([listMyWalis(user.id), prisma.user.findUnique({ where: { id: user.id }, select: { callsWithWaliOnly: true } })]);
  const waliOnly = me?.callsWithWaliOnly ?? false;
  const date = new Intl.DateTimeFormat(htmlLang[lang], { day: "numeric", month: "long", timeZone: "Asia/Bishkek" });
  const dateTime = new Intl.DateTimeFormat(htmlLang[lang], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bishkek" });

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-5">
        <h2 className="font-display text-lg font-bold text-navy">{t.mine}</h2>
        {walis.length === 0 && invitations.length === 0 ? <p className="rounded-3xl border border-dashed border-line bg-white/70 px-6 py-8 text-center text-muted">{t.none}</p> : null}

        {walis.map((w) => (
          <section key={w.id} className="rounded-[1.75rem] bg-white p-5 shadow-[0_10px_30px_-22px_rgb(var(--shadow-tint)/0.5)] ring-1 ring-line sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-soft text-rose">
                  <ShieldCheckIcon className="h-6 w-6" strokeWidth={2} />
                </span>
                <div>
                  <p className="font-display text-lg font-bold text-navy">
                    {w.name}
                    {w.isPrimary ? <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 align-middle text-[0.65rem] font-bold text-emerald-700">{t.primary}</span> : null}
                  </p>
                  <p className="text-sm text-muted">
                    {t.relations[w.relation]} · {t.since.replace("{date}", date.format(w.since))}
                  </p>
                </div>
              </div>
              <RevokeWali relationshipId={w.id} t={t} />
            </div>
            <div className="mt-4">
              <WaliPermissions relationshipId={w.id} permissions={w.permissions} t={t} />
            </div>
            <div className="mt-3 border-t border-line pt-3">
              <NewLoginLink lang={lang} relationshipId={w.id} name={w.name} t={t} />
            </div>
            <details className="group mt-3 rounded-2xl bg-blush/60 px-4 py-3">
              <summary className="cursor-pointer list-none text-sm font-semibold text-navy">
                {t.log} <span className="text-muted group-open:hidden">›</span>
              </summary>
              {w.log.length ? (
                <ul className="mt-2 space-y-1 text-xs text-navy/75">
                  {w.log.map((l, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <span>{t.logActions[l.action as keyof typeof t.logActions] ?? l.action}</span>
                      <span className="text-muted">{dateTime.format(l.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-muted">{t.logEmpty}</p>
              )}
            </details>
          </section>
        ))}

        {invitations.map((i) => (
          <div key={i.id} className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-dashed border-line bg-white/80 px-5 py-4">
            <div>
              <p className="text-sm font-semibold text-navy">
                {[i.name, i.email, t.relations[i.relation]].filter(Boolean).join(" · ")}
              </p>
              <p className="text-xs text-muted">
                <span className="mr-2 rounded-full bg-amber-50 px-2 py-0.5 font-bold text-amber-800">{t.pending}</span>
                {t.pendingUntil.replace("{date}", date.format(i.expiresAt))}
              </p>
            </div>
            <CancelInvite invitationId={i.id} label={t.cancelInvite} />
          </div>
        ))}
      </div>

      <aside className="space-y-5 lg:sticky lg:top-24">
        <section className="rounded-[1.75rem] bg-white p-5 shadow-[0_10px_30px_-22px_rgb(var(--shadow-tint)/0.5)] ring-1 ring-line sm:p-6">
          <h2 className="mb-4 font-display text-lg font-bold text-navy">{t.invite.title}</h2>
          <WaliInviteForm lang={lang} t={t} />
        </section>
        <section className="rounded-[1.75rem] bg-white p-5 shadow-[0_10px_30px_-22px_rgb(var(--shadow-tint)/0.5)] ring-1 ring-line sm:p-6">
          <WaliOnlyCalls initial={waliOnly} title={calls.waliOnly.title} text={calls.waliOnly.text} />
        </section>
      </aside>
    </div>
  );
}
