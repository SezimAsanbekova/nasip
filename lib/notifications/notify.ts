import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { kickDispatch } from "./dispatch";

type Db = Prisma.TransactionClient | typeof prisma;

/** Ключи текста по виду: like_received → notifications.like.received.* */
function keys(type: string) {
  const [head, ...rest] = type.split("_");
  const path = `notifications.${head}.${rest.join("_") || "default"}`;
  return { titleKey: `${path}.title`, bodyKey: `${path}.body` };
}

/**
 * Создать уведомление. В кабинете оно видно сразу; письмо и push отправит рассылка
 * (раз в несколько секунд — lib/notifications/dispatch.ts), а kick ускоряет её.
 * read: true — служебное (новое сообщение, входящий звонок): в списке не показывается.
 */
export async function notify(db: Db, userId: string, type: string, data: Record<string, unknown> = {}, opts: { read?: boolean } = {}) {
  await db.notification.create({ data: { userId, notificationType: type, ...keys(type), data: data as Prisma.InputJsonValue, isRead: opts.read ?? false, readAt: opts.read ? new Date() : null } });
  if (db === prisma) kickDispatch();
}

/**
 * Новое сообщение: не чаще раза в 10 минут на чат — иначе каждое сообщение превратится в письмо.
 * Пока человек на сайте, push покажет только если вкладка не активна (решает service worker).
 */
export async function notifyMessage(recipientId: string, senderId: string, chatId: string) {
  const recent = await prisma.notification.count({
    where: { userId: recipientId, notificationType: "message_received", createdAt: { gt: new Date(Date.now() - 10 * 60_000) }, data: { path: ["chatId"], equals: chatId } },
  });
  if (recent) return;
  await notify(prisma, recipientId, "message_received", { chatId, fromUserId: senderId }, { read: true });
}
