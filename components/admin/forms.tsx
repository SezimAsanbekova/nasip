"use client";

import { useActionState, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Notice } from "./ui";

/** Состояние любой формы админки: ключ ошибки/успеха переводится на клиенте из словаря. */
export type FormState = { ok?: boolean; error?: string; message?: string; data?: Record<string, string> };
export type FormAction = (prev: FormState, formData: FormData) => Promise<FormState>;

/** Текст подтверждения «Вопрос? Пояснение» → заголовок и пояснение окна. */
function splitConfirm(text: string) {
  const i = text.indexOf("?");
  return i > 0 && i < text.length - 1 ? { title: text.slice(0, i + 1), text: text.slice(i + 1).trim() } : { title: text, text: undefined };
}

/** «Отмена» на языке страницы: кнопка общая для кабинета и админки, словаря здесь нет. */
const cancelLabel = () => (typeof document !== "undefined" && document.documentElement.lang === "ky" ? "Жокко чыгаруу" : "Отмена");

/**
 * Кнопка отправки формы. С confirm — сначала окно подтверждения в стиле сайта
 * (вместо системного confirm() браузера с «localhost сообщает»).
 */
export function SubmitButton({ children, className, confirm }: { children: ReactNode; className: string; confirm?: string }) {
  const { pending } = useFormStatus();
  const [asking, setAsking] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const question = confirm ? splitConfirm(confirm) : null;
  return (
    <>
      <button
        ref={ref}
        type="submit"
        disabled={pending}
        className={className}
        onClick={(e) => {
          if (!confirm) return;
          e.preventDefault();
          setAsking(true);
        }}
      >
        {pending ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden="true" /> : null}
        {children}
      </button>
      {asking && question ? (
        <ConfirmDialog
          title={question.title}
          text={question.text}
          confirmLabel={typeof children === "string" ? children : question.title.replace(/\?$/, "")}
          cancelLabel={cancelLabel()}
          danger
          icon={/удал|өчүр/i.test(confirm ?? "") ? "trash" : "alert"}
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            // Отправляем ту же форму этой же кнопкой (её name/value тоже уйдут)
            ref.current?.form?.requestSubmit(ref.current);
          }}
        />
      ) : null}
    </>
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
