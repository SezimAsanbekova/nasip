"use client";

import { useActionState, useState } from "react";
import { submitAppealAction, type AppealState } from "@/app/[lang]/cabinet/blocked/actions";
import { authButtonClass, authInputClass, FormAlert, Spinner } from "@/components/auth/form-kit";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

const MIN = 20;
const MAX = 1000;

export function AppealForm({ t }: { t: Dictionary["cabinet"]["blocked"] }) {
  const [state, action, pending] = useActionState<AppealState, FormData>(submitAppealAction, {});
  const [length, setLength] = useState(0);
  return (
    <form action={action} className="mt-4 space-y-3">
      <label htmlFor="appeal-text" className="sr-only">
        {t.appealTitle}
      </label>
      <textarea
        id="appeal-text"
        name="text"
        rows={5}
        required
        minLength={MIN}
        maxLength={MAX}
        placeholder={t.appealPlaceholder}
        onChange={(e) => setLength(e.target.value.trim().length)}
        className={`${authInputClass} resize-y leading-relaxed`}
      />
      <p className="text-right text-xs text-muted tabular-nums">
        {length < MIN ? t.appealMin.replace("{n}", String(MIN - length)) : `${length} / ${MAX}`}
      </p>
      {state.error ? <FormAlert id="appeal-error">{t.appealErrors[state.error]}</FormAlert> : null}
      <button type="submit" disabled={pending || length < MIN} className={authButtonClass}>
        {pending ? <Spinner /> : null}
        {t.appealSubmit}
      </button>
      <p className="text-center text-xs text-muted">{t.appealOnce}</p>
    </form>
  );
}
