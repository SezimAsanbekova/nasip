import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { buttonClass, Card, Field, inputClass, PageHeader, PanelSkeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/auth/admin";
import { can } from "@/lib/auth/permissions";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { createStaffAction } from "../actions";

async function CreateStaff({ lang, dict }: { lang: Locale; dict: Dictionary["admin"] }) {
  const admin = await requireAdmin(lang, "users");
  if (!can(admin.role, "users.manageStaff")) notFound();
  const t = dict.users;
  const tc = t.card;
  const c = dict.common;
  const messages = { ...c.errors, ...tc.messages, ...t.create.errors };

  return (
    <div className="max-w-2xl space-y-5">
      <Link href={`/${lang}/admin/users`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">← {tc.back}</Link>
      <PageHeader title={t.create.title} subtitle={t.create.subtitle} />
      <Card>
        <ActionForm action={createStaffAction.bind(null, lang)} messages={messages} className="grid gap-4 sm:grid-cols-2">
          <Field label={t.create.role} htmlFor="new-role">
            <select id="new-role" name="role" defaultValue="moderator" className={inputClass}>
              <option value="moderator">{t.roles.moderator}</option>
              <option value="admin">{t.roles.admin}</option>
            </select>
          </Field>
          <Field label={tc.staff.displayName} htmlFor="new-name">
            <input id="new-name" name="displayName" required minLength={2} maxLength={100} className={inputClass} />
          </Field>
          <Field label={t.create.email} htmlFor="new-email">
            <input id="new-email" name="email" type="email" required autoComplete="off" className={inputClass} />
          </Field>
          <Field label={t.create.phone} htmlFor="new-phone" hint={t.create.phoneHint}>
            <input id="new-phone" name="phone" type="tel" required placeholder="+996" className={inputClass} />
          </Field>
          <Field label={t.create.password} htmlFor="new-password" hint={t.create.passwordHint}>
            <input id="new-password" name="password" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
          </Field>
          <Field label={tc.staff.gender} htmlFor="new-gender">
            <select id="new-gender" name="genderId" required defaultValue="" className={inputClass}>
              <option value="" disabled>—</option>
              <option value="1">{c.male}</option>
              <option value="2">{c.female}</option>
            </select>
          </Field>
          <div className="sm:col-span-2">
            <Field label={tc.staff.telegram} htmlFor="new-telegram" hint={tc.staff.telegramHint}>
              <input id="new-telegram" name="telegramId" inputMode="numeric" pattern="\d{5,15}" className={inputClass} />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <SubmitButton className={buttonClass.primary}>{t.create.submit}</SubmitButton>
          </div>
        </ActionForm>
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
