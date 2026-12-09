import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { ShieldCheckIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { hasLocale, htmlLang } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { prisma } from "@/lib/prisma";
import { logAccess, waliAccess, wardMatches } from "@/lib/wali/wali";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Подопечный глазами вали: его взаимные симпатии и доступ к перепискам. */
export default function WardPage({ params }: PageProps<"/[lang]/cabinet/guardian/[wardId]">) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Ward params={params} />
    </Suspense>
  );
}

async function Ward({ params }: { params: Promise<{ lang: string; wardId: string }> }) {
  const { lang, wardId } = await params;
  if (!hasLocale(lang) || !UUID_RE.test(wardId)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.wali.guardian;
  const user = await requireUser(lang);
  const access = await waliAccess(user.id, wardId);
  if (!access) notFound();
  const ward = await prisma.profile.findUnique({ where: { userId: wardId }, select: { firstName: true, city: true } });
  const canMatches = access.can("view_matches");
  const canChat = access.can("view_chat");
  const matches = canMatches ? await wardMatches(wardId) : [];
  if (canMatches) await logAccess(access.relationshipId, "view_matches", "user", wardId);
  const date = new Intl.DateTimeFormat(htmlLang[lang], { day: "numeric", month: "short", timeZone: "Asia/Bishkek" });

  return (
    <div className="space-y-5">
      <Link href={`/${lang}/cabinet/guardian`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">
        ← {t.back}
      </Link>
      <div className="rounded-[2rem] bg-[linear-gradient(120deg,var(--color-blush),var(--color-rose-soft))] px-6 py-6 ring-1 ring-line sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-navy">{ward?.firstName}</h1>
            {ward?.city ? <p className="mt-1 text-muted">{ward.city}</p> : null}
          </div>
          <Link href={`/${lang}/cabinet/guardian/${wardId}/profile`} className="rounded-full bg-rose-btn px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-rose-btn-hover">
            {t.openProfile}
          </Link>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="font-display text-lg font-bold text-navy">{t.matches}</h2>
        {!canMatches ? (
          <p className="rounded-3xl border border-dashed border-line bg-white/70 px-6 py-8 text-center text-muted">{t.noAccess}</p>
        ) : matches.length === 0 ? (
          <p className="rounded-3xl border border-dashed border-line bg-white/70 px-6 py-8 text-center text-muted">{t.noMatches}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {matches.map((m) => (
              <li key={m.matchId} className="flex items-center gap-4 rounded-[1.75rem] bg-white p-4 ring-1 ring-line">
                <span className="h-16 w-14 shrink-0 overflow-hidden rounded-2xl bg-blush">
                  {m.photoId ? (
                    // eslint-disable-next-line @next/next/no-img-element -- приватное фото с проверкой прав вали
                    <img src={`/api/wali/photos/${m.photoId}`} alt="" className="h-full w-full object-cover" draggable={false} />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center font-display text-xl font-bold text-rose">{m.firstName.slice(0, 1)}</span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 font-semibold text-navy">
                    {m.firstName}
                    {m.age !== null ? <span className="font-normal text-navy/55">, {m.age}</span> : null}
                    {m.isVerified ? <ShieldCheckIcon className="h-4 w-4 text-emerald-600" strokeWidth={2.2} /> : null}
                  </span>
                  <span className="block text-xs text-muted">
                    {m.city ? `${m.city} · ` : ""}
                    {date.format(m.matchedAt)}
                    {m.chatStatus === "locked" ? ` · ${t.waiting}` : m.chatStatus === "closed" ? ` · ${t.closed}` : ""}
                  </span>
                  {canChat && m.chatId ? (
                    <Link href={`/${lang}/cabinet/guardian/chat/${m.chatId}`} className="mt-2 inline-flex rounded-full bg-rose-btn px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-btn-hover">
                      {t.readChat}
                    </Link>
                  ) : !canChat ? (
                    <span className="mt-2 block text-xs text-muted">{t.noChatAccess}</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
