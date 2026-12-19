import "server-only";
import { after } from "next/server";
import * as webpush from "web-push";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { hasLocale } from "@/lib/i18n/config";
import { deliverMessage } from "@/lib/messaging";
import { prisma } from "@/lib/prisma";
import { ALWAYS_EMAIL, categoryOf, NO_EMAIL, type Category } from "./catalog";
import { renderNotifications } from "./render";

/**
 * Рассылка уведомлений по внешним каналам: e-mail и браузерный push (ТЗ 3.14).
 * Работает фоном раз в несколько секунд (instrumentation.ts) и сразу после notify().
 * Каждое уведомление обрабатывается один раз: запись delivery(in_app) — «взял в работу».
 */

const MAX_AGE_MS = 60 * 60_000;
/** Письмо о новом сообщении — только если человек не заходил хотя бы 5 минут */
const OFFLINE_MS = 5 * 60_000;

export function pushConfigured() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export function vapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY ?? "";
}

let vapidReady = false;
function ensureVapid() {
  if (vapidReady || !pushConfigured()) return vapidReady;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:support@nasip.kg", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  vapidReady = true;
  return true;
}

/** Настройки человека: по группе и каналу (нет записи — включено). */
async function preferences(userId: string) {
  const rows = await prisma.notificationPreference.findMany({ where: { userId }, select: { notificationType: true, emailEnabled: true, pushEnabled: true } });
  const map = new Map(rows.map((r) => [r.notificationType, r]));
  return (category: Category, channel: "email" | "push") => {
    const p = map.get(category);
    return p ? (channel === "email" ? p.emailEnabled : p.pushEnabled) : true;
  };
}

/** Адрес сайта для ссылок в письмах и push */
const appUrl = () => (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Тестовые аккаунты (@test.kg) в разработке: письма не отправляем — иначе вернутся ошибками на почту отправителя */
const isTestAddress = (email: string) => process.env.NODE_ENV !== "production" && /@test\.kg$/i.test(email);

async function sendOne(n: { id: string; userId: string; notificationType: string; titleKey: string; bodyKey: string; data: unknown; isRead: boolean; createdAt: Date }) {
  const user = await prisma.user.findUnique({ where: { id: n.userId }, select: { email: true, emailVerifiedAt: true, status: true, preferredLanguageCode: true, lastActiveAt: true } });
  if (!user) return;
  const lang = hasLocale(user.preferredLanguageCode) ? user.preferredLanguageCode : "ru";
  const [rendered] = await renderNotifications([n], lang);
  const allowed = await preferences(n.userId);
  const category = categoryOf(n.notificationType);
  const url = `${appUrl()}${rendered.href}`;

  // ---------- push ----------
  if (ensureVapid() && allowed(category, "push")) {
    const subs = await prisma.pushSubscription.findMany({ where: { userId: n.userId, isActive: true }, select: { id: true, endpoint: true, p256dhKey: true, authKey: true } });
    if (subs.length) {
      const payload = JSON.stringify({ title: rendered.title, body: rendered.body, url, tag: n.notificationType === "message_received" ? `chat-${String((n.data as { chatId?: string })?.chatId ?? "")}` : n.id, call: n.notificationType === "call_incoming" });
      let sent = 0;
      for (const s of subs) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dhKey, auth: s.authKey } }, payload, { TTL: n.notificationType === "call_incoming" ? 30 : 24 * 3600, urgency: n.notificationType === "call_incoming" ? "high" : "normal" });
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          // Подписка больше не действует (браузер отозвал) — выключаем
          if (code === 404 || code === 410) await prisma.pushSubscription.update({ where: { id: s.id }, data: { isActive: false } });
        }
      }
      await prisma.notificationDelivery.create({ data: { notificationId: n.id, channel: "push", provider: "webpush", status: sent ? "sent" : "failed", attemptsCount: 1, sentAt: sent ? new Date() : null } }).catch(() => {});
    }
  }

  // ---------- e-mail ----------
  if (NO_EMAIL.includes(n.notificationType) || !user.email || !user.emailVerifiedAt || isTestAddress(user.email)) return;
  if (!ALWAYS_EMAIL.includes(n.notificationType) && !allowed(category, "email")) return;
  // О сообщениях пишем, только если человек не на сайте
  if (n.notificationType === "message_received" && user.lastActiveAt && Date.now() - user.lastActiveAt.getTime() < OFFLINE_MS) return;
  const dict = await getDictionary(lang);
  const ok = await deliverMessage({
    channel: "email",
    to: user.email,
    subject: `Nasip: ${rendered.title}`,
    text: `${rendered.title}\n\n${rendered.body}\n\n${url}`,
    email: { lang, title: rendered.title, intro: rendered.body ? [rendered.body] : [], button: { label: dict.notifications.open, href: url }, note: dict.notifications.emailNote, footer: dict.email },
  });
  await prisma.notificationDelivery.create({ data: { notificationId: n.id, channel: "email", provider: "smtp", status: ok ? "sent" : "failed", attemptsCount: 1, sentAt: ok ? new Date() : null, errorMessage: ok ? null : "smtp" } }).catch(() => {});
}

let running = false;
let again = false;

/** Обработать новые уведомления (те, что ещё не брали в работу). */
export async function dispatchPending() {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    do {
      again = false;
      const batch = await prisma.notification.findMany({
        where: { createdAt: { gt: new Date(Date.now() - MAX_AGE_MS) }, deliveries: { none: { channel: "in_app" } } },
        orderBy: { createdAt: "asc" },
        take: 50,
        select: { id: true, userId: true, notificationType: true, titleKey: true, bodyKey: true, data: true, isRead: true, createdAt: true },
      });
      for (const n of batch) {
        // «Взял в работу» — уникальная запись; второй обработчик её не создаст
        const claimed = await prisma.notificationDelivery.createMany({ data: [{ notificationId: n.id, channel: "in_app", status: "delivered", sentAt: new Date() }], skipDuplicates: true });
        if (claimed.count !== 1) continue;
        try {
          await sendOne(n);
        } catch (e) {
          console.error("[notifications] dispatch failed:", e instanceof Error ? e.message : e);
        }
      }
      if (batch.length === 50) again = true;
    } while (again);
  } finally {
    running = false;
  }
}

/**
 * Запустить рассылку сейчас, не дожидаясь фонового цикла.
 * На Vercel (serverless) фонового цикла нет, а таймер после ответа может не сработать —
 * поэтому внутри запроса используем after(): Next.js доделает рассылку после ответа.
 */
export function kickDispatch() {
  const run = () => dispatchPending().catch(() => {});
  try {
    after(run);
  } catch {
    // Вне запроса (фоновая задача, скрипт) — обычный таймер
    setTimeout(() => void run(), 50);
  }
}

let lastOpportunistic = 0;

/**
 * Попутная рассылка: частые запросы (опрос колокольчика) раз в 10 секунд подбирают
 * уведомления, созданные внутри транзакций, — замена фонового цикла на Vercel.
 */
export function kickDispatchThrottled() {
  const now = Date.now();
  if (now - lastOpportunistic < 10_000) return;
  lastOpportunistic = now;
  kickDispatch();
}
