import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { GoogleButton } from "@/components/auth/google-button";
import { RegisterForm } from "@/components/auth/register-form";
import { hasLocale, languageNames, locales } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { registerAction } from "./actions";

export async function generateMetadata({ params }: PageProps<"/[lang]/register">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return { title: dict.register.meta.title, description: dict.meta.description };
}

export default async function RegisterPage({ params }: PageProps<"/[lang]/register">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.register;

  return (
    <AuthShell lang={lang} path="/register" toHome={dict.siteLogin.toHome} langLabel={dict.nav.langLabel} wide>
      <p className="inline-flex items-center gap-2 rounded-full bg-blush px-3.5 py-1.5 text-xs font-bold tracking-[0.14em] text-rose uppercase">{t.badge}</p>
      <RegisterForm
        googleButton={<GoogleButton lang={lang} label={dict.google.signUp} divider={dict.google.divider} />}
        action={registerAction.bind(null, lang)}
        t={t}
        lang={lang}
        languages={locales.map((code) => ({ code, label: languageNames[code] }))}
        passwordLabels={{ show: dict.siteLogin.showPassword, hide: dict.siteLogin.hidePassword }}
        links={{ rules: `/${lang}/rules`, privacy: `/${lang}/privacy` }}
      />
      <p className="mt-6 text-center text-sm text-muted">
        {t.haveAccount}{" "}
        <Link href={`/${lang}/login`} className="font-semibold text-rose hover:text-rose-dark">
          {t.login}
        </Link>
      </p>
    </AuthShell>
  );
}
