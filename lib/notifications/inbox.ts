import "server-only";
import { prisma } from "@/lib/prisma";
import { CATEGORIES, HIDDEN_TYPES, type Category, type Channel } from "./catalog";
import { renderNotifications } from "./render";

/** Уведомления для колокольчика и страницы (без служебных: сообщения и входящие звонки). */
export async function inbox(userId: string, lang: string, take = 15) {
  const where = { userId, notificationType: { notIn: HIDDEN_TYPES } };
  const [unread, rows] = await Promise.all([
    prisma.notification.count({ where: { ...where, isRead: false } }),
    prisma.notification.findMany({ where, orderBy: { createdAt: "desc" }, take, select: { id: true, notificationType: true, titleKey: true, bodyKey: true, data: true, isRead: true, createdAt: true } }),
  ]);
  return { unread, items: await renderNotifications(rows, lang) };
}

export async function unreadCount(userId: string) {
  return prisma.notification.count({ where: { userId, isRead: false, notificationType: { notIn: HIDDEN_TYPES } } });
}

export async function markRead(userId: string, id: string) {
  await prisma.notification.updateMany({ where: { id, userId, isRead: false }, data: { isRead: true, readAt: new Date() } });
}

export async function markAllRead(userId: string) {
  await prisma.notification.updateMany({ where: { userId, isRead: false }, data: { isRead: true, readAt: new Date() } });
}

/** Настройки уведомлений по группам (нет записи — всё включено). */
export async function notificationPrefs(userId: string): Promise<Record<Category, Record<Channel, boolean>>> {
  const rows = await prisma.notificationPreference.findMany({ where: { userId }, select: { notificationType: true, emailEnabled: true, pushEnabled: true } });
  return Object.fromEntries(
    CATEGORIES.map((c) => {
      const r = rows.find((x) => x.notificationType === c);
      return [c, { email: r?.emailEnabled ?? true, push: r?.pushEnabled ?? true }];
    }),
  ) as Record<Category, Record<Channel, boolean>>;
}
