import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";
import { GOOGLE_SIGNUP_COOKIE, verifyGoogleSignupToken } from "@/lib/auth/tokens";
import { hasLocale, languageNames, locales, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { googleRegisterAction } from "./actions";

export async function generateMetadata({ params }: PageProps<"/[lang]/register/google">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).google.metaTitle, robots: { index: false, follow: false } };
}

/** Новый пользователь из Google: почта подтверждена, осталось имя, пол, дата рождения и согласия. */
export default async function GoogleRegisterPage({ params }: PageProps<"/[lang]/register/google">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <AuthShell lang={lang} path="/register/google" toHome={dict.siteLogin.toHome} langLabel={dict.nav.langLabel} wide>
      <p className="inline-flex items-center gap-2 rounded-full bg-blush px-3.5 py-1.5 text-xs font-bold tracking-[0.14em] text-rose uppercase">{dict.register.badge}</p>
      {/* cookie читается только в момент запроса */}
      <Suspense fallback={<div className="mt-5 h-96 animate-pulse rounded-2xl bg-blush/60" />}>
        <GoogleSignup lang={lang} />
      </Suspense>
      <p className="mt-6 text-center text-sm">
        <Link href={`/${lang}/login`} className="font-semibold text-muted hover:text-rose">
          {dict.google.other}
        </Link>
      </p>
    </AuthShell>
  );
}

async function GoogleSignup({ lang }: { lang: Locale }) {
  const google = await verifyGoogleSignupToken((await cookies()).get(GOOGLE_SIGNUP_COOKIE)?.value);
  // Срок вышел или страницу открыли напрямую — начинаем заново
  if (!google) redirect(`/${lang}/register`);
  const dict = await getDictionary(lang);
  const t = dict.google;

  return (
    <RegisterForm
      action={googleRegisterAction.bind(null, lang)}
      t={dict.register}
      lang={lang}
      languages={locales.map((code) => ({ code, label: languageNames[code] }))}
      passwordLabels={{ show: dict.siteLogin.showPassword, hide: dict.siteLogin.hidePassword }}
      links={{ rules: `/${lang}/rules`, privacy: `/${lang}/privacy` }}
      google={{ title: t.title, subtitle: t.subtitle.replace("{email}", google.email), note: t.passwordNote, submit: t.submit }}
      initialValues={{ firstName: google.name }}
    />
  );
}
