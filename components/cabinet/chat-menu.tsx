"use client";

import { useEffect, useRef, useState } from "react";
import { closeChatAction } from "@/app/[lang]/cabinet/chats/actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import { ReportButton } from "./candidate-actions";

/** Меню «⋯» в шапке чата: пожаловаться, завершить знакомство. */
export function ChatMenu({ lang, chatId, profileId, name, t, candidates }: { lang: string; chatId: string; profileId: string; name: string; t: Dictionary["chat"]; candidates: Dictionary["candidates"] }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [report, setReport] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="…" className="flex h-10 w-10 items-center justify-center rounded-full text-navy/70 transition-colors hover:bg-blush hover:text-rose">
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {open ? (
        <div className="absolute top-full right-0 z-30 mt-2 w-56 overflow-hidden rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-line">
          <button type="button" onClick={() => {
              setOpen(false);
              setReport(true);
            }} className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-navy hover:bg-blush">
            {t.report}
          </button>
          <button type="button" onClick={() => {
              setOpen(false);
              setConfirm(true);
            }} className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-rose-dark hover:bg-rose-soft">
            {t.close}
          </button>
        </div>
      ) : null}
      {confirm ? (
        <ConfirmDialog
          title={t.closeTitle}
          text={t.closeText}
          confirmLabel={t.close}
          cancelLabel={t.cancel}
          danger
          icon="alert"
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            void closeChatAction(lang, chatId);
          }}
        />
      ) : null}
      {report ? <ReportButton profileId={profileId} name={name} t={candidates} startOpen onClose={() => setReport(false)} /> : null}
    </div>
  );
}
