import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { authButtonClass } from "@/components/auth/form-kit";
import { requireUser } from "@/lib/auth/user";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { testPaymentsAllowed } from "@/lib/wallet/provider";
import { getPayment, som } from "@/lib/wallet/wallet";
import { testPayAction } from "./actions";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: PageProps<"/[lang]/pay/test/[id]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).wallet.test.metaTitle, robots: { index: false, follow: false } };
}

/** Тестовая страница оплаты вместо банка — пока не подключён платёжный провайдер. Только в разработке. */
export default function TestPayPage({ params }: PageProps<"/[lang]/pay/test/[id]">) {
  return (
    <Suspense fallback={null}>
      <Pay params={params} />
    </Suspense>
  );
}

async function Pay({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang, id } = await params;
  if (!hasLocale(lang) || !UUID_RE.test(id) || !testPaymentsAllowed()) notFound();
  const dict = await getDictionary(lang);
  return (
    <AuthShell lang={lang} path={`/pay/test/${id}`} toHome={dict.siteLogin.toHome} langLabel={dict.nav.langLabel}>
      <Body lang={lang} id={id} dict={dict} />
    </AuthShell>
  );
}

async function Body({ lang, id, dict }: { lang: Locale; id: string; dict: Dictionary }) {
  const t = dict.wallet.test;
  const user = await requireUser(lang);
  const payment = await getPayment(user.id, id);
  if (!payment || payment.provider !== "test") notFound();
  if (payment.status !== "pending") redirect(`/${lang}/cabinet/wallet?payment=${id}`);
  const amount = `${new Intl.NumberFormat(htmlLang[lang]).format(som(payment.amount))} ${dict.wallet.currency}`;
  const act = (outcome: "succeeded" | "failed" | "cancelled") => testPayAction.bind(null, lang, id, outcome);
  return (
    <>
      <p className="inline-flex items-center gap-2 rounded-full bg-amber-100 px-3.5 py-1.5 text-xs font-bold tracking-[0.14em] text-amber-900 uppercase">{t.badge}</p>
      <h1 className="mt-5 font-display text-3xl font-bold text-navy">{t.title.replace("{amount}", amount)}</h1>
      <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm leading-relaxed text-amber-900 ring-1 ring-amber-200">{t.text}</p>
      <div className="mt-6 space-y-3">
        <form action={act("succeeded")}>
          <button type="submit" className={authButtonClass}>
            {t.pay}
          </button>
        </form>
        <div className="grid grid-cols-2 gap-3">
          <form action={act("failed")}>
            <button type="submit" className="w-full rounded-full border border-line bg-white px-4 py-3 text-sm font-semibold text-navy hover:border-rose/40">
              {t.fail}
            </button>
          </form>
          <form action={act("cancelled")}>
            <button type="submit" className="w-full rounded-full border border-line bg-white px-4 py-3 text-sm font-semibold text-muted hover:text-navy">
              {t.cancel}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
