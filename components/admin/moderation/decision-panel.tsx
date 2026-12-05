"use client";

import { useActionState, useState } from "react";
import type { DecisionState } from "@/app/[lang]/admin/(panel)/moderation/actions";
import { AlertIcon, BanIcon, CheckIcon } from "@/components/landing/icons";

type Reason = { id: string; name: string };
type Texts = {
  approve: string;
  reject: string;
  requestChanges: string;
  rejectTitle: string;
  changesTitle: string;
  reason: string;
  reasonPlaceholder: string;
  comment: string;
  commentHint: string;
  submit: string;
  cancel: string;
  errors: Record<NonNullable<DecisionState["error"]>, string>;
};

type DecideAction = (prev: DecisionState, formData: FormData) => Promise<DecisionState>;
const initial: DecisionState = {};

/**
 * Решение модератора. Одобрение — одной кнопкой; отказ и запрос исправлений —
 * только с причиной из справочника и комментарием (ТЗ 3.15).
 */
export function DecisionPanel({
  action,
  reasons,
  allowChanges,
  disabled,
  t,
  labels,
  banAuthorLabel,
}: {
  action: DecideAction;
  /** Пустой список — причина не нужна (только комментарий) */
  reasons: Reason[];
  allowChanges: boolean;
  disabled: boolean;
  t: Texts;
  /** Свои подписи кнопок (для сообщений и апелляций) */
  labels?: { approve?: string; reject?: string; rejectTitle?: string; commentHint?: string };
  /** Показать флажок «заблокировать автора» */
  banAuthorLabel?: string;
}) {
  const [state, formAction, pending] = useActionState(action, initial);
  const [mode, setMode] = useState<"rejected" | "changes_requested" | null>(null);
  const error = state.error ? t.errors[state.error] : null;

  return (
    <div className="space-y-3">
      {error ? (
        <p role="alert" className="flex items-start gap-2 rounded-2xl bg-rose-soft px-4 py-3 text-sm font-medium text-rose-dark">
          <AlertIcon className="mt-px h-5 w-5 shrink-0" strokeWidth={2} />
          {error}
        </p>
      ) : null}

      {mode === null ? (
        <div className="grid gap-2">
          <form action={formAction}>
            <input type="hidden" name="result" value="approved" />
            <button
              type="submit"
              disabled={disabled || pending}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-emerald-600 px-5 py-3 font-bold text-white shadow-lg shadow-emerald-600/20 transition-colors hover:bg-emerald-700 disabled:pointer-events-none disabled:opacity-50"
            >
              <CheckIcon className="h-5 w-5" strokeWidth={2.4} />
              {labels?.approve ?? t.approve}
            </button>
          </form>
          {allowChanges ? (
            <button
              type="button"
              disabled={disabled || pending}
              onClick={() => setMode("changes_requested")}
              className="w-full rounded-full border border-amber-300 bg-amber-50 px-5 py-3 font-bold text-amber-900 transition-colors hover:bg-amber-100 disabled:pointer-events-none disabled:opacity-50"
            >
              {t.requestChanges}
            </button>
          ) : null}
          <button
            type="button"
            disabled={disabled || pending}
            onClick={() => setMode("rejected")}
            className="flex w-full items-center justify-center gap-2 rounded-full border border-red-200 bg-white px-5 py-3 font-bold text-red-700 transition-colors hover:bg-red-50 disabled:pointer-events-none disabled:opacity-50"
          >
            <BanIcon className="h-5 w-5" strokeWidth={2} />
            {labels?.reject ?? t.reject}
          </button>
        </div>
      ) : (
        <form action={formAction} className="space-y-4 rounded-2xl border border-line bg-white p-4">
          <input type="hidden" name="result" value={mode} />
          <p className="font-display text-lg font-semibold text-navy">{mode === "rejected" ? (labels?.rejectTitle ?? t.rejectTitle) : t.changesTitle}</p>

          {reasons.length > 0 ? (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-navy">{t.reason}</legend>
            <div className="space-y-1.5">
              {reasons.map((r) => (
                <label key={r.id} className="flex cursor-pointer items-start gap-2.5 rounded-xl px-3 py-2 text-sm text-navy transition-colors hover:bg-blush has-checked:bg-blush has-checked:font-semibold">
                  <input type="radio" name="reasonId" value={r.id} required className="mt-0.5 accent-rose" />
                  {r.name}
                </label>
              ))}
            </div>
          </fieldset>
          ) : null}

          <div>
            <label htmlFor="decision-comment" className="mb-1.5 block text-sm font-semibold text-navy">
              {t.comment}
            </label>
            <textarea
              id="decision-comment"
              name="comment"
              required
              minLength={5}
              maxLength={1000}
              rows={4}
              aria-describedby="decision-comment-hint"
              className="w-full rounded-2xl border border-line px-4 py-3 text-sm text-navy outline-none transition focus:border-rose focus:ring-4 focus:ring-rose/15"
            />
            <p id="decision-comment-hint" className="mt-1 text-xs text-muted">{labels?.commentHint ?? t.commentHint}</p>
          </div>

          {banAuthorLabel && mode === "rejected" ? (
            <label className="flex items-center gap-2 text-sm font-semibold text-navy">
              <input type="checkbox" name="banAuthor" value="1" className="accent-rose" />
              {banAuthorLabel}
            </label>
          ) : null}

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={pending}
              className={`flex-1 rounded-full px-5 py-3 font-bold text-white transition-colors disabled:opacity-60 ${mode === "rejected" ? "bg-red-600 hover:bg-red-700" : "bg-amber-600 hover:bg-amber-700"}`}
            >
              {t.submit}
            </button>
            <button type="button" onClick={() => setMode(null)} className="rounded-full border border-line px-5 py-3 font-semibold text-navy hover:bg-blush">
              {t.cancel}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
