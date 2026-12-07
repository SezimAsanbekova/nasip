"use client";

import { useEffect, useRef } from "react";

/**
 * Окно подтверждения в стиле сайта — вместо системного confirm() браузера,
 * который показывает «localhost сообщает» и не оформляется.
 */
export function ConfirmDialog({
  title,
  text,
  confirmLabel,
  cancelLabel,
  danger = false,
  icon = "trash",
  preview,
  onConfirm,
  onCancel,
}: {
  title: string;
  text?: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Красная кнопка подтверждения (удаление) */
  danger?: boolean;
  /** Значок: корзина (удаление) или предупреждение (блокировка, выход, возврат) */
  icon?: "trash" | "alert";
  /** Картинка над текстом, например удаляемое фото */
  preview?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Фокус на «Отмена» — случайный Enter ничего не удалит
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onCancel]);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      className="fixed inset-0 z-[70] flex items-end justify-center bg-navy/40 p-4 backdrop-blur-sm sm:items-center"
      onMouseDown={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div className="w-full max-w-sm animate-pop-in rounded-[2rem] bg-white p-6 text-center shadow-2xl sm:p-7">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- приватное фото через route handler
          <img src={preview} alt="" className="mx-auto mb-4 h-28 w-24 rounded-2xl object-cover ring-1 ring-line" draggable={false} />
        ) : (
          <span className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full ${danger ? "bg-[#fdeef1] text-[#df5a70]" : "bg-blush text-rose"}`}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">
              {icon === "trash" ? (
                <path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
              ) : (
                <path d="M12 9v4M12 17h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
              )}
            </svg>
          </span>
        )}
        <h2 id="confirm-title" className="font-display text-xl font-bold text-navy">{title}</h2>
        {text ? <p className="mt-2 text-sm leading-relaxed text-muted">{text}</p> : null}
        <div className="mt-6 flex flex-col gap-2">
          <button
            type="button"
            onClick={onConfirm}
            className={`w-full rounded-full px-6 py-3 font-bold text-white shadow-lg transition-colors ${danger ? "bg-[#ec6f83] shadow-[#ec6f83]/25 hover:bg-[#df5a70]" : "bg-rose-btn shadow-rose-btn/25 hover:bg-rose-btn-hover"}`}
          >
            {confirmLabel}
          </button>
          <button ref={cancelRef} type="button" onClick={onCancel} className="w-full rounded-full px-6 py-2.5 text-sm font-semibold text-muted transition-colors hover:text-navy">
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
