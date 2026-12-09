import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { ProfileView } from "@/components/cabinet/profile-view";
import { requireUser } from "@/lib/auth/user";
import { getProfileDetail } from "@/lib/dating/candidates";
import { hasLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { logAccess, waliAccess } from "@/lib/wali/wali";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: PageProps<"/[lang]/cabinet/guardian/[wardId]/profile">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).wali.guardian.profileMeta, robots: { index: false, follow: false } };
}

/** Анкета подопечного глазами вали (ТЗ, роль «Вали»: видит анкету подопечного) — только чтение. */
export default function WardProfilePage({ params }: PageProps<"/[lang]/cabinet/guardian/[wardId]/profile">) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <WardProfile params={params} />
    </Suspense>
  );
}

async function WardProfile({ params }: { params: Promise<{ lang: string; wardId: string }> }) {
  const { lang, wardId } = await params;
  if (!hasLocale(lang) || !UUID_RE.test(wardId)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.wali.guardian;
  const user = await requireUser(lang);
  const access = await waliAccess(user.id, wardId);
  if (!access) notFound();
  const profile = await getProfileDetail(wardId, lang);
  await logAccess(access.relationshipId, "view_profile", "user", wardId);

  return (
    <div className="space-y-5">
      <Link href={`/${lang}/cabinet/guardian/${wardId}`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">
        ← {t.backToWard}
      </Link>
      <p className="rounded-2xl bg-blush px-4 py-3 text-sm text-navy/75 ring-1 ring-line">{t.profileNote}</p>
      {profile ? (
        <ProfileView lang={lang} dict={dict} c={profile} blurred={false} photoBase="/api/wali/photos" />
      ) : (
        <p className="rounded-3xl border border-dashed border-line bg-white/70 px-6 py-8 text-center text-muted">{t.noProfile}</p>
      )}
    </div>
  );
}
