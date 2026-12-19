import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { VideoIcon } from "@/components/cabinet/call-icons";
import { PublicPageHeader } from "@/components/content-page";
import { ArrowRightIcon, FlagIcon, GearIcon, LockIcon, PlusIcon, ShieldCheckIcon, WalletIcon } from "@/components/landing/icons";
import { hasLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { getFaq } from "@/lib/landing/data";
import { getSupportContacts } from "@/lib/support";

export async function generateMetadata({ params }: PageProps<"/[lang]/support">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return {
    title: dict.support.metaTitle,
    description: dict.support.subtitle,
    alternates: { canonical: `/${lang}/support`, languages: { ru: "/ru/support", ky: "/kg/support" } },
  };
}

const QUICK_ICONS = [LockIcon, WalletIcon, FlagIcon, ShieldCheckIcon, VideoIcon, GearIcon];

function MailIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );
}

function TelegramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M21 4 3 11l6 2.5M21 4l-3 16-6.5-5.5M21 4 9 13.5m0 0V19l2.5-4.5" />
    </svg>
  );
}

/** Поддержка: как связаться, быстрые ответы со ссылками, частые вопросы (из админки) и документы. */
export default async function SupportPage({ params }: PageProps<"/[lang]/support">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const [dict, contacts, faq] = await Promise.all([getDictionary(lang), getSupportContacts(), getFaq(lang)]);
  const t = dict.support;
  const hasContacts = Boolean(contacts.email || contacts.telegram);
  const docs = (["rules", "privacy", "terms", "offer"] as const).map((slug) => ({ href: `/${lang}/${slug}`, label: dict.footer.links[slug] }));

  return (
    <main className="min-h-screen bg-cream">
      <PublicPageHeader lang={lang} path="/support" backLabel={dict.contentPage.back} langLabel={dict.nav.langLabel} />
      <div className="mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-14">
        <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{t.title}</h1>
        <p className="mt-3 leading-relaxed text-muted">{t.subtitle}</p>

        {/* Как связаться */}
        <section aria-labelledby="support-contact" className="mt-8 rounded-[1.75rem] bg-white p-6 shadow-[0_8px_30px_-12px_rgb(var(--shadow-tint)/0.25)] sm:p-7">
          <h2 id="support-contact" className="font-display text-xl font-bold text-navy">{t.contactTitle}</h2>
          {hasContacts ? (
            <>
              <p className="mt-2 text-[0.95rem] leading-relaxed text-muted">{t.contactText}</p>
              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                {contacts.telegram ? (
                  <a href={contacts.telegram} target="_blank" rel="noopener noreferrer" className="flex flex-1 items-center justify-center gap-2.5 rounded-full bg-rose-btn px-5 py-3.5 font-semibold text-white shadow-md shadow-rose/20 transition-colors hover:bg-rose-btn-hover">
                    <TelegramIcon className="h-5 w-5" />
                    {t.telegram}
                  </a>
                ) : null}
                {contacts.email ? (
                  <a href={`mailto:${contacts.email}`} className="flex flex-1 items-center justify-center gap-2.5 rounded-full border border-line bg-white px-5 py-3.5 font-semibold text-navy transition-colors hover:border-rose/40">
                    <MailIcon className="h-5 w-5" />
                    <span className="truncate">{contacts.email}</span>
                  </a>
                ) : null}
              </div>
            </>
          ) : (
            <p className="mt-2 rounded-2xl bg-blush px-4 py-3 text-[0.95rem] text-muted">{t.contactSoon}</p>
          )}
          <p className="mt-4 flex items-start gap-2 text-sm text-muted">
            <LockIcon className="mt-0.5 h-4 w-4 shrink-0" />
            {t.privacyNote}
          </p>
        </section>

        {/* Быстрые ответы */}
        <section aria-labelledby="support-quick" className="mt-10">
          <h2 id="support-quick" className="font-display text-2xl font-bold text-navy">{t.quickTitle}</h2>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {t.quick.map((q, i) => {
              const Icon = QUICK_ICONS[i] ?? ShieldCheckIcon;
              return (
                <li key={q.href} className="flex flex-col rounded-3xl bg-white p-5 shadow-[0_8px_30px_-16px_rgb(var(--shadow-tint)/0.25)]">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blush text-rose">
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-3 font-display text-lg font-semibold text-navy">{q.title}</h3>
                  <p className="mt-1.5 flex-1 text-[0.95rem] leading-relaxed text-muted">{q.text}</p>
                  <Link href={`/${lang}${q.href}`} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-rose hover:text-rose-dark">
                    {q.link}
                    <ArrowRightIcon className="h-4 w-4" strokeWidth={2.2} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Частые вопросы — те же, что на главной (Админка → Контент → FAQ) */}
        {faq.length ? (
          <section aria-labelledby="support-faq" className="mt-10">
            <h2 id="support-faq" className="font-display text-2xl font-bold text-navy">{t.faqTitle}</h2>
            <div className="mt-5 space-y-2.5">
              {faq.map((item) => (
                <details key={item.id} name="support-faq" className="group rounded-3xl border-2 border-transparent bg-white px-5 transition-colors open:border-rose/30">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-display text-base font-semibold text-navy">
                    {item.question}
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blush text-rose transition-transform duration-300 group-open:rotate-[135deg]">
                      <PlusIcon className="h-4 w-4" strokeWidth={2.4} />
                    </span>
                  </summary>
                  <p className="pb-5 text-[0.95rem] leading-relaxed whitespace-pre-line text-muted">{item.answer}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}

        {/* Документы */}
        <section aria-labelledby="support-docs" className="mt-10">
          <h2 id="support-docs" className="font-display text-2xl font-bold text-navy">{t.docsTitle}</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {docs.map((d) => (
              <li key={d.href}>
                <Link href={d.href} className="inline-block rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-navy transition-colors hover:border-rose/40 hover:text-rose">
                  {d.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-10">
          <Link href={`/${lang}`} className="text-sm font-semibold text-rose hover:text-rose-dark">← {dict.contentPage.back}</Link>
        </p>
      </div>
    </main>
  );
}
