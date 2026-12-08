import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { WaliAcceptForm } from "@/components/cabinet/wali-accept-form";
import { getUserIdentity } from "@/lib/auth/user";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { getInvitation, isWaliAccount } from "@/lib/wali/wali";
import { acceptInviteAction } from "./actions";

export async function generateMetadata({ params }: PageProps<"/[lang]/wali/[token]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).wali.accept.metaTitle, robots: { index: false, follow: false } };
}

/** Приглашение вали по ссылке. Адрес читается внутри Suspense. */
export default function WaliInvitePage({ params }: PageProps<"/[lang]/wali/[token]">) {
  return (
    <Suspense fallback={null}>
      <Invite params={params} />
    </Suspense>
  );
}

async function Invite({ params }: { params: Promise<{ lang: string; token: string }> }) {
  const { lang, token } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.wali.accept;
  return (
    <AuthShell lang={lang} path={`/wali/${token}`} toHome={dict.siteLogin.toHome} langLabel={dict.nav.langLabel}>
      <p className="inline-flex items-center gap-2 rounded-full bg-blush px-3.5 py-1.5 text-xs font-bold tracking-[0.14em] text-rose uppercase">{t.badge}</p>
      <Body lang={lang} token={token} dict={dict} />
    </AuthShell>
  );
}

async function Body({ lang, token, dict }: { lang: Locale; token: string; dict: Dictionary }) {
  const t = dict.wali.accept;
  const inv = await getInvitation(token);
  const current = await getUserIdentity();
  const loggedInWali = current ? await isWaliAccount(current.id) : false;
  // Ссылка уже использована на этом телефоне — просто в кабинет вали
  if (!inv && loggedInWali) redirect(`/${lang}/cabinet`);
  if (!inv) return <p className="mt-5 rounded-2xl bg-rose-soft px-4 py-3 text-sm text-rose-dark">{t.expired}</p>;

  const action = acceptInviteAction.bind(null, lang, token);
  if (inv.loginFor) {
    if (current?.id === inv.loginFor) redirect(`/${lang}/cabinet`);
    return (
      <>
        <h1 className="mt-5 font-display text-2xl leading-tight font-bold text-navy sm:text-3xl">{t.loginTitle.replace("{name}", inv.name)}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{t.loginText.replace("{ward}", inv.wardName)}</p>
        {current ? <p className="mt-5 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{t.otherAccount}</p> : <WaliAcceptForm action={action} name="" askName={false} submitLabel={t.loginSubmit} t={t} />}
      </>
    );
  }

  return (
    <>
      <h1 className="mt-5 font-display text-2xl leading-tight font-bold text-navy sm:text-3xl">{t.title.replace("{name}", inv.wardName)}</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">{t.text}</p>
      <p className="mt-3 inline-flex rounded-full bg-rose-soft px-3 py-1 text-xs font-bold text-rose-dark">{t.relation.replace("{relation}", dict.wali.relations[inv.relation])}</p>
      {current && !loggedInWali ? (
        <p className="mt-5 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">{t.userAccount}</p>
      ) : (
        <WaliAcceptForm action={action} name={inv.name} askName={!current} submitLabel={current ? t.acceptLoggedIn : t.submit} t={t} />
      )}
    </>
  );
}
