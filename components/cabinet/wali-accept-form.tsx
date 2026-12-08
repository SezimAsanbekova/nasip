"use client";

import { useActionState } from "react";
import type { AcceptState } from "@/app/[lang]/wali/[token]/actions";
import { authButtonClass, authInputClass, FieldLabel, FormAlert, Spinner } from "@/components/auth/form-kit";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

type Texts = Dictionary["wali"]["accept"];

/** Принять приглашение вали: гость пишет только имя (оно уже вписано); вошедший — одна кнопка. */
export function WaliAcceptForm({ action, name, askName, submitLabel, t }: { action: (prev: AcceptState, fd: FormData) => Promise<AcceptState>; name: string; askName: boolean; submitLabel: string; t: Texts }) {
  const [state, formAction, pending] = useActionState(action, {});
  const error = state.error ? (state.error === "name" ? t.errors.name : state.error === "expired" ? t.expired : state.error === "userAccount" ? t.userAccount : t.errors.invalid) : null;
  return (
    <form action={formAction} className="mt-6 space-y-4">
      {askName ? (
        <div>
          <FieldLabel htmlFor="wali-name" extra={t.nameHint}>{t.name}</FieldLabel>
          <input id="wali-name" name="name" required minLength={2} maxLength={100} autoComplete="name" defaultValue={name} className={authInputClass} />
        </div>
      ) : null}
      {error ? <FormAlert id="wali-accept-error">{error}</FormAlert> : null}
      <button type="submit" disabled={pending} className={authButtonClass}>
        {pending ? <Spinner /> : null}
        {submitLabel}
      </button>
      <p className="text-center text-xs leading-relaxed text-muted">{t.deviceNote}</p>
    </form>
  );
}
