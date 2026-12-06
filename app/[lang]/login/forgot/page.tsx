import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotForm } from "@/components/auth/forgot-form";
import { hasLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { passwordResetAction } from "./actions";

export async function generateMetadata({ params }: PageProps<"/[lang]/login/forgot">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return { title: dict.forgot.meta.title, robots: { index: false, follow: false } };
}

export default async function ForgotPage({ params }: PageProps<"/[lang]/login/forgot">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <AuthShell lang={lang} path="/login/forgot" toHome={dict.siteLogin.toHome} langLabel={dict.nav.langLabel}>
      <ForgotForm
        action={passwordResetAction.bind(null, lang)}
        t={dict.forgot}
        lang={lang}
        placeholder={dict.siteLogin.emailPlaceholder}
        passwordLabels={{ show: dict.siteLogin.showPassword, hide: dict.siteLogin.hidePassword }}
      />
    </AuthShell>
  );
}
