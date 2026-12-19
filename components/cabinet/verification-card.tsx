"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckIcon, ShieldCheckIcon } from "@/components/landing/icons";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { shrinkImage } from "@/lib/image-compress";
import { CameraCapture } from "./camera-capture";

type Texts = Dictionary["selfieCheck"];
type CameraTexts = Dictionary["profileForm"]["photos"];
export type VerificationView = { kind: "verified" } | { kind: "pending" } | { kind: "needs_profile" } | { kind: "ready"; rejected: { reason: string | null } | null };

/** Тот же приём, что и для фото анкеты: истёк access-токен — продлеваем и повторяем один раз. */
async function fetchWithRefresh(input: string, init?: RequestInit) {
  const response = await fetch(input, init);
  if (response.status !== 401) return response;
  const refreshed = await fetch("/api/auth/refresh", { method: "POST" });
  return refreshed.ok ? fetch(input, init) : response;
}

/** Проверка личности на главной кабинета: статус или селфи с жестом прямо с камеры. */
export function VerificationCard({ state, t, camera }: { state: VerificationView; t: Texts; camera: CameraTexts }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (file: File) => {
    setOpen(false);
    setError(null);
    setSending(true);
    try {
      const body = new FormData();
      body.append("file", await shrinkImage(file));
      const response = await fetchWithRefresh("/api/cabinet/verification", { method: "POST", body });
      const result = (await response.json()) as { ok: true } | { ok: false; error: keyof Texts["errors"] };
      if (result.ok) router.refresh();
      else setError(t.errors[result.error] ?? t.errors.failed);
    } catch {
      setError(t.errors.failed);
    } finally {
      setSending(false);
    }
  };

  if (state.kind === "verified") {
    return (
      <section className="flex items-center gap-3 rounded-[1.75rem] bg-white p-5 ring-1 ring-line">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
          <ShieldCheckIcon className="h-5 w-5" strokeWidth={2} />
        </span>
        <div>
          <h2 className="font-display font-bold text-navy">{t.verifiedTitle}</h2>
          <p className="text-sm text-muted">{t.verifiedText}</p>
        </div>
      </section>
    );
  }

  if (state.kind === "pending") {
    return (
      <section className="flex items-center gap-3 rounded-[1.75rem] bg-white p-5 ring-1 ring-line">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600 ring-1 ring-amber-200">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500" />
        </span>
        <div>
          <h2 className="font-display font-bold text-navy">{t.pendingTitle}</h2>
          <p className="text-sm text-muted">{t.pendingText}</p>
        </div>
      </section>
    );
  }

  const rejected = state.kind === "ready" ? state.rejected : null;
  return (
    <section className="rounded-[1.75rem] bg-white p-5 ring-1 ring-line sm:p-6">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blush text-rose">
          <ShieldCheckIcon className="h-5 w-5" strokeWidth={2} />
        </span>
        <h2 className="font-display text-lg font-bold text-navy">{t.title}</h2>
      </div>

      {rejected ? (
        <div className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
          <p className="font-semibold">{t.rejectedTitle}</p>
          {rejected.reason ? <p className="mt-0.5">{t.rejectedReason.replace("{reason}", rejected.reason)}</p> : null}
        </div>
      ) : null}

      <p className="mt-3 text-sm leading-relaxed text-navy/80">{t.intro}</p>
      <ul className="mt-3 space-y-1.5 text-sm text-navy/80">
        {t.steps.map((step) => (
          <li key={step} className="flex items-start gap-2">
            <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose" strokeWidth={2.4} />
            {step}
          </li>
        ))}
      </ul>

      {state.kind === "needs_profile" ? (
        <p className="mt-4 rounded-2xl bg-cream px-4 py-3 text-sm text-muted ring-1 ring-line">{t.needsProfile}</p>
      ) : (
        <button
          type="button"
          disabled={sending}
          onClick={() => setOpen(true)}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-rose-btn px-6 py-3 text-sm font-bold text-white shadow-md shadow-rose-btn/25 transition-colors hover:bg-rose-btn-hover disabled:opacity-60"
        >
          {sending ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden="true" /> : null}
          {sending ? t.sending : rejected ? t.retry : t.start}
        </button>
      )}
      {error ? (
        <p role="alert" className="mt-3 text-sm font-semibold text-red-700">
          {error}
        </p>
      ) : null}

      {open ? (
        <CameraCapture
          t={{ ...camera, cameraTitle: t.cameraTitle, cameraHint: t.cameraHint, cameraDenied: t.cameraDenied, cameraMissing: t.cameraMissing }}
          onClose={() => setOpen(false)}
          onCapture={(file) => void send(file)}
        />
      ) : null}
    </section>
  );
}
