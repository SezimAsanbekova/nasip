"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { acceptCallRulesAction, startCallAction } from "@/app/[lang]/cabinet/calls/actions";
import { CheckIcon } from "@/components/landing/icons";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import { VideoIcon } from "./call-icons";

type Texts = Dictionary["calls"];

/** Кнопка видеозвонка в шапке чата. Перед первым звонком — правила (скромный вид, без записи). */
export function CallButton({ lang, chatId, rulesAccepted, disabled, price, t }: { lang: string; chatId: string; rulesAccepted: boolean; disabled: boolean; price: number; t: Texts }) {
  const router = useRouter();
  const [rules, setRules] = useState(false);
  const [accepted, setAccepted] = useState(rulesAccepted);
  const [error, setError] = useState<{ text: string; topUp?: boolean } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), error.topUp ? 10000 : 6000);
    return () => clearTimeout(timer);
  }, [error]);

  const call = () =>
    start(async () => {
      const r = await startCallAction(chatId);
      if (r.callId) router.push(`/${lang}/cabinet/calls/${r.callId}`);
      else if (r.error === "rules") setRules(true);
      else if (r.error === "balance") setError({ text: t.errors.balance.replace("{price}", String(price)), topUp: true });
      else setError({ text: t.errors[r.error ?? "unavailable"] });
    });

  return (
    <>
      <button
        type="button"
        disabled={disabled || pending}
        onClick={() => (accepted ? call() : setRules(true))}
        aria-label={t.callTitle}
        title={t.callTitle}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-soft text-rose transition-colors hover:bg-rose-btn hover:text-white disabled:opacity-40 disabled:hover:bg-rose-soft disabled:hover:text-rose"
      >
        {pending ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <VideoIcon className="h-5 w-5" />}
      </button>

      {error
        ? createPortal(
            <div role="alert" className="fixed inset-x-4 top-20 z-[70] mx-auto flex max-w-md animate-fade-in flex-col items-center gap-3 rounded-2xl bg-navy px-4 py-3 text-center text-sm font-semibold text-white shadow-xl">
              {error.text}
              {error.topUp ? (
                <Link href={`/${lang}/cabinet/wallet`} className="rounded-full bg-white px-5 py-2 text-sm font-bold text-navy hover:bg-white/90">
                  {t.topUpLink}
                </Link>
              ) : null}
            </div>,
            document.body,
          )
        : null}

      {rules
        ? createPortal(
            <div className="fixed inset-0 z-[70] flex items-end justify-center bg-navy/40 p-4 backdrop-blur-sm sm:items-center" onClick={() => setRules(false)}>
              <div role="dialog" aria-modal="true" aria-labelledby="call-rules-title" className="w-full max-w-md rounded-[1.75rem] bg-white p-6 shadow-2xl sm:p-7" onClick={(e) => e.stopPropagation()}>
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-soft text-rose">
                  <VideoIcon className="h-6 w-6" />
                </span>
                <h2 id="call-rules-title" className="mt-4 font-display text-xl font-bold text-navy">
                  {t.rulesTitle}
                </h2>
                <ul className="mt-4 space-y-3">
                  {t.rulesItems.map((r) => (
                    <li key={r} className="flex gap-3 text-sm leading-relaxed text-navy/80">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white">
                        <CheckIcon className="h-3 w-3" strokeWidth={3} />
                      </span>
                      {r}
                    </li>
                  ))}
                </ul>
                <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button type="button" onClick={() => setRules(false)} className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold text-navy hover:border-rose/40">
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      start(async () => {
                        await acceptCallRulesAction();
                        setAccepted(true);
                        setRules(false);
                        call();
                      })
                    }
                    className="rounded-full bg-rose-btn px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-btn-hover"
                  >
                    {t.rulesAccept}
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
