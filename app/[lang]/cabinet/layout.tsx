import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { BlockedView } from "@/components/cabinet/blocked-view";
import { getBlockState } from "@/lib/cabinet";
import { getLikeCounts } from "@/lib/dating/likes";
import { unreadTotal } from "@/lib/chat/chat";
import { isWaliAccount, pendingApprovals } from "@/lib/wali/wali";
import { AdminLangSwitch } from "@/components/admin/lang-switch";
import { CabinetNav } from "@/components/cabinet/nav";
import { LogoMark } from "@/components/landing/header";
import { PaletteSync } from "@/components/landing/palette-choice";
import { CallWatcher } from "@/components/cabinet/call-watcher";
import { DeletionPending } from "@/components/cabinet/deletion";
import { pendingDeletion } from "@/lib/account/deletion";
import { NotificationBell } from "@/components/cabinet/notification-bell";
import { LogoutIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { logoutAction } from "./actions";

export async function generateMetadata({ params }: LayoutProps<"/[lang]/cabinet">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return { title: dict.cabinet.meta.title, robots: { index: false, follow: false } };
}

/** Имя читает сессию — стримится отдельно, не задерживая оболочку. */
async function AccountName({ lang }: { lang: Locale }) {
  const user = await requireUser(lang);
  return (
    <>
      {/* Цвет кабинета — по полу из анкеты */}
      <PaletteSync genderId={user.genderId} />
      <span className="hidden max-w-48 truncate text-sm font-semibold text-navy/80 sm:block">{user.firstName ?? user.email ?? user.phone}</span>
    </>
  );
}

/**
 * Заблокированный пользователь (ТЗ 3.11) остаётся в аккаунте, но вместо разделов кабинета
 * видит только статус блокировки и апелляцию.
 */
/** Меню с цифрой новых симпатий */
async function NavWithBadges({ lang, t }: { lang: Locale; t: Dictionary["cabinet"] }) {
  const user = await requireUser(lang);
  if (await isWaliAccount(user.id)) {
    const requests = (await pendingApprovals(user.id)).length;
    return <CabinetNav lang={lang} t={t.nav} badges={{ guardian: requests }} wali />;
  }
  const [{ incoming }, unread] = await Promise.all([getLikeCounts(user.id), unreadTotal(user.id)]);
  return <CabinetNav lang={lang} t={t.nav} badges={{ likes: incoming, chats: unread }} />;
}

async function BlockGate({ lang, t, deletion, children }: { lang: Locale; t: Dictionary["cabinet"]; deletion: Dictionary["deletion"]; children: ReactNode }) {
  const user = await requireUser(lang);
  // Запрошено удаление (ТЗ 5.2): вместо кабинета — «Отменить удаление»
  if (user.deletionPending) {
    const req = await pendingDeletion(user.id);
    const df = new Intl.DateTimeFormat(htmlLang[lang], { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bishkek" });
    return (
      <main className="px-4 py-8 sm:px-8 lg:py-12">
        <DeletionPending requested={req ? df.format(req.requestedAt) : ""} date={req ? df.format(req.scheduledAt) : ""} t={deletion} />
      </main>
    );
  }
  if (!user.blocked) return children;
  const { ban, appeal } = await getBlockState(user.id);
  return (
    <main className="px-4 py-8 sm:px-8 lg:py-12">
      <BlockedView t={t.blocked} locale={htmlLang[lang]} ban={ban} appeal={appeal} />
    </main>
  );
}

export default async function CabinetLayout({ children, params }: LayoutProps<"/[lang]/cabinet">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.cabinet;

  return (
    <div className="min-h-screen bg-cream">
      <header className="sticky top-0 z-40 border-b border-line bg-cream/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-8">
          <Link href={`/${lang}/cabinet`} className="flex items-center gap-2.5">
            <LogoMark className="h-9 w-9 rounded-xl shadow-md shadow-rose/25" />
            <span className="font-display text-[1.5rem] leading-none font-bold tracking-[-0.02em] text-navy-2">Nasip</span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3">
            <Suspense fallback={null}>
              <AccountName lang={lang} />
            </Suspense>
            <Suspense fallback={null}>
              <NotificationBell lang={lang} locale={htmlLang[lang]} t={dict.notifications} />
            </Suspense>
            <AdminLangSwitch lang={lang} path="/cabinet" label={dict.nav.langLabel} />
            <form action={logoutAction.bind(null, lang)}>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3.5 py-2 text-sm font-semibold text-navy transition-colors hover:border-rose/40 hover:text-rose"
              >
                <LogoutIcon className="h-4 w-4" strokeWidth={2} />
                <span className="hidden sm:inline">{t.logout}</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      <Suspense fallback={<div className="mx-auto max-w-6xl px-4 py-8 sm:px-8"><PanelSkeleton /></div>}>
        <BlockGate lang={lang} t={t} deletion={dict.deletion}>
          <div className="mx-auto max-w-6xl gap-8 px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-8 lg:grid lg:grid-cols-[14rem_1fr] lg:py-8">
            <aside className="lg:sticky lg:top-24 lg:self-start">
              <Suspense fallback={<CabinetNav lang={lang} t={t.nav} />}>
                <NavWithBadges lang={lang} t={t} />
              </Suspense>
            </aside>
            <main className="min-w-0">{children}</main>
          </div>
          {/* Входящие звонки и «вернуться в звонок» — на любой странице кабинета */}
          <Suspense fallback={null}>
            <CallWatcher lang={lang} t={dict.calls} />
          </Suspense>
        </BlockGate>
      </Suspense>
    </div>
  );
}
