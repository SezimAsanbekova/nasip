"use client";

import { useActionState, useEffect, useState } from "react";
import { AlertIcon, ArrowRightIcon, CheckIcon, EyeIcon, EyeOffIcon, LockIcon } from "@/components/landing/icons";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import type { LoginState } from "@/lib/auth/staff-login";

type Texts = Dictionary["admin"]["login"];

const inputClass =
  "w-full rounded-2xl border border-line bg-white px-4 py-3.5 text-navy outline-none transition placeholder:text-muted/50 focus:border-rose focus:ring-4 focus:ring-rose/15 aria-invalid:border-rose-dark";

const buttonClass =
  "group inline-flex w-full items-center justify-center gap-2 rounded-full bg-rose-btn px-6 py-3.5 font-bold text-white shadow-lg shadow-rose-btn/25 transition-[background-color,box-shadow,translate] duration-300 hover:-translate-y-0.5 hover:bg-rose-btn-hover hover:shadow-xl hover:shadow-rose-btn/35 disabled:pointer-events-none disabled:opacity-60";

const format = (text: string, params?: Record<string, number>) =>
  params ? text.replace(/\{(\w+)\}/g, (_, key: string) => String(params[key] ?? "")) : text;

function useSecondsUntil(timestamp?: number) {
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

function Spinner() {
  return <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />;
}

type LoginAction = (prev: LoginState, formData: FormData) => Promise<LoginState>;
/** email — вход в админку; login — общий вход (телефон или e-mail) */
type IdentifierMode = "email" | "login";

const initialState: LoginState = { step: "credentials" };

/** Форма входа сотрудника: пароль → код из Telegram. Общая для админки и общего входа сайта. */
export function LoginForm({ action, t, identifier = "email" }: { action: LoginAction; t: Texts; identifier?: IdentifierMode }) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const [showPassword, setShowPassword] = useState(false);
  const resendIn = useSecondsUntil(state.resendAt);

  const error = state.error ? format(t.errors[state.error], state.errorParams) : null;
  const errorId = "admin-login-error";

  const alert = error ? (
    <p id={errorId} role="alert" className="flex items-start gap-2.5 rounded-2xl bg-rose-soft px-4 py-3 text-sm font-medium text-rose-dark">
      <AlertIcon className="mt-px h-5 w-5 shrink-0" strokeWidth={2} />
      {error}
    </p>
  ) : null;

  if (state.step === "code") {
    return (
      <div key="code">
        <h1 className="mt-5 font-display text-3xl leading-tight font-bold text-navy">{t.codeTitle}</h1>
        <p className="mt-2 leading-relaxed text-muted">{t.codeSubtitle}</p>

        <form action={formAction} className="mt-7 space-y-5">
          <input type="hidden" name="intent" value="code" />
          <div>
            <label htmlFor="admin-code" className="mb-2 block text-sm font-semibold text-navy">
              {t.code}
            </label>
            <input
              id="admin-code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              autoFocus
              placeholder="••••••"
              aria-invalid={state.error === "invalid_code" || state.error === "code_format" || undefined}
              aria-describedby={error ? errorId : undefined}
              className={`${inputClass} text-center font-display text-2xl font-bold tracking-[0.6em] placeholder:tracking-[0.6em]`}
            />
          </div>

          {alert}
          {state.notice === "resent" && !error ? (
            <p role="status" className="flex items-center gap-2.5 rounded-2xl bg-blush px-4 py-3 text-sm font-medium text-navy">
              <CheckIcon className="h-5 w-5 shrink-0 text-rose" strokeWidth={2.4} />
              {t.resent}
            </p>
          ) : null}

          <button type="submit" disabled={pending} className={buttonClass}>
            {pending ? <Spinner /> : null}
            {t.verify}
          </button>
        </form>

        <div className="mt-5 flex flex-col items-center gap-3 text-sm font-semibold">
          <form action={formAction}>
            <input type="hidden" name="intent" value="resend" />
            <button
              type="submit"
              disabled={pending || resendIn > 0}
              className="text-rose transition-colors hover:text-rose-dark disabled:cursor-default disabled:text-muted"
            >
              {resendIn > 0 ? format(t.resendIn, { seconds: resendIn }) : t.resend}
            </button>
          </form>
          <form action={formAction}>
            <input type="hidden" name="intent" value="back" />
            <button type="submit" disabled={pending} className="text-muted transition-colors hover:text-navy">
              {t.back}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div key="credentials">
      <h1 className="mt-5 font-display text-3xl leading-tight font-bold text-navy">{t.title}</h1>
      <p className="mt-2 leading-relaxed text-muted">{t.subtitle}</p>

      <form action={formAction} className="mt-7 space-y-5">
        <input type="hidden" name="intent" value="credentials" />
        <div>
          <label htmlFor="admin-email" className="mb-2 block text-sm font-semibold text-navy">
            {t.email}
          </label>
          <input
            id="admin-email"
            name={identifier}
            type={identifier === "email" ? "email" : "text"}
            inputMode={identifier === "email" ? "email" : "text"}
            autoComplete="username"
            required
            maxLength={255}
            defaultValue={state.email}
            placeholder={t.emailPlaceholder}
            aria-invalid={state.error === "invalid_credentials" || undefined}
            aria-describedby={error ? errorId : undefined}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="admin-password" className="mb-2 block text-sm font-semibold text-navy">
            {t.password}
          </label>
          <div className="relative">
            <input
              id="admin-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              maxLength={256}
              aria-invalid={state.error === "invalid_credentials" || undefined}
              aria-describedby={error ? errorId : undefined}
              className={`${inputClass} pr-12`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? t.hidePassword : t.showPassword}
              aria-pressed={showPassword}
              className="absolute inset-y-0 right-1.5 my-auto flex h-10 w-10 items-center justify-center rounded-full text-muted transition-colors hover:bg-blush hover:text-rose"
            >
              {showPassword ? <EyeOffIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {alert}

        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? <Spinner /> : null}
          {t.submit}
          {pending ? null : <ArrowRightIcon className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1" strokeWidth={2.2} />}
        </button>
      </form>

      <p className="mt-6 flex items-center justify-center gap-2 text-xs font-medium text-muted">
        <LockIcon className="h-4 w-4" strokeWidth={2} />
        {t.secureNote}
      </p>
    </div>
  );
}
