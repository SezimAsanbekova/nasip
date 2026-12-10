"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { blockAction, unblockAction } from "@/app/[lang]/cabinet/block-actions";
import { BanIcon } from "@/components/landing/icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

type Texts = Dictionary["block"];

/**
 * «Заблокировать» (с подтверждением) / «Разблокировать».
 * variant: link — мелкая ссылка (анкета), menu — пункт меню чата, button — кнопка (настройки, плашка).
 * after — куда перейти после блокировки (анкета заблокированного больше не открывается).
 */
export function BlockButton({ userId, name, blocked, t, variant = "link", after, onDone }: { userId: string; name: string; blocked: boolean; t: Texts; variant?: "link" | "menu" | "button"; after?: string; onDone?: () => void }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const label = blocked ? t.unblock : t.block;
  const cls =
    variant === "menu"
      ? "w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-rose-dark hover:bg-rose-soft"
      : variant === "button"
        ? "rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-navy hover:border-rose/40 hover:text-rose disabled:opacity-60"
        : "mx-auto flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-muted transition-colors hover:text-rose-dark";

  const run = () =>
    start(async () => {
      const ok = blocked ? await unblockAction(userId) : await blockAction(userId);
      onDone?.();
      if (ok && !blocked && after) router.push(after);
      else router.refresh();
    });

  return (
    <>
      <button type="button" disabled={pending} onClick={() => (blocked ? run() : setConfirm(true))} className={cls}>
        {variant === "link" ? <BanIcon className="h-3.5 w-3.5" strokeWidth={2} /> : null}
        {label}
      </button>
      {confirm
        ? createPortal(
            <ConfirmDialog
              title={t.title.replace("{name}", name)}
              text={t.text}
              confirmLabel={t.block}
              cancelLabel={t.cancel}
              danger
              icon="alert"
              onCancel={() => setConfirm(false)}
              onConfirm={() => {
                setConfirm(false);
                run();
              }}
            />,
            document.body,
          )
        : null}
    </>
  );
}
