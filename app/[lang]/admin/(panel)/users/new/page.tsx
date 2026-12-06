import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SubmitButton } from "@/components/admin/forms";
import { InviteForm } from "@/components/admin/invite-form";
import { buttonClass, Card, Field, inputClass, Notice, PageHeader, PanelSkeleton } from "@/components/admin/ui";
import { Select } from "@/components/ui/select";
import { requireAdmin } from "@/lib/auth/admin";
import { can, panelBase } from "@/lib/auth/permissions";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { createStaffAction } from "../actions";

async function CreateStaff({ lang, dict }: { lang: Locale; dict: Dictionary["admin"] }) {
  const admin = await requireAdmin(lang, "users");
  const base = panelBase(lang, admin.role);
  if (!can(admin.role, "users.manageStaff")) notFound();
  const t = dict.users;
  const messages = { ...dict.common.errors, ...t.card.messages, ...t.create.errors, ...t.invite.messages };

  return (
    <div className="max-w-2xl space-y-5">
      <Link href={`${base}/users`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">← {t.card.back}</Link>
      <PageHeader title={t.create.title} subtitle={t.create.subtitle} />
      <Notice tone="info">{t.create.onboardingNote}</Notice>
      <Card>
        <InviteForm
          action={createStaffAction.bind(null, lang)}
          messages={messages}
          lang={lang}
          t={{ ...t.invite, loginUrl: `/${lang}/login/invite` }}
          className="grid gap-4 sm:grid-cols-2"
          hideFormOnSuccess
        >
          <Field label={t.create.role} htmlFor="new-role">
            <Select id="new-role" name="role" defaultValue="moderator" className={inputClass} options={[{ value: "moderator", label: t.roles.moderator }, { value: "admin", label: t.roles.admin }]} />
          </Field>
          <Field label={t.create.phone} htmlFor="new-phone" hint={t.create.phoneHint}>
            <input id="new-phone" name="phone" type="tel" required placeholder="+996" className={inputClass} />
          </Field>
          <div className="sm:col-span-2">
            <Field label={t.create.emailOptional} htmlFor="new-email">
              <input id="new-email" name="email" type="email" autoComplete="off" className={inputClass} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <SubmitButton className={buttonClass.primary}>{t.create.submit}</SubmitButton>
          </div>
        </InviteForm>
      </Card>
    </div>
  );
}

export default async function NewStaffPage({ params }: PageProps<"/[lang]/admin/users/new">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <CreateStaff lang={lang} dict={dict.admin} />
    </Suspense>
  );
}
