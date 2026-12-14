import type { Metadata } from "next";
import { photosPrivate } from "@/lib/profile/privacy";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { BlockButton } from "@/components/cabinet/block-button";
import { CandidateActions } from "@/components/cabinet/candidate-actions";
import { ProfileView } from "@/components/cabinet/profile-view";
import { requireUser } from "@/lib/auth/user";
import { getCandidate, getViewer } from "@/lib/dating/candidates";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";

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

async function Candidate({ lang, dict, params }: { lang: Locale; dict: Dictionary; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = dict.candidates;

  const user = await requireUser(lang);
  const viewer = await getViewer(user.id);
  if (!viewer?.active || !UUID_RE.test(id)) notFound();
  const c = await getCandidate(viewer, user.id, id, lang);
  if (!c) {
    return <p className="rounded-3xl border border-line bg-white px-6 py-10 text-center text-muted">{t.notFound}</p>;
  }

  return (
    <ProfileView
      lang={lang}
      dict={dict}
      c={c}
      blurred={photosPrivate(c.genderId, c.privacySettings) && !c.matched}
      match={{ value: c.match, fitsMe: c.fitsMe, fitsThem: c.fitsThem }}
      actions={
        <CandidateActions
          profileId={c.id}
          name={c.firstName}
          status={{ sent: c.sent, incoming: c.incoming, matched: c.matched }}
          favorite={c.favorite}
          hidden={c.hidden}
          t={t}
          lang={lang}
          extra={<BlockButton userId={c.userId} name={c.firstName} blocked={false} t={dict.block} after={`/${lang}/cabinet/candidates`} />}
        />
      }
    />
  );
}
