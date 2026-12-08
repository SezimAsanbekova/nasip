"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { acceptAction, declineAction, withdrawAction } from "@/app/[lang]/cabinet/likes/actions";
import { Spinner } from "@/components/auth/form-kit";
import { HeartIcon } from "@/components/landing/icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

type Texts = Dictionary["likes"];

/** Кнопки на карточке симпатии: ответить / не сейчас (входящие) или отозвать (мои). */
export function LikeActions({ profileId, kind, t, mutualHref }: { profileId: string; kind: "incoming" | "sent"; t: Texts; mutualHref?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState<"decline" | "withdraw" | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const run = (fn: () => Promise<{ ok: boolean }>, okText?: string) =>
    start(async () => {
      const r = await fn();
      setMessage(r.ok ? (okText ? { ok: true, text: okText } : null) : { ok: false, text: t.error });
    });

  if (message?.ok) return <p className="rounded-2xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">{message.text}</p>;

  return (
    <div className="space-y-2">
      {kind === "incoming" ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={pending} onClick={() =>
              start(async () => {
                const r = await acceptAction(profileId);
                // Взаимная симпатия — сразу показываем её во вкладке «Взаимные»
                if (r.ok && mutualHref) router.push(mutualHref);
                else setMessage(r.ok ? { ok: true, text: t.matched } : { ok: false, text: t.error });
              })
            } className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-rose-btn px-4 py-2.5 text-sm font-bold whitespace-nowrap text-white shadow-md shadow-rose-btn/25 transition-colors hover:bg-rose-btn-hover disabled:opacity-60">
            {pending ? <Spinner /> : <HeartIcon className="h-4 w-4" strokeWidth={2.4} />}
            {t.accept}
          </button>
          <button type="button" disabled={pending} onClick={() => setConfirm("decline")} className="flex-1 rounded-full border border-line bg-white px-4 py-2.5 text-sm font-semibold whitespace-nowrap text-navy/80 transition-colors hover:border-rose/40 hover:text-rose">
            {t.decline}
          </button>
        </div>
      ) : (
        <button type="button" disabled={pending} onClick={() => setConfirm("withdraw")} className="rounded-full border border-line bg-white px-4 py-2 text-xs font-semibold text-muted transition-colors hover:border-rose/40 hover:text-rose">
          {t.withdraw}
        </button>
      )}
      {message ? <p className="text-xs font-semibold text-rose-dark">{message.text}</p> : null}

      {confirm ? (
        <ConfirmDialog
          title={confirm === "decline" ? t.declineTitle : t.withdrawTitle}
          text={confirm === "decline" ? t.declineText : t.withdrawText}
          confirmLabel={confirm === "decline" ? t.decline : t.withdraw}
          cancelLabel={t.cancel}
          icon="alert"
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const which = confirm;
            setConfirm(null);
            run(() => (which === "decline" ? declineAction(profileId) : withdrawAction(profileId)));
          }}
        />
      ) : null}
    </div>
  );
}
