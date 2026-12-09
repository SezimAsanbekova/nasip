import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CallRoom } from "@/components/cabinet/call-room";
import { requireUser } from "@/lib/auth/user";
import { callState } from "@/lib/calls/calls";
import { hasLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: PageProps<"/[lang]/cabinet/calls/[id]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  return { title: (await getDictionary(lang)).calls.metaTitle, robots: { index: false, follow: false } };
}

/** Экран видеозвонка (участник или вали). Адрес читается внутри Suspense. */
export default function CallPage({ params }: PageProps<"/[lang]/cabinet/calls/[id]">) {
  return (
    <Suspense fallback={<div className="fixed inset-0 z-[60] bg-[#15121b]" />}>
      <Call params={params} />
    </Suspense>
  );
}

async function Call({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang, id } = await params;
  if (!hasLocale(lang) || !UUID_RE.test(id)) notFound();
  const user = await requireUser(lang);
  const state = await callState(user.id, id);
  if (!state) notFound();
  const dict = await getDictionary(lang);
  return <CallRoom key={id} lang={lang} callId={id} initial={state} t={dict.calls} />;
}
