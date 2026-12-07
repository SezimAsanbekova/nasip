import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminLangSwitch } from "@/components/admin/lang-switch";
import { AdminNav } from "@/components/admin/sidebar";
import { LogoMark } from "@/components/landing/header";
import { LogoutIcon, ShieldCheckIcon } from "@/components/landing/icons";
import { requireAdmin } from "@/lib/auth/admin";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { adminLogoutAction } from "../login/actions";

export async function generateMetadata({ params }: LayoutProps<"/[lang]/admin">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return { title: dict.admin.meta.panelTitle, robots: { index: false, follow: false } };
}

async function PanelBadge({ lang, t }: { lang: Locale; t: Dictionary["admin"]["panel"] }) {
  const admin = await requireAdmin(lang, "self");
  return <>{admin.role === "admin" ? t.badge : t.moderatorBadge}</>;
}

async function RoleNav({ lang, t }: { lang: Locale; t: Dictionary["admin"]["panel"] }) {
  const admin = await requireAdmin(lang, "self");
  return <AdminNav lang={lang} role={admin.role} t={t} />;
}

/** Аккаунт и выход читают сессию — стримятся отдельно, не задерживая оболочку. */
async function AccountMenu({ lang, logoutLabel, roleLabels, langLabel }: { lang: Locale; logoutLabel: string; roleLabels: Record<"admin" | "moderator", string>; langLabel: string }) {
  const admin = await requireAdmin(lang, "self");
  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <AdminLangSwitch lang={lang} path={admin.role === "admin" ? "/admin" : "/moderator"} label={langLabel} />
      <span className="hidden max-w-56 truncate text-sm font-semibold text-navy/80 md:block">{admin.displayName ?? admin.email}</span>
      <span className="hidden rounded-full bg-blush px-2.5 py-1 text-xs font-bold text-rose sm:inline">{roleLabels[admin.role]}</span>
      <form action={adminLogoutAction.bind(null, lang)}>
        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3.5 py-2 text-sm font-semibold text-navy transition-colors hover:border-rose/40 hover:text-rose"
        >
          <LogoutIcon className="h-4 w-4" strokeWidth={2} />
          <span className="hidden sm:inline">{logoutLabel}</span>
        </button>
      </form>
    </div>
  );
}

export default async function AdminPanelLayout({ children, params }: LayoutProps<"/[lang]/admin">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.admin.panel;

  return (
    // Панель сотрудников всегда в фирменных розовых цветах, независимо от выбора на сайте
    <div className="palette-fixed min-h-screen bg-cream">
      <header className="sticky top-0 z-40 border-b border-line bg-cream/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex items-center gap-2.5">
              <LogoMark className="h-9 w-9 rounded-xl shadow-md shadow-rose/25" />
              <span className="font-display text-[1.5rem] leading-none font-bold tracking-[-0.02em] text-navy-2">Nasip</span>
            </div>
            <span className="hidden items-center gap-1.5 rounded-full bg-blush px-3 py-1 text-xs font-bold tracking-[0.12em] text-rose uppercase sm:inline-flex">
              <ShieldCheckIcon className="h-3.5 w-3.5" strokeWidth={2.2} />
              <Suspense fallback={t.badge}>
                <PanelBadge lang={lang} t={t} />
              </Suspense>
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Suspense fallback={<span className="h-9 w-40 animate-pulse rounded-full bg-blush" />}>
              <AccountMenu lang={lang} logoutLabel={t.logout} roleLabels={t.roles} langLabel={dict.nav.langLabel} />
            </Suspense>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl gap-8 px-4 py-6 sm:px-8 lg:grid lg:grid-cols-[15rem_1fr] lg:py-8">
        <aside className="mb-6 lg:sticky lg:top-24 lg:mb-0 lg:self-start">
          <Suspense fallback={<div className="h-80 animate-pulse rounded-3xl bg-blush/60" />}>
            <RoleNav lang={lang} t={t} />
          </Suspense>
        </aside>
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
