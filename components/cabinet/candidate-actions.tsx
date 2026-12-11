"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { favoriteAction, hideAction, interestAction, reportAction } from "@/app/[lang]/cabinet/candidates/actions";
import { openChatAction } from "@/app/[lang]/cabinet/chats/actions";
import { authInputClass, FormAlert, Spinner } from "@/components/auth/form-kit";
import { CheckIcon, FlagIcon, HeartIcon } from "@/components/landing/icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Select } from "@/components/ui/select";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

/** Действия с кандидатом (ТЗ 3.8): интерес, избранное, скрыть, пожаловаться. */

type Texts = Dictionary["candidates"];
const fill = (text: string, values: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
      <path d="m12 3.5 2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.7 1-5.8L3.5 9.7l5.9-.9Z" />
    </svg>
  );
}

/** Звёздочка «В избранное». compact — круглая кнопка поверх фото в карточке. */
export function FavoriteToggle({ profileId, on, labels, compact = false }: { profileId: string; on: boolean; labels: { on: string; off: string }; compact?: boolean }) {
  const [active, setActive] = useState(on);
  const [pending, start] = useTransition();
  const toggle = () =>
    start(async () => {
      setActive(!active);
      const r = await favoriteAction(profileId, !active);
      if (!r.ok) setActive(active);
    });
  return compact ? (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={active}
      aria-label={active ? labels.on : labels.off}
      title={active ? labels.on : labels.off}
      className={`flex h-10 w-10 items-center justify-center rounded-full bg-white/90 shadow backdrop-blur transition-colors ${active ? "text-amber-500" : "text-navy/60 hover:text-amber-500"}`}
    >
      <StarIcon filled={active} />
    </button>
  ) : (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={active}
      className={`inline-flex items-center justify-center gap-2 rounded-full border px-5 py-3 text-sm font-semibold whitespace-nowrap transition-colors ${active ? "border-amber-300 bg-amber-50 text-amber-700" : "border-line bg-white text-navy hover:border-amber-300 hover:text-amber-600"}`}
    >
      <StarIcon filled={active} />
      {active ? labels.on : labels.off}
    </button>
  );
}

function Modal({ title, text, children, onClose }: { title: string; text?: string; children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="cand-modal-title" className="fixed inset-0 z-[70] flex items-end justify-center bg-navy/40 p-4 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="w-full max-w-md animate-pop-in rounded-[2rem] bg-white p-6 shadow-2xl sm:p-7">
        <h2 id="cand-modal-title" className="font-display text-xl font-bold text-navy">{title}</h2>
        {text ? <p className="mt-1.5 text-sm leading-relaxed text-muted">{text}</p> : null}
        <div className="mt-5">{children}</div>
      </div>
    </div>
  );
}

type Status = { sent: { status: string } | null; incoming: { message: string | null } | null; matched: boolean };

/** Панель действий на странице анкеты кандидата. */
export function CandidateActions({ profileId, name, status, favorite, hidden, t, lang = "ru", extra }: { profileId: string; name: string; status: Status; favorite: boolean; hidden: boolean; t: Texts; lang?: string; extra?: React.ReactNode }) {
  const [modal, setModal] = useState<"interest" | "report" | "hide" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ti = t.interest;

  const alreadySent = status.sent && (status.sent.status === "pending" || status.sent.status === "accepted");

  return (
    <div className="space-y-3">
      {status.incoming && !status.matched ? (
        <div className="rounded-2xl bg-rose-soft/70 px-4 py-3 text-sm text-navy">
          <p className="font-semibold">{fill(ti.incoming, { name })}</p>
          {status.incoming.message ? <p className="mt-1 text-navy/80">«{status.incoming.message}»</p> : null}
        </div>
      ) : null}

      {status.matched ? (
        <div className="space-y-2">
          <p className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-800">
            <HeartIcon className="h-4 w-4" strokeWidth={2.4} />
            {t.actions.matched}
          </p>
          <form action={openChatAction.bind(null, lang, profileId)}>
            <button type="submit" className="flex w-full items-center justify-center gap-2 rounded-full bg-rose-btn px-6 py-3.5 font-bold text-white shadow-lg shadow-rose-btn/25 transition-[background-color,translate] hover:-translate-y-0.5 hover:bg-rose-btn-hover">
              {t.actions.write}
            </button>
          </form>
        </div>
      ) : alreadySent ? (
        <p className="flex items-center justify-center gap-2 rounded-full bg-rose-soft px-5 py-3 text-sm font-bold text-rose-dark">
          <CheckIcon className="h-4 w-4" strokeWidth={2.6} />
          {t.actions.interestSent}
        </p>
      ) : (
        <button
          type="button"
          onClick={() => setModal("interest")}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-rose-btn px-6 py-3.5 font-bold text-white shadow-lg shadow-rose-btn/25 transition-[background-color,translate] hover:-translate-y-0.5 hover:bg-rose-btn-hover"
        >
          <HeartIcon className="h-5 w-5" strokeWidth={2.2} />
          {status.incoming ? t.actions.interestBack : t.actions.interest}
        </button>
      )}

      {notice ? <p role="status" className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p> : null}

      <div className="grid gap-2 sm:grid-cols-2">
        <FavoriteToggle profileId={profileId} on={favorite} labels={{ on: t.actions.unfavorite, off: t.actions.favorite }} />
        {hidden ? (
          <button type="button" disabled={pending} onClick={() => start(async () => void (await hideAction(profileId, false)))} className="rounded-full border border-line bg-white px-5 py-3 text-sm font-semibold text-navy transition-colors hover:border-rose/40 hover:text-rose">
            {t.actions.unhide}
          </button>
        ) : (
          <button type="button" onClick={() => setModal("hide")} className="rounded-full border border-line bg-white px-5 py-3 text-sm font-semibold text-navy transition-colors hover:border-rose/40 hover:text-rose">
            {t.actions.hide}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center">
        <button type="button" onClick={() => setModal("report")} className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-muted transition-colors hover:text-rose-dark">
          <FlagIcon className="h-3.5 w-3.5" strokeWidth={2} />
          {t.actions.report}
        </button>
        {extra}
      </div>

      {modal === "interest" ? (
        <InterestModal
          profileId={profileId}
          name={name}
          t={t}
          onClose={() => setModal(null)}
          onDone={(matched) => {
            setModal(null);
            setNotice(fill(matched ? ti.matched : ti.sent, { name }));
          }}
        />
      ) : null}
      {modal === "report" ? (
        <ReportModal
          profileId={profileId}
          t={t}
          onClose={() => setModal(null)}
          onDone={() => {
            setModal(null);
            setNotice(t.report.sent);
          }}
        />
      ) : null}
      {modal === "hide" ? (
        <ConfirmDialog
          title={t.hideConfirm.split("?")[0] + "?"}
          text={t.hideConfirm.split("?").slice(1).join("?").trim()}
          confirmLabel={t.actions.hide}
          cancelLabel={ti.cancel}
          icon="alert"
          onCancel={() => setModal(null)}
          onConfirm={() => {
            setModal(null);
            start(async () => void (await hideAction(profileId, true)));
          }}
        />
      ) : null}
    </div>
  );
}

function InterestModal({ profileId, name, t, onClose, onDone }: { profileId: string; name: string; t: Texts; onClose: () => void; onDone: (matched: boolean) => void }) {
  const ti = t.interest;
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = () =>
    start(async () => {
      setError(null);
      const r = await interestAction(profileId, message);
      if (r.ok) onDone(r.status === "matched");
      else setError(fill(ti.errors[r.error], { name }));
    });
  return (
    <Modal title={fill(ti.title, { name })} text={ti.text} onClose={onClose}>
      <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={300} rows={4} placeholder={ti.placeholder} className={`${authInputClass} resize-none leading-relaxed`} autoFocus />
      <p className="mt-1 text-right text-xs text-muted tabular-nums">{ti.counter.replace("{n}", String(message.length))}</p>
      {error ? <div className="mt-2"><FormAlert id="interest-error">{error}</FormAlert></div> : null}
      <div className="mt-4 flex flex-col gap-2">
        <button type="button" onClick={send} disabled={pending} className="flex w-full items-center justify-center gap-2 rounded-full bg-rose-btn px-6 py-3 font-bold text-white shadow-lg shadow-rose-btn/25 transition-colors hover:bg-rose-btn-hover disabled:opacity-60">
          {pending ? <Spinner /> : <HeartIcon className="h-5 w-5" strokeWidth={2.2} />}
          {ti.send}
        </button>
        <button type="button" onClick={onClose} className="w-full rounded-full px-6 py-2.5 text-sm font-semibold text-muted hover:text-navy">
          {ti.cancel}
        </button>
      </div>
    </Modal>
  );
}

function ReportModal({ profileId, t, onClose, onDone }: { profileId: string; t: Texts; onClose: () => void; onDone: () => void }) {
  const tr = t.report;
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = () =>
    start(async () => {
      setError(null);
      const r = await reportAction(profileId, reason, description);
      if (r.ok) onDone();
      else setError(tr.errors[r.error]);
    });
  return (
    <Modal title={tr.title} text={tr.text} onClose={onClose}>
      <p className="mb-2 text-sm font-semibold text-navy">{tr.reason}</p>
      <Select aria-label={tr.reason} placeholder={tr.reason} options={Object.entries(tr.reasons).map(([value, label]) => ({ value, label }))} onChange={setReason} className={`${authInputClass} py-3`} />
      <label htmlFor="report-text" className="mt-4 mb-2 block text-sm font-semibold text-navy">
        {reason === "other" ? tr.descriptionOther : tr.description}
      </label>
      <textarea id="report-text" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} rows={3} className={`${authInputClass} resize-none`} />
      {error ? <div className="mt-3"><FormAlert id="report-error">{error}</FormAlert></div> : null}
      <div className="mt-5 flex flex-col gap-2">
        <button type="button" onClick={send} disabled={pending || !reason} className="flex w-full items-center justify-center gap-2 rounded-full bg-[#ec6f83] px-6 py-3 font-bold text-white shadow-lg shadow-[#ec6f83]/25 transition-colors hover:bg-[#df5a70] disabled:opacity-60">
          {pending ? <Spinner /> : <FlagIcon className="h-4 w-4" strokeWidth={2.2} />}
          {tr.send}
        </button>
        <button type="button" onClick={onClose} className="w-full rounded-full px-6 py-2.5 text-sm font-semibold text-muted hover:text-navy">
          {tr.cancel}
        </button>
      </div>
    </Modal>
  );
}

/** Жалоба из другого места (меню чата): сразу окно жалобы, после отправки — короткое «спасибо». */
export function ReportButton({ profileId, t, onClose }: { profileId: string; name: string; t: Texts; startOpen?: boolean; onClose: () => void }) {
  const [sent, setSent] = useState(false);
  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(onClose, 2500);
    return () => clearTimeout(timer);
  }, [sent, onClose]);
  return sent ? (
    <p role="status" className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[80] lg:bottom-6 mx-auto max-w-sm rounded-2xl bg-emerald-600 px-4 py-3 text-center text-sm font-semibold text-white shadow-xl">
      {t.report.sent}
    </p>
  ) : (
    <ReportModal profileId={profileId} t={t} onClose={onClose} onDone={() => setSent(true)} />
  );
}
