import { getUserIdentity } from "@/lib/auth/user";
import { latestIncoming, unreadTotal } from "@/lib/chat/chat";
import { hasLocale } from "@/lib/i18n/config";
import { kickDispatchThrottled } from "@/lib/notifications/dispatch";
import { inbox, unreadCount } from "@/lib/notifications/inbox";

/** Колокольчик: ?count=1 — счётчики для частого опроса, иначе — последние уведомления. */
export async function GET(request: Request) {
  const user = await getUserIdentity();
  if (!user) return Response.json({ unread: 0, items: [] }, { status: 401 });
  const url = new URL(request.url);
  const lang = url.searchParams.get("lang") ?? "ru";
  if (url.searchParams.get("count") === "1") {
    // Частый опрос: непрочитанные уведомления и сообщения + последнее входящее сообщение (звук и плашка)
    kickDispatchThrottled();
    const [unread, chats, latest] = await Promise.all([unreadCount(user.id), unreadTotal(user.id), latestIncoming(user.id)]);
    return Response.json({ unread, chats, latest }, { headers: { "Cache-Control": "no-store" } });
  }
  return Response.json(await inbox(user.id, hasLocale(lang) ? lang : "ru"), { headers: { "Cache-Control": "no-store" } });
}
