"use client";

import { useActionState, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { cancelDeletionAction, requestDeletionAction, type DeletionState } from "@/app/[lang]/cabinet/account/actions";
import { authInputClass, FormAlert, Spinner } from "@/components/auth/form-kit";
import { AlertIcon } from "@/components/landing/icons";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

type Texts = Dictionary["deletion"];

/** Карточка «Удаление аккаунта» в настройках: кнопка → окно с причиной и словом-подтверждением. */
export function DeleteAccount({ lang, t }: { lang: string; t: Texts }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<DeletionState, FormData>(requestDeletionAction.bind(null, lang), {});
  return (
    <>
      <p className="text-sm leading-relaxed text-navy/80">{t.text}</p>
      <p className="mt-2 text-xs leading-relaxed text-muted">{t.note}</p>
      <button type="button" onClick={() => setOpen(true)} className="mt-4 rounded-full border border-red-200 bg-white px-5 py-2.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50">
        {t.button}
      </button>
      {open
        ? createPortal(
            <div className="fixed inset-0 z-[70] flex items-end justify-center bg-navy/40 p-4 backdrop-blur-sm sm:items-center" onClick={() => setOpen(false)}>
              <form action={action} role="dialog" aria-modal="true" aria-labelledby="delete-title" className="w-full max-w-md rounded-[1.75rem] bg-white p-6 shadow-2xl sm:p-7" onClick={(e) => e.stopPropagation()}>
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
                  <AlertIcon className="h-6 w-6" strokeWidth={2} />
                </span>
                <h2 id="delete-title" className="mt-4 font-display text-xl font-bold text-navy">
                  {t.dialogTitle}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-navy/75">{t.text}</p>
                <fieldset className="mt-4">
                  <legend className="mb-2 text-sm font-semibold text-navy">{t.reason}</legend>
                  <div className="space-y-1.5">
                    {(Object.keys(t.reasons) as (keyof Texts["reasons"])[]).map((k) => (
                      <label key={k} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 text-sm text-navy hover:bg-blush">
                        <input type="radio" name="reason" value={k} className="h-4 w-4 accent-[var(--color-rose)]" />
                        {t.reasons[k]}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label htmlFor="delete-word" className="mt-4 mb-2 block text-sm font-semibold text-navy">
                  {t.confirmLabel.replace("{word}", t.word)}
                </label>
                <input id="delete-word" name="word" autoComplete="off" autoCapitalize="characters" placeholder={t.word} className={authInputClass} />
                {state.error ? <div className="mt-3"><FormAlert id="delete-error">{state.error === "word" ? t.wrongWord.replace("{word}", t.word) : t.note}</FormAlert></div> : null}
                <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button type="button" onClick={() => setOpen(false)} className="rounded-full border border-line px-5 py-2.5 text-sm font-semibold text-navy hover:border-rose/40">
                    {t.cancel}
                  </button>
                  <button type="submit" disabled={pending} className="inline-flex items-center justify-center gap-2 rounded-full bg-red-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-60">
                    {pending ? <Spinner /> : null}
                    {t.confirm}
                  </button>
                </div>
              </form>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/** Экран вместо кабинета, пока идут 30 дней до удаления. */
export function DeletionPending({ requested, date, t }: { requested: string; date: string; t: Texts }) {
  const [pending, start] = useTransition();
  return (
    <div className="mx-auto max-w-lg rounded-[2rem] bg-white p-7 text-center shadow-[0_24px_60px_-30px_rgb(var(--shadow-tint)/0.55)] ring-1 ring-line sm:p-9">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
        <AlertIcon className="h-7 w-7" strokeWidth={2} />
      </span>
      <h1 className="mt-5 font-display text-2xl font-bold text-navy">{t.pendingTitle}</h1>
      <p className="mt-3 text-sm leading-relaxed text-navy/75">{t.pendingText.replace("{requested}", requested).replace("{date}", date)}</p>
      <button type="button" disabled={pending} onClick={() => start(async () => await cancelDeletionAction())} className="mt-6 inline-flex items-center gap-2 rounded-full bg-rose-btn px-6 py-3 text-sm font-bold text-white shadow-md shadow-rose/20 hover:bg-rose-btn-hover disabled:opacity-60">
        {pending ? <Spinner /> : null}
        {t.restore}
      </button>
    </div>
  );
}
