import "server-only";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { hasLocale, htmlLang } from "@/lib/i18n/config";
import { deliverMessage } from "@/lib/messaging";
import { prisma } from "@/lib/prisma";

/** Электронный чек на e-mail после пополнения (ТЗ 3.16). Фискализация — после выбора провайдера и консультации бухгалтера. */
export async function sendReceipt(paymentId: string, lang: string) {
  const p = await prisma.payment.findUnique({ where: { id: paymentId }, select: { amount: true, paidAt: true, status: true, provider: true, user: { select: { email: true } }, receipt: { select: { receiptNumber: true } } } });
  // Тестовая оплата — не настоящие деньги, чек на почту не отправляем
  if (!p || p.status !== "succeeded" || p.provider === "test" || !p.user.email || !p.receipt) return false;
  const locale = hasLocale(lang) ? lang : "ru";
  const dict = await getDictionary(locale);
  const t = dict.wallet.receipt;
  const amount = `${new Intl.NumberFormat(htmlLang[locale]).format(Number(p.amount) / 100)} ${dict.wallet.currency}`;
  const date = new Intl.DateTimeFormat(htmlLang[locale], { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Bishkek" }).format(p.paidAt ?? new Date());
  const intro = t.intro.replace("{amount}", amount).replace("{receipt}", p.receipt.receiptNumber).replace("{date}", date);
  return deliverMessage({
    channel: "email",
    to: p.user.email,
    subject: `Nasip: ${t.subject}`,
    text: `${t.title}\n\n${intro}\n\n${t.note}`,
    email: { lang: locale, title: t.title, intro: [intro], note: t.note, footer: dict.email },
  });
}
