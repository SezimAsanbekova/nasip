"use client";

import { useState, useTransition } from "react";
import { decideAction } from "@/app/[lang]/cabinet/guardian/actions";
import { Spinner } from "@/components/auth/form-kit";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

type Texts = { approve: string; decline: string; declineTitle: string; declineText: string };

export function WaliDecision({ requestId, t, cancel }: { requestId: string; t: Texts; cancel: string }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={pending} onClick={() => start(async () => void (await decideAction(requestId, true)))} className="flex items-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-emerald-500/25 hover:bg-emerald-600 disabled:opacity-60">
        {pending ? <Spinner /> : null}
        {t.approve}
      </button>
      <button type="button" disabled={pending} onClick={() => setConfirm(true)} className="rounded-full border border-line bg-white px-5 py-2.5 text-sm font-semibold text-navy hover:border-rose/40 hover:text-rose">
        {t.decline}
      </button>
      {confirm ? (
        <ConfirmDialog
          title={t.declineTitle}
          text={t.declineText}
          confirmLabel={t.decline}
          cancelLabel={cancel}
          danger
          icon="alert"
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            start(async () => void (await decideAction(requestId, false)));
          }}
        />
      ) : null}
    </div>
  );
}
