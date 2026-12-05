"use client";

import { useActionState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Notice } from "./ui";

/** Состояние любой формы админки: ключ ошибки/успеха переводится на клиенте из словаря. */
export type FormState = { ok?: boolean; error?: string; message?: string; data?: Record<string, string> };
export type FormAction = (prev: FormState, formData: FormData) => Promise<FormState>;

export function SubmitButton({ children, className, confirm }: { children: ReactNode; className: string; confirm?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={className}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {pending ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

/**
 * Форма с серверным действием и сообщением о результате.
 * messages — тексты по ключам error/message, которые возвращает действие.
 */
export function ActionForm({
  action,
  messages,
  children,
  className,
  resetOnSuccess = false,
}: {
  action: FormAction;
  messages: Record<string, string>;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className={className} key={resetOnSuccess && state.ok ? JSON.stringify(state) : undefined}>
      {state.error ? <Notice tone="error">{messages[state.error] ?? messages.invalid ?? state.error}</Notice> : null}
      {state.ok && state.message ? <Notice tone="success">{messages[state.message] ?? state.message}</Notice> : null}
      {children}
    </form>
  );
}
