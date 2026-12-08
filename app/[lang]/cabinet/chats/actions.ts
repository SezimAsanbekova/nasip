"use server";

import { redirect } from "next/navigation";
import { writeAudit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/auth/request";
import { getActiveUser } from "@/lib/auth/user";
import { closeChat, getChat, openChatWith, sendMessage, setTyping, setWallpaper, type SendResult } from "@/lib/chat/chat";
import { isWallpaper } from "@/lib/chat/wallpapers";
import { hasLocale } from "@/lib/i18n/config";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function sendAction(chatId: string, body: string, clientMessageId: string): Promise<SendResult> {
  const user = await getActiveUser();
  if (!user) return { ok: false, error: "not_found" };
  const result = await sendMessage(user.id, chatId, body, UUID_RE.test(clientMessageId) ? clientMessageId : null);
  if (!result.ok && result.error === "blocked_gross") {
    await writeAudit({ actorUserId: user.id, actorRole: "user", action: "chat.auto_blocked", entityType: "message", entityId: result.message?.id, meta: await getRequestMeta() });
  }
  return result;
}

/** «Написать» из анкеты или симпатий: открыть чат с этим человеком. */
export async function openChatAction(lang: string, profileId: string) {
  const user = await getActiveUser();
  const locale = hasLocale(lang) ? lang : "ru";
  if (!user) redirect(`/${locale}/cabinet`);
  const chatId = await openChatWith(user.id, profileId);
  redirect(chatId ? `/${locale}/cabinet/chats/${chatId}` : `/${locale}/cabinet/chats`);
}

export async function closeChatAction(lang: string, chatId: string) {
  const user = await getActiveUser();
  const locale = hasLocale(lang) ? lang : "ru";
  if (!user) redirect(`/${locale}/cabinet`);
  await closeChat(user.id, chatId);
  redirect(`/${locale}/cabinet/chats`);
}

/** «Печатает…»: вызывается из окна чата не чаще раза в несколько секунд, пока человек набирает. */
export async function typingAction(chatId: string, typing: boolean) {
  const user = await getActiveUser();
  if (!user || !UUID_RE.test(chatId)) return;
  const chat = await getChat(user.id, chatId);
  if (chat?.canWrite) await setTyping(user.id, chatId, typing);
}

/** Фон переписки: только себе или сразу обоим (тогда в чате появится служебное сообщение). */
export async function wallpaperAction(chatId: string, wallpaper: string, forBoth = false) {
  const user = await getActiveUser();
  if (!user || !UUID_RE.test(chatId) || !isWallpaper(wallpaper)) return { ok: false };
  const chat = await getChat(user.id, chatId);
  if (!chat) return { ok: false };
  // Менять фон собеседнику можно только в открытом чате
  await setWallpaper(user.id, chatId, wallpaper, forBoth && chat.canWrite);
  return { ok: true };
}
