import { getActiveUser } from "@/lib/auth/user";
import { getChat, listMessages, markRead } from "@/lib/chat/chat";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Новые сообщения чата после номера ?after= (опрос раз в несколько секунд).
 * Права — на каждый запрос: только участник чата, только активный аккаунт.
 * ?read=1 — окно чата открыто и видно: отмечаем полученное прочитанным.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/chat/[id]/messages">) {
  const { id } = await params;
  const user = await getActiveUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!UUID_RE.test(id)) return Response.json({ error: "not_found" }, { status: 404 });

  const chat = await getChat(user.id, id);
  if (!chat) return Response.json({ error: "not_found" }, { status: 404 });

  const url = new URL(request.url);
  const after = Math.max(0, Number.parseInt(url.searchParams.get("after") ?? "0", 10) || 0);
  const messages = await listMessages(user.id, id, after);
  const last = messages.at(-1)?.seq ?? after;
  if (url.searchParams.get("read") === "1" && last > 0) await markRead(user.id, id, last);

  return Response.json(
    { messages, otherReadSequence: chat.otherReadSequence, otherTyping: chat.otherTyping, wallpaper: chat.wallpaper, canWrite: chat.canWrite, closed: chat.closed },
    { headers: { "Cache-Control": "no-store" } },
  );
}
