"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import type { FormAction, FormState } from "./forms";
import { Notice } from "./ui";

type Texts = {
  codeTitle: string;
  codeHint: string;
  expires: string;
  copy: string;
  copied: string;
  openCard?: string;
  loginUrl: string;
};

/**
 * Форма, результат которой — код приглашения сотрудника. Код показывается
 * один раз: в базе хранится только его хеш.
 */
export function InviteForm({
  action,
  messages,
  t,
  lang,
  children,
  className,
  hideFormOnSuccess = false,
}: {
  action: FormAction;
  messages: Record<string, string>;
  t: Texts;
  lang: string;
  children: ReactNode;
  className?: string;
  hideFormOnSuccess?: boolean;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, {});
  const [copied, setCopied] = useState(false);
  const code = state.ok ? state.data?.code : undefined;

  return (
    <div className="space-y-4">
      {state.error ? <Notice tone="error">{messages[state.error] ?? messages.invalid ?? state.error}</Notice> : null}
      {code ? (
        <div role="status" className="rounded-2xl bg-emerald-50 p-5 ring-1 ring-emerald-200">
          <p className="text-sm font-semibold text-emerald-900">{t.codeTitle}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <code className="rounded-xl bg-white px-4 py-2 font-display text-3xl font-bold tracking-[0.15em] text-navy tabular-nums">{code}</code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(code).then(() => setCopied(true));
              }}
              className="rounded-full border border-emerald-300 bg-white px-3.5 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              {copied ? t.copied : t.copy}
            </button>
          </div>
          <p className="mt-2 text-xs text-emerald-900/80">{t.expires.replace("{date}", state.data?.expires ?? "")}</p>
          <p className="mt-3 text-sm text-emerald-950">
            {t.codeHint} <span className="font-mono font-semibold">{t.loginUrl}</span>
          </p>
          {t.openCard && state.data?.userId ? (
            <Link href={`/${lang}/admin/users/${state.data.userId}`} className="mt-3 inline-flex text-sm font-semibold text-rose hover:text-rose-dark">
              {t.openCard} →
            </Link>
          ) : null}
        </div>
      ) : null}
      {code && hideFormOnSuccess ? null : (
        <form action={formAction} className={className}>
          {children}
        </form>
      )}
    </div>
  );
}
