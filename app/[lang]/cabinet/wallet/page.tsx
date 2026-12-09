import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PanelSkeleton } from "@/components/admin/ui";
import { VideoIcon } from "@/components/cabinet/call-icons";
import { TopUpForm } from "@/components/cabinet/top-up-form";
import { ArrowDownIcon, ArrowUpIcon, CheckIcon, WalletIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { isWaliAccount } from "@/lib/wali/wali";
import { activeHold, callPrice, getPayment, getWallet, MAX_TOP_UP_SOM, MIN_TOP_UP_SOM, som, walletHistory } from "@/lib/wallet/wallet";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: PageProps<"/[lang]/cabinet/wallet">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).wallet.metaTitle, robots: { index: false, follow: false } };
}

/** Кошелёк (ТЗ 3.16): баланс, пополнение, история пополнений и списаний. */
export default async function WalletPage({ params, searchParams }: PageProps<"/[lang]/cabinet/wallet">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Wallet lang={lang} dict={dict} searchParams={searchParams} />
    </Suspense>
  );
}

async function Wallet({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const t = dict.wallet;
  const user = await requireUser(lang);
  if (await isWaliAccount(user.id)) redirect(`/${lang}/cabinet/guardian`);
  const sp = await searchParams;
  const paymentId = typeof sp.payment === "string" && UUID_RE.test(sp.payment) ? sp.payment : null;
  const [wallet, history, price, hold, payment] = await Promise.all([getWallet(user.id), walletHistory(user.id), callPrice(), activeHold(user.id), paymentId ? getPayment(user.id, paymentId) : null]);

  const nf = new Intl.NumberFormat(htmlLang[lang], { maximumFractionDigits: 2 });
  const money = (v: bigint | number) => `${nf.format(som(v))} ${t.currency}`;
  const priceSom = som(price);
  const calls = price > BigInt(0) ? Number(wallet.available / price) : null;
  const dateTime = new Intl.DateTimeFormat(htmlLang[lang], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bishkek" });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{t.title}</h1>
        <p className="mt-1 max-w-2xl text-sm text-navy/70 sm:text-base">{t.subtitle.replace("{price}", nf.format(priceSom))}</p>
      </div>
      {/* Итог оплаты после возврата со страницы провайдера */}
      {payment ? (
        payment.status === "succeeded" ? (
          <p className="flex items-start gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200" role="status">
            <CheckIcon className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} />
            {(user.email && payment.provider !== "test" ? t.paid : t.paidNoEmail).replace("{amount}", money(payment.amount)).replace("{receipt}", payment.receipt?.receiptNumber ?? "—")}
          </p>
        ) : payment.status === "pending" ? (
          <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">{t.pending}</p>
        ) : (
          <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">{t.notPaid}</p>
        )
      ) : null}

      {/* Телефон: баланс → пополнение → история; компьютер: слева баланс и история, справа пополнение */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr]">
          {/* Баланс */}
          <section className="relative overflow-hidden lg:col-start-1 lg:row-start-1 rounded-[2rem] bg-[linear-gradient(130deg,var(--color-rose-dark),var(--color-rose),var(--color-rose-light))] p-6 text-white shadow-lg shadow-rose/25 sm:p-8">
            <div className="pointer-events-none absolute -top-16 -right-10 h-56 w-56 rounded-full bg-white/15 blur-2xl" />
            <WalletIcon className="pointer-events-none absolute right-6 bottom-5 h-24 w-24 text-white/15" strokeWidth={1.4} />
            <p className="relative text-sm font-semibold tracking-wide text-white/80 uppercase">{t.balance}</p>
            <p className="relative mt-2 font-display text-5xl font-extrabold tracking-tight tabular-nums sm:text-6xl">
              {nf.format(som(wallet.balance))} <span className="text-2xl font-bold text-white/80 sm:text-3xl">{t.currency}</span>
            </p>
            <div className="relative mt-4 flex flex-wrap gap-2 text-sm">
              {wallet.held > BigInt(0) ? (
                <>
                  <span className="rounded-full bg-white/20 px-3 py-1 font-semibold backdrop-blur">{t.available.replace("{amount}", money(wallet.available))}</span>
                  {hold ? <span className="rounded-full bg-white/20 px-3 py-1 font-semibold backdrop-blur">{t.held.replace("{amount}", money(wallet.held))}</span> : null}
                </>
              ) : null}
              {calls !== null ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 font-bold text-rose-dark">
                  <VideoIcon className="h-4 w-4" />
                  {t.callsLeft[new Intl.PluralRules(htmlLang[lang]).select(calls) as "one" | "few" | "many" | "other"].replace("{count}", String(calls))}
                </span>
              ) : null}
            </div>
          </section>

        <aside className="space-y-5 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <section className="rounded-[1.75rem] bg-white p-5 shadow-[0_10px_30px_-22px_rgb(var(--shadow-tint)/0.5)] ring-1 ring-line sm:p-6">
            <h2 className="mb-4 font-display text-lg font-bold text-navy">{t.topUpTitle}</h2>
            <TopUpForm lang={lang} min={MIN_TOP_UP_SOM} max={MAX_TOP_UP_SOM} t={t} />
          </section>
          {priceSom > 0 ? (
            <section className="rounded-[1.75rem] bg-blush/70 p-5 ring-1 ring-line sm:p-6">
              <h2 className="mb-3 font-display text-base font-bold text-navy">{t.rules.title}</h2>
              <ul className="space-y-2.5">
                {t.rules.items.map((r) => (
                  <li key={r} className="flex gap-2.5 text-sm leading-relaxed text-navy/80">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-rose" />
                    {r.replace("{price}", nf.format(priceSom))}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>

          {/* История */}
          <section className="rounded-[1.75rem] bg-white p-5 shadow-[0_10px_30px_-22px_rgb(var(--shadow-tint)/0.5)] ring-1 ring-line sm:p-6 lg:col-start-1 lg:row-start-2">
            <h2 className="mb-4 font-display text-lg font-bold text-navy">{t.history}</h2>
            {history.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">{t.historyEmpty}</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {history.map((h) => (
                  <li key={h.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${h.type === "call_charge" ? "bg-blush text-rose" : h.type === "refund" ? "bg-sky-50 text-sky-600" : "bg-emerald-50 text-emerald-600"}`}>
                      {h.type === "call_charge" ? <VideoIcon className="h-5 w-5" /> : h.type === "refund" ? <ArrowDownIcon className="h-5 w-5" strokeWidth={2.2} /> : <ArrowUpIcon className="h-5 w-5" strokeWidth={2.2} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-navy">{h.type === "call_charge" && h.partner ? t.callWith.replace("{name}", h.partner) : t.types[h.type]}</span>
                      <span className="block text-xs text-muted">{dateTime.format(h.createdAt)}</span>
                    </span>
                    <span className={`shrink-0 font-display text-base font-bold tabular-nums ${h.sign > 0 ? "text-emerald-600" : "text-navy"}`}>
                      {h.sign > 0 ? "+" : "−"}
                      {money(h.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
      </div>
    </div>
  );
}
