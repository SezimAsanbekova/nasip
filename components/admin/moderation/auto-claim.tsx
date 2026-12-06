"use client";

import { useEffect, useRef } from "react";

/**
 * Открыли элемент очереди — закрепляем его за собой автоматически (без «Взять в работу»).
 * Эффект срабатывает только при реальном открытии страницы, не при предзагрузке ссылок.
 */
export function AutoClaim({ claim, text }: { claim: () => Promise<{ ok: boolean }>; text: string }) {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void claim();
  }, [claim]);
  return (
    <p role="status" className="mb-3 flex items-center gap-2 rounded-2xl bg-blush px-4 py-3 text-sm text-navy/80">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-rose/30 border-t-rose" aria-hidden="true" />
      {text}
    </p>
  );
}
