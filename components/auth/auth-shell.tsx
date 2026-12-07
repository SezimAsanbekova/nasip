import Link from "next/link";
import type { ReactNode } from "react";
import { AdminLangSwitch } from "@/components/admin/lang-switch";
import { LogoMark } from "@/components/landing/header";
import type { Locale } from "@/lib/i18n/config";

/** Оболочка страниц входа, регистрации и восстановления пароля. path — без префикса языка. */
export function AuthShell({
  lang,
  path,
  toHome,
  langLabel,
  wide = false,
  children,
}: {
  lang: Locale;
  path: string;
  toHome: string;
  langLabel: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <main className="relative isolate flex min-h-screen flex-col overflow-hidden bg-[linear-gradient(115deg,#fde7f0_0%,#fef2f6_45%,#fbe6ee_100%)] male:bg-[linear-gradient(115deg,#dff0fa_0%,#eef8fc_45%,#e2f3f4_100%)]">
      <div className="pointer-events-none absolute -top-32 -left-24 -z-10 h-96 w-96 rounded-full bg-white/70 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 -bottom-24 -z-10 h-96 w-96 rounded-full bg-rose-soft blur-3xl" />

      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href={`/${lang}`} className="flex items-center gap-2.5" aria-label={toHome}>
          <LogoMark className="h-9 w-9 rounded-xl shadow-md shadow-rose/25" />
          <span className="font-display text-[1.6rem] leading-none font-bold tracking-[-0.02em] text-navy-2">Nasip</span>
        </Link>
        <AdminLangSwitch lang={lang} path={path} label={langLabel} />
      </header>

      <div className="flex flex-1 items-center justify-center px-4 pb-16 sm:px-6">
        <div
          className={`w-full ${wide ? "max-w-xl" : "max-w-md"} animate-fade-up rounded-[2rem] bg-white/95 p-7 shadow-[0_30px_70px_-30px_rgb(var(--shadow-tint)/0.45)] backdrop-blur-md sm:p-9`}
        >
          {children}
        </div>
      </div>
    </main>
  );
}
