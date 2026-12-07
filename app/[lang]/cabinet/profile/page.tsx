import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { ProfileWizard } from "@/components/cabinet/profile-wizard";
import { requireUser } from "@/lib/auth/user";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { STEPS } from "@/lib/profile/fields";
import { getWizard } from "@/lib/profile/wizard";

export async function generateMetadata({ params }: PageProps<"/[lang]/cabinet/profile">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).profileForm.metaTitle, robots: { index: false, follow: false } };
}

/** Моя анкета (ТЗ 3.4, 3.5, 3.7): мастер из 5 шагов + фото. */
export default async function ProfilePage({ params, searchParams }: PageProps<"/[lang]/cabinet/profile">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const t = (await getDictionary(lang)).profileForm;
  return (
    <div className="space-y-6">
      <Link href={`/${lang}/cabinet`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">
        ← {t.backToProfile}
      </Link>
      <div>
        <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{t.title}</h1>
        <p className="mt-1 text-muted">{t.subtitle}</p>
      </div>
      <Suspense fallback={<PanelSkeleton />}>
        <Wizard lang={lang} t={t} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Wizard({ lang, t, searchParams }: { lang: Locale; t: Dictionary["profileForm"]; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const step = (await searchParams).step;
  const initialStep = STEPS.find((s) => s.key === step)?.key;
  const user = await requireUser(lang);
  const wizard = await getWizard(user.id, lang);
  if (!wizard) notFound();
  return (
    <ProfileWizard
      lang={lang}
      t={t}
      genderId={wizard.genderId}
      status={wizard.status}
      approved={wizard.approved}
      pending={wizard.pending}
      visible={wizard.visible}
      rejectionReason={wizard.rejectionReason}
      initialData={wizard.data}
      initialPhotos={wizard.photos}
      regions={wizard.regions}
      nationalities={wizard.nationalities}
      slaHours={wizard.slaHours}
      initialStep={initialStep}
    />
  );
}
