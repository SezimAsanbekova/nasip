import "server-only";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { prisma } from "@/lib/prisma";
import { categoryOf, hrefOf, type Category } from "./catalog";

type Row = { id: string; notificationType: string; titleKey: string; bodyKey: string; data: unknown; isRead: boolean; createdAt: Date };

export type RenderedNotification = { id: string; type: string; category: Category; title: string; body: string; href: string; isRead: boolean; createdAt: string };

/** Значение по пути «a.b.c» в словаре */
function pick(tree: unknown, path: string): string | null {
  const v = path.split(".").reduce<unknown>((node, k) => (node && typeof node === "object" ? (node as Record<string, unknown>)[k] : undefined), tree);
  return typeof v === "string" ? v : null;
}

/** Тексты уведомлений на языке человека: имена собеседников, суммы, даты. */
export async function renderNotifications(rows: Row[], lang: string): Promise<RenderedNotification[]> {
  const locale: Locale = hasLocale(lang) ? lang : "ru";
  const dict = await getDictionary(locale);
  const data = (r: Row) => (r.data && typeof r.data === "object" ? (r.data as Record<string, unknown>) : {});
  const ids = [...new Set(rows.flatMap((r) => ["fromUserId", "withUserId", "wardUserId"].map((k) => data(r)[k]).filter((v): v is string => typeof v === "string")))];
  const people = new Map(
    (await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, waliName: true, profile: { select: { firstName: true } } } })).map((u) => [u.id, u.profile?.firstName ?? u.waliName ?? ""]),
  );
  const nf = new Intl.NumberFormat(htmlLang[locale], { maximumFractionDigits: 2 });
  const df = new Intl.DateTimeFormat(htmlLang[locale], { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bishkek" });
  const t = dict.notifications;

  return rows.map((r) => {
    const d = data(r);
    const who = [d.fromUserId, d.withUserId, d.wardUserId].find((v): v is string => typeof v === "string");
    const params: Record<string, string> = {
      name: (who && people.get(who)) || t.someone,
      amount: typeof d.amount === "number" ? `${nf.format(d.amount / 100)} ${dict.wallet.currency}` : "",
      date: typeof d.endsAt === "string" ? df.format(new Date(d.endsAt)) : "",
      reason: typeof d.reason === "string" ? d.reason : typeof d.comment === "string" ? d.comment : "",
      decision: typeof d.decision === "string" ? d.decision : "",
    };
    const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? "").replace(/\s+([.,])/g, "$1").trim();
    const key = r.titleKey.replace(/^notifications\./, "").replace(/\.title$/, "");
    // Блокировка навсегда — без даты
    const bodyKey = r.notificationType === "account_blocked" && !d.endsAt ? "account.blocked.bodyForever" : `${key}.body`;
    return {
      id: r.id,
      type: r.notificationType,
      category: categoryOf(r.notificationType),
      title: fill(pick(t, `${key}.title`) ?? t.fallback.title),
      body: fill(pick(t, bodyKey) ?? pick(t, `${key}.body`) ?? ""),
      href: hrefOf(r.notificationType, d, locale),
      isRead: r.isRead,
      createdAt: r.createdAt.toISOString(),
    };
  });
}
