import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { GoogleButton } from "@/components/auth/google-button";
import { GoogleNotice } from "@/components/auth/google-notice";
import { LoginForm } from "@/components/auth/login-form";
import { hasLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { siteLoginAction } from "./actions";

export async function generateMetadata({ params }: PageProps<"/[lang]/login">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return { title: dict.siteLogin.meta.title, robots: { index: false, follow: false } };
}

export default async function LoginPage({ params }: PageProps<"/[lang]/login">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.siteLogin;

  return (
    <AuthShell lang={lang} path="/login" toHome={t.toHome} langLabel={dict.nav.langLabel}>
      <p className="inline-flex items-center gap-2 rounded-full bg-blush px-3.5 py-1.5 text-xs font-bold tracking-[0.14em] text-rose uppercase">{t.badge}</p>
      <LoginForm
        top={
          <>
            <Suspense fallback={null}>
              <GoogleNotice messages={dict.google.errors} />
            </Suspense>
            <GoogleButton lang={lang} label={dict.google.signIn} divider={dict.google.divider} />
          </>
        }
        action={siteLoginAction.bind(null, lang)}
        t={t}
        identifier="login"
        passwordExtra={
          <Link href={`/${lang}/login/forgot`} className="text-sm font-semibold text-rose hover:text-rose-dark">
            {dict.forgot.link}
          </Link>
        }
      />
      <p className="mt-5 text-center text-sm text-muted">
        {t.noAccount}{" "}
        <Link href={`/${lang}/register`} className="font-semibold text-rose hover:text-rose-dark">
          {t.registerLink}
        </Link>
      </p>
      <p className="mt-4 border-t border-line pt-4 text-center text-xs">
        <Link href={`/${lang}/login/invite`} className="font-semibold text-muted hover:text-rose">
          {t.invite.link} →
        </Link>
      </p>
    </AuthShell>
  );
}
