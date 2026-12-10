import { VideoIcon } from "@/components/cabinet/call-icons";
import { AlertIcon, HeartIcon, ShieldCheckIcon, WalletIcon } from "@/components/landing/icons";
import type { Category } from "@/lib/notifications/catalog";

const STYLE: Record<Category, string> = {
  likes: "bg-rose-soft text-rose",
  messages: "bg-sky-50 text-sky-600",
  calls: "bg-violet-50 text-violet-600",
  wali: "bg-emerald-50 text-emerald-600",
  account: "bg-amber-50 text-amber-600",
  wallet: "bg-teal-50 text-teal-600",
};

/** Значок уведомления по группе (блокировка — красный) */
export function NotificationIcon({ category, type }: { category: Category; type: string }) {
  const danger = type === "account_blocked" || type.endsWith("_rejected");
  const cls = danger ? "bg-red-50 text-red-600" : STYLE[category];
  const icon =
    category === "likes" ? (
      <HeartIcon className="h-4.5 w-4.5" strokeWidth={2.2} />
    ) : category === "calls" ? (
      <VideoIcon className="h-4.5 w-4.5" />
    ) : category === "wallet" ? (
      <WalletIcon className="h-4.5 w-4.5" strokeWidth={2.2} />
    ) : danger || category === "account" ? (
      danger ? <AlertIcon className="h-4.5 w-4.5" strokeWidth={2.2} /> : <ShieldCheckIcon className="h-4.5 w-4.5" strokeWidth={2.2} />
    ) : (
      <ShieldCheckIcon className="h-4.5 w-4.5" strokeWidth={2.2} />
    );
  return <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${cls}`}>{icon}</span>;
}

/** «5 мин назад», «вчера», «3 дня назад» */
export function timeAgo(iso: string, now: number, locale: string) {
  const diff = (new Date(iso).getTime() - now) / 1000;
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(Math.round(diff), "second");
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 7 * 86_400) return rtf.format(Math.round(diff / 86_400), "day");
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "Asia/Bishkek" }).format(new Date(iso));
}
