"use client";

import { useState } from "react";

/** Фото кандидата: большое фото и миниатюры под ним. Фото девушек — размытые до взаимной симпатии. */
export function CandidateGallery({ photos, name, blurred, blurredNote, emptyNote, photoBase = "/api/photos" }: { photos: string[]; name: string; blurred: boolean; blurredNote: string; emptyNote: string; photoBase?: string }) {
  const [active, setActive] = useState(0);
  const current = photos[active];

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <div className="relative min-h-80 flex-1 overflow-hidden rounded-[1.5rem] bg-blush">
        {current ? (
          // eslint-disable-next-line @next/next/no-img-element -- приватное фото через route handler с проверкой прав
          <img key={current} src={`${photoBase}/${current}`} alt="" draggable={false} onContextMenu={(e) => e.preventDefault()} className="absolute inset-0 h-full w-full animate-fade-in object-cover" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-muted">
            <span className="flex h-24 w-24 items-center justify-center rounded-full bg-white font-display text-5xl font-bold text-rose shadow-sm">{name.slice(0, 1)}</span>
            <span className="text-sm">{emptyNote}</span>
          </div>
        )}
        {blurred && current ? (
          <span className="absolute inset-x-4 bottom-4 flex items-center justify-center gap-2 rounded-full bg-white/85 px-4 py-2 text-center text-xs font-semibold text-navy/80 shadow backdrop-blur">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4 w-4 shrink-0 text-rose" aria-hidden="true">
              <rect x="5" y="11" width="14" height="9" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
            {blurredNote}
          </span>
        ) : null}
        {photos.length > 1 ? (
          <span className="absolute top-4 right-4 rounded-full bg-navy/60 px-2.5 py-1 text-xs font-bold text-white backdrop-blur tabular-nums">
            {active + 1} / {photos.length}
          </span>
        ) : null}
      </div>
      {photos.length > 1 ? (
        <div className="flex gap-2">
          {photos.map((id, i) => (
            <button
              key={id}
              type="button"
              onClick={() => setActive(i)}
              aria-label={`${i + 1}`}
              aria-current={i === active}
              className={`relative h-16 w-14 shrink-0 overflow-hidden rounded-xl transition ${i === active ? "ring-2 ring-rose ring-offset-2" : "opacity-70 hover:opacity-100"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- приватное фото */}
              <img src={`${photoBase}/${id}`} alt="" draggable={false} className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
