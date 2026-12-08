import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { WaliDecision } from "@/components/cabinet/wali-decision";
import { ArrowRightIcon, ShieldCheckIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { prisma } from "@/lib/prisma";
import { isWaliAccount, listWards, pendingApprovals } from "@/lib/wali/wali";

/** Главная вали: заявки на одобрение и подопечные. */
export default async function GuardianPage({ params }: PageProps<"/[lang]/cabinet/guardian">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Guardian lang={lang} dict={dict} />
    </Suspense>
  );
}

async function Guardian({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.wali.guardian;
  const user = await requireUser(lang);
  if (!(await isWaliAccount(user.id))) redirect(`/${lang}/cabinet`);
  const [wards, requests] = await Promise.all([listWards(user.id), pendingApprovals(user.id)]);
  // Имя собеседника в заявке
  const matchIds = requests.map((r) => r.matchId).filter((x): x is string => Boolean(x));
  const matches = await prisma.match.findMany({ where: { id: { in: matchIds } }, select: { id: true, userOneId: true, userTwoId: true } });
  const otherIds = matches.flatMap((m) => [m.userOneId, m.userTwoId]);
  const names = new Map((await prisma.profile.findMany({ where: { userId: { in: otherIds } }, select: { userId: true, firstName: true } })).map((p) => [p.userId, p.firstName]));

  return (
    <div className="space-y-6">
      <div className="rounded-[2rem] bg-[linear-gradient(120deg,var(--color-blush),var(--color-rose-soft))] px-6 py-7 ring-1 ring-line sm:px-8">
        <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{t.title.replace("{name}", user.firstName ?? "")}</h1>
        <p className="mt-1 text-sm text-navy/70 sm:text-base">{t.subtitle}</p>
      </div>

      {requests.length ? (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-bold text-navy">{t.requests}</h2>
          {requests.map((r) => {
            const m = matches.find((x) => x.id === r.matchId);
            const otherId = m ? (m.userOneId === r.relationship.wardUserId ? m.userTwoId : m.userOneId) : null;
            return (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[1.75rem] bg-white p-5 ring-2 ring-amber-200">
                <p className="text-sm text-navy">{t.requestText.replace("{name}", r.relationship.ward.profile?.firstName ?? "").replace("{other}", (otherId && names.get(otherId)) || "—")}</p>
                <WaliDecision requestId={r.id} t={t} cancel={dict.wali.cancel} />
              </div>
            );
          })}
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold text-navy">{t.wards}</h2>
        {wards.length ? (
          <ul className="grid gap-4 sm:grid-cols-2">
            {wards.map((w) => (
              <li key={w.relationshipId}>
                <Link href={`/${lang}/cabinet/guardian/${w.wardUserId}`} className="flex items-center gap-4 rounded-[1.75rem] bg-white p-5 shadow-[0_10px_30px_-22px_rgb(var(--shadow-tint)/0.5)] ring-1 ring-line transition hover:-translate-y-0.5 hover:ring-rose/40">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-soft font-display text-2xl font-bold text-rose">{w.firstName.slice(0, 1)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-lg font-bold text-navy">
                      {w.firstName}
                      {w.age !== null ? <span className="font-semibold text-navy/55">, {w.age}</span> : null}
                    </span>
                    <span className="block text-sm text-muted">
                      {dict.wali.relations[w.relation]}
                      {w.city ? ` · ${w.city}` : ""}
                    </span>
                  </span>
                  {w.pending ? <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-amber-400 px-2 text-xs font-bold text-white">{w.pending}</span> : null}
                  <ArrowRightIcon className="h-5 w-5 text-rose" strokeWidth={2.2} />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-2 rounded-3xl border border-dashed border-line bg-white/70 px-6 py-8 text-muted">
            <ShieldCheckIcon className="h-5 w-5" strokeWidth={2} />
            {t.noWards}
          </p>
        )}
      </section>
    </div>
  );
}
