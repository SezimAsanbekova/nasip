"use client";

import Link from "next/link";
import { useActionState } from "react";
import { CheckIcon } from "@/components/landing/icons";
import type { ResetError, ResetState } from "@/lib/auth/password-reset";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import { authButtonClass, authInputClass, codeInputClass, FieldLabel, fillText, FormAlert, FormNotice, PasswordInput, Spinner, useSecondsUntil } from "./form-kit";

type Texts = Dictionary["forgot"];
type Action = (prev: ResetState, formData: FormData) => Promise<ResetState>;

const initialState: ResetState = { step: "request" };
const ERROR_ID = "forgot-error";
const CODE_ERRORS: ResetError[] = ["code_format", "invalid_code"];

/** Восстановление пароля: телефон/e-mail → код + новый пароль → готово. */
export function ForgotForm({ action, t, lang, placeholder, passwordLabels }: { action: Action; t: Texts; lang: string; placeholder: string; passwordLabels: { show: string; hide: string } }) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const resendIn = useSecondsUntil(state.resendAt);
  const error = state.error ? (t.errors[state.error] ?? t.errors.invalid) : null;
  const alert = error ? <FormAlert id={ERROR_ID}>{error}</FormAlert> : null;

  if (state.step === "done") {
    return (
      <div key="done" className="text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
          <CheckIcon className="h-7 w-7" strokeWidth={2.4} />
        </span>
        <h1 className="mt-5 font-display text-3xl leading-tight font-bold text-navy">{t.doneTitle}</h1>
        <p className="mt-2 leading-relaxed text-muted">{t.doneText}</p>
        <Link href={`/${lang}/login`} className={`${authButtonClass} mt-7`}>
          {t.toLogin}
        </Link>
      </div>
    );
  }

  if (state.step === "code") {
    return (
      <div key="code">
        <h1 className="font-display text-3xl leading-tight font-bold text-navy">{t.codeTitle}</h1>
        <p className="mt-2 leading-relaxed text-muted">{fillText(t.sent, { login: state.login ?? "" })}</p>

        <form action={formAction} className="mt-7 space-y-5">
          <input type="hidden" name="intent" value="confirm" />
          <div>
            <FieldLabel htmlFor="reset-code">{t.code}</FieldLabel>
            <input
              id="reset-code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              autoFocus
              placeholder="••••••"
              aria-invalid={(state.error && CODE_ERRORS.includes(state.error)) || undefined}
              aria-describedby={error ? ERROR_ID : undefined}
              className={codeInputClass}
            />
          </div>
          <div>
            <FieldLabel htmlFor="reset-password">{t.password}</FieldLabel>
            <PasswordInput id="reset-password" name="password" autoComplete="new-password" minLength={8} labels={passwordLabels} invalid={state.error === "password"} />
            <p className="mt-1.5 text-xs text-muted">{t.passwordHint}</p>
          </div>
          <div>
            <FieldLabel htmlFor="reset-password2">{t.password2}</FieldLabel>
            <PasswordInput id="reset-password2" name="password2" autoComplete="new-password" minLength={8} labels={passwordLabels} invalid={state.error === "mismatch"} />
          </div>
          {alert}
          {state.notice === "resent" && !error ? <FormNotice>{t.resent}</FormNotice> : null}
          <button type="submit" disabled={pending} className={authButtonClass}>
            {pending ? <Spinner /> : null}
            {t.confirm}
          </button>
        </form>

        <div className="mt-5 flex flex-col items-center gap-3 text-sm font-semibold">
          <form action={formAction}>
            <input type="hidden" name="intent" value="resend" />
            <button type="submit" disabled={pending || resendIn > 0} className="text-rose transition-colors hover:text-rose-dark disabled:cursor-default disabled:text-muted">
              {resendIn > 0 ? fillText(t.resendIn, { seconds: resendIn }) : t.resend}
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
    <div key="request">
      <h1 className="font-display text-3xl leading-tight font-bold text-navy">{t.title}</h1>
      <p className="mt-2 leading-relaxed text-muted">{t.subtitle}</p>
      <form action={formAction} className="mt-7 space-y-5">
        <input type="hidden" name="intent" value="request" />
        <div>
          <FieldLabel htmlFor="reset-login">{t.login}</FieldLabel>
          <input
            id="reset-login"
            name="login"
            required
            autoFocus
            autoComplete="username"
            maxLength={255}
            defaultValue={state.login}
            placeholder={placeholder}
            aria-invalid={state.error === "login" || undefined}
            aria-describedby={error ? ERROR_ID : undefined}
            className={authInputClass}
          />
        </div>
        {alert}
        <button type="submit" disabled={pending} className={authButtonClass}>
          {pending ? <Spinner /> : null}
          {t.submit}
        </button>
      </form>
      <p className="mt-4 text-center text-xs text-muted">
        {t.staffNote}{" "}
        <Link href={`/${lang}/login/invite`} className="font-semibold text-rose hover:text-rose-dark">
          {t.staffLink}
        </Link>
      </p>
      <p className="mt-5 text-center text-sm">
        <Link href={`/${lang}/login`} className="font-semibold text-rose hover:text-rose-dark">
          ← {t.toLoginBack}
        </Link>
      </p>
    </div>
  );
}
