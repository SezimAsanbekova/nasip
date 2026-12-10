import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { NotificationList } from "@/components/cabinet/notification-list";
import { requireUser } from "@/lib/auth/user";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { inbox } from "@/lib/notifications/inbox";

export async function generateMetadata({ params }: PageProps<"/[lang]/cabinet/notifications">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).notifications.metaTitle, robots: { index: false, follow: false } };
}

/** Все уведомления (ТЗ 3.14: «в интерфейсе»). */
export default async function NotificationsPage({ params }: PageProps<"/[lang]/cabinet/notifications">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.notifications;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{t.title}</h1>
        <p className="mt-1 max-w-2xl text-sm text-navy/70 sm:text-base">{t.subtitle}</p>
      </div>
      <Suspense fallback={<PanelSkeleton />}>
        <List lang={lang} t={t} />
      </Suspense>
    </div>
  );
}

async function List({ lang, t }: { lang: Locale; t: Dictionary["notifications"] }) {
  const user = await requireUser(lang);
  const { items } = await inbox(user.id, lang, 60);
  return <NotificationList initial={items} locale={htmlLang[lang]} t={t} />;
}
