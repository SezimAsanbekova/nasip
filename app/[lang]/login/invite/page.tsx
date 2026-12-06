import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { buttonClass, Field, inputClass } from "@/components/admin/ui";
import { AuthShell } from "@/components/auth/auth-shell";
import { hasLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { acceptInviteAction } from "./actions";

export async function generateMetadata({ params }: PageProps<"/[lang]/login/invite">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return { title: dict.siteLogin.invite.metaTitle, robots: { index: false, follow: false } };
}

export default async function InvitePage({ params }: PageProps<"/[lang]/login/invite">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.siteLogin.invite;

  return (
    <AuthShell lang={lang} path="/login/invite" toHome={dict.siteLogin.toHome} langLabel={dict.nav.langLabel} wide>
      <h1 className="font-display text-3xl leading-tight font-bold text-navy">{t.title}</h1>
      <p className="mt-2 leading-relaxed text-muted">{t.subtitle}</p>

      <ActionForm action={acceptInviteAction.bind(null, lang)} messages={t.errors} className="mt-6 space-y-4">
        <Field label={dict.siteLogin.email} htmlFor="inv-login">
          <input id="inv-login" name="login" required autoComplete="username" placeholder={dict.siteLogin.emailPlaceholder} className={inputClass} />
        </Field>
        <Field label={t.code} htmlFor="inv-code" hint={t.codeHint}>
          <input id="inv-code" name="code" required inputMode="numeric" autoComplete="one-time-code" placeholder="1234-5678" maxLength={9} className={`${inputClass} font-display text-lg tracking-[0.2em]`} />
        </Field>
        <Field label={t.name} htmlFor="inv-name" hint={t.nameHint}>
          <input id="inv-name" name="displayName" required minLength={2} maxLength={100} className={inputClass} />
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-navy">{t.gender}</legend>
          <div className="grid grid-cols-2 gap-3">
            {([1, 2] as const).map((g) => (
              <label key={g} className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-line bg-white px-4 py-3 text-sm font-semibold text-navy transition-colors hover:border-rose/40 has-checked:border-rose has-checked:bg-rose-soft has-checked:text-rose-dark">
                <input type="radio" name="genderId" value={g} required className="accent-rose" />
                {g === 1 ? t.male : t.female}
              </label>
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted">{t.genderHint}</p>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.password} htmlFor="inv-password" hint={t.passwordHint}>
            <input id="inv-password" name="password" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
          </Field>
          <Field label={t.password2} htmlFor="inv-password2">
            <input id="inv-password2" name="password2" type="password" required minLength={8} autoComplete="new-password" className={inputClass} />
          </Field>
        </div>
        <SubmitButton className={`${buttonClass.primary} w-full py-3`}>{t.submit}</SubmitButton>
      </ActionForm>

      <p className="mt-5 text-center text-sm">
        <Link href={`/${lang}/login`} className="font-semibold text-rose hover:text-rose-dark">← {t.back}</Link>
      </p>
    </AuthShell>
  );
}
