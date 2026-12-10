"use server";

import { refresh } from "next/cache";
import { getUserIdentity } from "@/lib/auth/user";
import { CATEGORIES, type Category, type Channel } from "@/lib/notifications/catalog";
import { markAllRead, markRead } from "@/lib/notifications/inbox";
import { prisma } from "@/lib/prisma";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function markReadAction(id: string) {
  const user = await getUserIdentity();
  if (!user || !UUID_RE.test(id)) return;
  await markRead(user.id, id);
}

export async function markAllReadAction() {
  const user = await getUserIdentity();
  if (!user) return;
  await markAllRead(user.id);
  refresh();
}

/** Настройка: присылать ли группу уведомлений на почту / в браузер. */
export async function preferenceAction(category: string, channel: Channel, enabled: boolean) {
  const user = await getUserIdentity();
  if (!user || !(CATEGORIES as readonly string[]).includes(category) || (channel !== "email" && channel !== "push")) return false;
  const field = channel === "email" ? "emailEnabled" : "pushEnabled";
  await prisma.notificationPreference.upsert({
    where: { userId_notificationType: { userId: user.id, notificationType: category as Category } },
    create: { userId: user.id, notificationType: category, [field]: enabled },
    update: { [field]: enabled },
  });
  return true;
}

type Sub = { endpoint?: string; keys?: { p256dh?: string; auth?: string } };

/** Подписка этого браузера на push. */
export async function pushSubscribeAction(sub: Sub) {
  const user = await getUserIdentity();
  const endpoint = sub.endpoint ?? "";
  if (!user || !/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !sub.keys?.p256dh || !sub.keys.auth) return false;
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { userId: user.id, endpoint, p256dhKey: sub.keys.p256dh, authKey: sub.keys.auth },
    update: { userId: user.id, p256dhKey: sub.keys.p256dh, authKey: sub.keys.auth, isActive: true },
  });
  return true;
}

export async function pushUnsubscribeAction(endpoint: string) {
  const user = await getUserIdentity();
  if (!user) return;
  await prisma.pushSubscription.updateMany({ where: { endpoint, userId: user.id }, data: { isActive: false } });
}
