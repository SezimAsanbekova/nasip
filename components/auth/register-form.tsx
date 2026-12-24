"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { ArrowRightIcon } from "@/components/landing/icons";
import { choose } from "@/components/landing/palette-choice";
import { Select } from "@/components/ui/select";
import type { RegisterError, RegisterState } from "@/lib/auth/registration";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import { authButtonClass, authInputClass, codeInputClass, FieldLabel, fillText, FormAlert, FormNotice, PasswordInput, Spinner, useSecondsUntil } from "./form-kit";

type Texts = Dictionary["register"];
type Action = (prev: RegisterState, formData: FormData) => Promise<RegisterState>;

const ERROR_ID = "register-error";

/** Какое поле подсветить для ошибки. */
const ERROR_FIELD: Partial<Record<RegisterError, string>> = {
  first_name: "firstName",
  birth_date: "dateOfBirth",
  too_young: "dateOfBirth",
  email: "email",
  email_taken: "email",
  password: "password",
  mismatch: "password2",
};

const choiceClass =
  "flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-line bg-white px-4 py-3 text-sm font-semibold text-navy transition-colors hover:border-rose/40 has-checked:border-rose has-checked:bg-rose-soft has-checked:text-rose-dark has-disabled:cursor-not-allowed has-disabled:opacity-50";

export function RegisterForm({
  action,
  t,
  lang,
  languages,
  passwordLabels,
  links,
  googleButton,
  google,
  initialValues,
}: {
  action: Action;
  t: Texts;
  lang: Locale;
  languages: { code: Locale; label: string }[];
  passwordLabels: { show: string; hide: string };
  links: { rules: string; privacy: string };
  /** «Продолжить с Google» — под заголовком формы */
  googleButton?: ReactNode;
  /** Регистрация через Google: почта уже подтверждена, полей e-mail и пароля нет */
  google?: { title: string; subtitle: string; note: string; submit: string };
  /** Начальные значения полей (имя из Google) */
  initialValues?: RegisterState["values"];
}) {
  const [state, formAction, pending] = useActionState(action, { step: "form", values: initialValues });
  const resendIn = useSecondsUntil(state.resendAt);
  const v = state.values ?? {};

  const error = state.error ? fillText(t.errors[state.error] ?? t.errors.invalid, state.errorParams) : null;
  const alert = error ? <FormAlert id={ERROR_ID}>{error}</FormAlert> : null;
  const invalid = (field: string) => (state.error && ERROR_FIELD[state.error] === field ? true : undefined);
  const describe = (field: string) => (invalid(field) ? ERROR_ID : undefined);

  if (state.step === "code") {
    return (
      <div key="code">
        <h1 className="mt-5 font-display text-3xl leading-tight font-bold text-navy">{t.codeTitle}</h1>
        <p className="mt-2 leading-relaxed text-muted">{fillText(t.codeSubtitle, { destination: state.destination ?? "" })}</p>

        <form action={formAction} className="mt-7 space-y-5">
          <input type="hidden" name="intent" value="code" />
          <div>
            <FieldLabel htmlFor="reg-code">{t.code}</FieldLabel>
            <input
              id="reg-code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              autoFocus
              placeholder="••••••"
              aria-invalid={state.error === "invalid_code" || state.error === "code_format" || undefined}
              aria-describedby={error ? ERROR_ID : undefined}
              className={codeInputClass}
            />
          </div>
          {alert}
          {state.notice === "resent" && !error ? <FormNotice>{t.resent}</FormNotice> : null}
          <button type="submit" disabled={pending} className={authButtonClass}>
            {pending ? <Spinner /> : null}
            {t.verify}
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
    <div key="form">
      <h1 className="mt-5 font-display text-3xl leading-tight font-bold text-navy">{google?.title ?? t.title}</h1>
      <p className="mt-2 leading-relaxed text-muted">{google?.subtitle ?? t.subtitle}</p>
      {googleButton}

      {/* key: после ответа сервера форма пересоздаётся с введёнными значениями */}
      <form action={formAction} className={`${googleButton ? "mt-6" : "mt-7"} space-y-5`} key={JSON.stringify(v)} autoComplete="off" data-form-type="other">
        <input type="hidden" name="intent" value={google ? "google" : "register"} />

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="reg-name" extra={t.firstNameHint}>{t.firstName}</FieldLabel>
            <input
              id="reg-name"
              name="firstName"
              required
              minLength={2}
              maxLength={50}
              autoComplete="given-name"
              defaultValue={v.firstName}
              aria-invalid={invalid("firstName")}
              aria-describedby={describe("firstName")}
              className={authInputClass}
            />
          </div>
          <div>
            <FieldLabel htmlFor="reg-dob">{t.dateOfBirth}</FieldLabel>
            <input
              id="reg-dob"
              name="dateOfBirth"
              type="date"
              required
              min="1920-01-01"
              autoComplete="bday"
              defaultValue={v.dateOfBirth}
              aria-invalid={invalid("dateOfBirth")}
              aria-describedby={describe("dateOfBirth")}
              className={authInputClass}
            />
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-navy">{t.gender}</legend>
            <div className="grid grid-cols-2 gap-2">
              {([1, 2] as const).map((g) => (
                <label key={g} className={choiceClass}>
                  <input type="radio" name="genderId" value={g} required defaultChecked={v.genderId === String(g)} onChange={() => choose(g === 1 ? "male" : "female")} className="accent-rose" />
                  {g === 1 ? t.male : t.female}
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-muted">{t.genderHint}</p>
          </fieldset>
          <div>
            <FieldLabel htmlFor="reg-lang">{t.language}</FieldLabel>
            <Select id="reg-lang" name="language" defaultValue={v.language || lang} className={`${authInputClass} py-3`} options={languages.map((l) => ({ value: l.code, label: l.label }))} />
          </div>
        </div>

        {google ? (
          <FormNotice>{google.note}</FormNotice>
        ) : (
          <>
            <div>
              <FieldLabel htmlFor="reg-email" extra={t.emailHint}>{t.email}</FieldLabel>
              <input
                id="reg-email"
                name="email"
                type="email"
                required
                inputMode="email"
                autoComplete="email"
                maxLength={255}
                placeholder="name@mail.com"
                defaultValue={v.email}
                aria-invalid={invalid("email")}
                aria-describedby={describe("email")}
                className={authInputClass}
              />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="reg-password">{t.password}</FieldLabel>
                <PasswordInput id="reg-password" name="password" autoComplete="off" labels={passwordLabels} invalid={invalid("password")} describedBy={describe("password")} data-lpignore="true" data-form-type="other" />
                {invalid("password") ? null : <p className="mt-1.5 text-xs text-muted">{t.passwordHint}</p>}
              </div>
              <div>
                <FieldLabel htmlFor="reg-password2">{t.password2}</FieldLabel>
                <PasswordInput id="reg-password2" name="password2" autoComplete="off" labels={passwordLabels} invalid={invalid("password2")} describedBy={describe("password2")} data-lpignore="true" data-form-type="other" />
              </div>
            </div>
          </>
        )}

        <div className={`space-y-3 rounded-2xl p-4 ring-1 ${state.error === "checkboxes" ? "bg-rose-soft/60 ring-rose/30" : "bg-blush/60 ring-line"}`}>
          {(["adult", "muslim"] as const).map((name) => (
            <label key={name} className="flex cursor-pointer items-start gap-3 text-sm text-navy">
              <input type="checkbox" name={name} required defaultChecked={v[name] === "on"} className="mt-0.5 h-4 w-4 shrink-0 accent-rose" />
              <span>{t[name]}</span>
            </label>
          ))}
          <label className="flex cursor-pointer items-start gap-3 text-sm text-navy">
            <input type="checkbox" name="consent" required defaultChecked={v.consent === "on"} className="mt-0.5 h-4 w-4 shrink-0 accent-rose" />
            <span>
              {t.consentStart}{" "}
              <Link href={links.rules} target="_blank" className="font-semibold text-rose underline-offset-2 hover:underline">
                {t.consentRules}
              </Link>{" "}
              {t.consentAnd}{" "}
              <Link href={links.privacy} target="_blank" className="font-semibold text-rose underline-offset-2 hover:underline">
                {t.consentData}
              </Link>
            </span>
          </label>
        </div>

        {alert}

        <button type="submit" disabled={pending} className={authButtonClass}>
          {pending ? <Spinner /> : null}
          {google?.submit ?? t.submit}
          {pending ? null : <ArrowRightIcon className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1" strokeWidth={2.2} />}
        </button>
      </form>
    </div>
  );
}
