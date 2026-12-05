import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { AdminLangSwitch } from "@/components/admin/lang-switch";
import { buttonClass, Field, inputClass } from "@/components/admin/ui";
import { LogoMark } from "@/components/landing/header";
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
    <main className="relative isolate flex min-h-screen flex-col overflow-hidden bg-[linear-gradient(115deg,#fde7f0_0%,#fef2f6_45%,#fbe6ee_100%)]">
      <div className="pointer-events-none absolute -top-32 -left-24 -z-10 h-96 w-96 rounded-full bg-white/70 blur-3xl" />
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href={`/${lang}`} className="flex items-center gap-2.5" aria-label={dict.siteLogin.toHome}>
          <LogoMark className="h-9 w-9 rounded-xl shadow-md shadow-rose/25" />
          <span className="font-display text-[1.6rem] leading-none font-bold tracking-[-0.02em] text-navy-2">Nasip</span>
        </Link>
        <AdminLangSwitch lang={lang} path="/login/invite" label={dict.nav.langLabel} />
      </header>

      <div className="flex flex-1 items-center justify-center px-4 pb-16 sm:px-6">
        <div className="w-full max-w-lg animate-fade-up rounded-[2rem] bg-white/95 p-7 shadow-[0_30px_70px_-30px_rgba(236,106,156,0.45)] backdrop-blur-md sm:p-9">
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
        </div>
      </div>
    </main>
  );
}
