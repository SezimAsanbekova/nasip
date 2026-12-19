"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { topUpAction, type TopUpState } from "@/app/[lang]/cabinet/wallet/actions";
import { authButtonClass, authInputClass, FormAlert, Spinner } from "@/components/auth/form-kit";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

type Texts = Dictionary["wallet"];
const PRESETS = [200, 400, 1000, 2000];

/** Пополнение: готовые суммы или своя; дальше — страница оплаты провайдера. */
export function TopUpForm({ lang, min, max, t }: { lang: string; min: number; max: number; t: Texts }) {
  const [state, action, pending] = useActionState<TopUpState, FormData>(topUpAction.bind(null, lang), {});
  const [amount, setAmount] = useState(String(PRESETS[1]));
  const [custom, setCustom] = useState("");
  const error = state.error ? t.errors[state.error].replace("{min}", String(min)).replace("{max}", String(max)) : null;

  return (
    <form action={action} className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-navy">{t.amount}</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {PRESETS.map((p) => {
            const on = !custom && amount === String(p);
            return (
              <label key={p} className={`flex cursor-pointer items-center justify-center rounded-2xl border px-3 py-3 font-display text-lg font-bold transition-colors ${on ? "border-rose-btn bg-rose-btn text-white shadow-md shadow-rose/20" : "border-line bg-white text-navy hover:border-rose/40"}`}>
                <input
                  type="radio"
                  name="amount"
                  value={p}
                  checked={on}
                  onChange={() => {
                    setAmount(String(p));
                    setCustom("");
                  }}
                  className="sr-only"
                />
                {p.toLocaleString("ru-RU")}
              </label>
            );
          })}
        </div>
      </fieldset>
      <div>
        <label htmlFor="top-up-custom" className="mb-2 block text-sm font-semibold text-navy">
          {t.custom}
        </label>
        <input id="top-up-custom" name="custom" inputMode="numeric" pattern="[0-9 ]*" value={custom} onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, "").slice(0, 6))} placeholder={String(min)} className={authInputClass} />
        <p className="mt-1.5 text-xs text-muted">{t.minNote.replace("{min}", String(min)).replace("{max}", max.toLocaleString("ru-RU"))}</p>
      </div>
      {error ? <FormAlert id="top-up-error">{error}</FormAlert> : null}
      <button type="submit" disabled={pending} className={authButtonClass}>
        {pending ? <Spinner /> : null}
        {t.pay}
      </button>
      <p className="text-center text-xs text-muted">
        {t.offerNote.split("{link}")[0]}
        <Link href={`/${lang}/offer`} target="_blank" className="font-semibold text-rose underline underline-offset-2 hover:text-rose-dark">
          {t.offerLink}
        </Link>
        {t.offerNote.split("{link}")[1]}
      </p>
    </form>
  );
}
