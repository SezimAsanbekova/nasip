import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminLangSwitch } from "@/components/admin/lang-switch";
import { LogoMark } from "@/components/landing/header";
import { ShieldCheckIcon } from "@/components/landing/icons";
import { hasLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { adminLoginAction } from "./actions";
import { LoginForm } from "@/components/auth/login-form";

export async function generateMetadata({ params }: PageProps<"/[lang]/admin/login">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return { title: dict.admin.meta.loginTitle, robots: { index: false, follow: false } };
}

export default async function AdminLoginPage({ params }: PageProps<"/[lang]/admin/login">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.admin.login;

  return (
    <main className="palette-fixed relative isolate flex min-h-screen flex-col overflow-hidden bg-[linear-gradient(115deg,#fde7f0_0%,#fef2f6_45%,#fbe6ee_100%)]">
      <div className="pointer-events-none absolute -top-32 -left-24 -z-10 h-96 w-96 rounded-full bg-white/70 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 -bottom-24 -z-10 h-96 w-96 rounded-full bg-rose-soft blur-3xl" />

      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <div className="flex items-center gap-2.5">
          <LogoMark className="h-9 w-9 rounded-xl shadow-md shadow-rose/25" />
          <span className="font-display text-[1.6rem] leading-none font-bold tracking-[-0.02em] text-navy-2">Nasip</span>
        </div>
        <AdminLangSwitch lang={lang} path="/admin/login" label={dict.nav.langLabel} />
      </header>

      <div className="flex flex-1 items-center justify-center px-4 pb-16 sm:px-6">
        <div className="w-full max-w-md animate-fade-up rounded-[2rem] bg-white/95 p-7 shadow-[0_30px_70px_-30px_rgba(236,106,156,0.45)] backdrop-blur-md sm:p-9">
          <p className="inline-flex items-center gap-2 rounded-full bg-blush px-3.5 py-1.5 text-xs font-bold tracking-[0.14em] text-rose uppercase">
            <ShieldCheckIcon className="h-4 w-4" strokeWidth={2} />
            {t.badge}
          </p>
          {/* Привязка языка на сервере: стабильная ссылка на действие и для формы без JS */}
          <LoginForm action={adminLoginAction.bind(null, lang)} t={t} />
        </div>
      </div>
    </main>
  );
}
