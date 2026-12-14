"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AlertIcon, CheckIcon, EyeIcon, EyeOffIcon } from "@/components/landing/icons";

/** Общие элементы форм входа, регистрации и восстановления пароля. */

export const authInputClass =
  "w-full rounded-2xl border border-line bg-white px-4 py-3.5 text-navy outline-none transition placeholder:text-muted/50 focus:border-rose focus:ring-4 focus:ring-rose/15 aria-invalid:border-rose-dark";

export const authButtonClass =
  "group inline-flex w-full items-center justify-center gap-2 rounded-full bg-rose-btn px-6 py-3.5 font-bold text-white shadow-lg shadow-rose-btn/25 transition-[background-color,box-shadow,translate] duration-300 hover:-translate-y-0.5 hover:bg-rose-btn-hover hover:shadow-xl hover:shadow-rose-btn/35 disabled:pointer-events-none disabled:opacity-60";

export const codeInputClass = `${authInputClass} text-center font-display text-2xl font-bold tracking-[0.6em] placeholder:tracking-[0.6em]`;

export const fillText = (text: string, params?: Record<string, string | number>) =>
  params ? text.replace(/\{(\w+)\}/g, (_, key: string) => String(params[key] ?? "")) : text;

/** Секунд до момента timestamp (обратный отсчёт повторной отправки кода). */
export function useSecondsUntil(timestamp?: number) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!timestamp) return;
    const tick = () => setSeconds(Math.max(0, Math.ceil((timestamp - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [timestamp]);
  return timestamp ? seconds : 0;
}

export function Spinner() {
  return <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />;
}

export function FormAlert({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-2.5 rounded-2xl bg-rose-soft px-4 py-3 text-sm font-medium text-rose-dark">
      <AlertIcon className="mt-px h-5 w-5 shrink-0" strokeWidth={2} />
      {children}
    </p>
  );
}

export function FormNotice({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-2.5 rounded-2xl bg-blush px-4 py-3 text-sm font-medium text-navy">
      <CheckIcon className="h-5 w-5 shrink-0 text-rose" strokeWidth={2.4} />
      {children}
    </p>
  );
}

/** Поле пароля с кнопкой «показать». */
export function PasswordInput({
  id,
  name,
  autoComplete,
  labels,
  invalid,
  describedBy,
  minLength,
  ...rest
}: {
  id: string;
  name: string;
  autoComplete: "current-password" | "new-password" | "off";
  labels: { show: string; hide: string };
  invalid?: boolean;
  describedBy?: string;
  minLength?: number;
  [key: string]: any;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        name={name}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        required
        minLength={minLength}
        maxLength={256}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={`${authInputClass} pr-12`}
        {...rest}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? labels.hide : labels.show}
        aria-pressed={visible}
        className="absolute inset-y-0 right-1.5 my-auto flex h-10 w-10 items-center justify-center rounded-full text-muted transition-colors hover:bg-blush hover:text-rose"
      >
        {visible ? <EyeOffIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
      </button>
    </div>
  );
}

export function FieldLabel({ htmlFor, children, extra }: { htmlFor?: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-2 flex items-baseline justify-between gap-2 text-sm font-semibold text-navy">
      <span>{children}</span>
      {extra ? <span className="text-xs font-medium text-muted">{extra}</span> : null}
    </label>
  );
}
