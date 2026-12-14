"use client";

import { useActionState, type ReactNode } from "react";
import { ArrowRightIcon, LockIcon } from "@/components/landing/icons";
import { authButtonClass as buttonClass, authInputClass as inputClass, codeInputClass, fillText as format, FormAlert, FormNotice, PasswordInput, Spinner, useSecondsUntil } from "./form-kit";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import type { LoginState } from "@/lib/auth/staff-login";

type Texts = Dictionary["admin"]["login"];

type LoginAction = (prev: LoginState, formData: FormData) => Promise<LoginState>;
/** email — вход в админку; login — общий вход (телефон или e-mail) */
type IdentifierMode = "email" | "login";

const initialState: LoginState = { step: "credentials" };

/** Форма входа: пароль (→ код из Telegram для админки). Общая для админки и общего входа сайта. */
export function LoginForm({
  action,
  t,
  identifier = "email",
  passwordExtra,
  top,
}: {
  action: LoginAction;
  t: Texts;
  identifier?: IdentifierMode;
  /** Ссылка рядом с полем пароля (например, «Забыли пароль?») */
  passwordExtra?: ReactNode;
  /** Под заголовком, перед формой: вход через Google */
  top?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const resendIn = useSecondsUntil(state.resendAt);

  const error = state.error ? format(t.errors[state.error], state.errorParams) : null;
  const errorId = "admin-login-error";

  const alert = error ? <FormAlert id={errorId}>{error}</FormAlert> : null;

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
              className={codeInputClass}
            />
          </div>

          {alert}
          {state.notice === "resent" && !error ? (
            <FormNotice>{t.resent}</FormNotice>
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
      {top}

      <form action={formAction} className={`${top ? "mt-6" : "mt-7"} space-y-5`} autoComplete="off" data-form-type="other">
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
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <label htmlFor="admin-password" className="text-sm font-semibold text-navy">
              {t.password}
            </label>
            {passwordExtra}
          </div>
          <PasswordInput
            id="admin-password"
            name="password"
            autoComplete="off"
            labels={{ show: t.showPassword, hide: t.hidePassword }}
            invalid={state.error === "invalid_credentials"}
            describedBy={error ? errorId : undefined}
            data-lpignore="true"
            data-form-type="other"
          />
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
