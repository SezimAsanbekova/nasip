"use client";

import { useState } from "react";

export type DiffRow = { key: string; label: string; before: string | null; after: string; changed: boolean };

type Texts = { field: string; before: string; after: string; onlyChanged: string; all: string; noChanges: string };

/** Поля анкеты: при повторной проверке по умолчанию видны только изменения (ТЗ 3.4). */
export function DiffTable({ rows, hasBaseline, t }: { rows: DiffRow[]; hasBaseline: boolean; t: Texts }) {
  const [onlyChanged, setOnlyChanged] = useState(hasBaseline);
  const visible = onlyChanged ? rows.filter((r) => r.changed) : rows;

  return (
    <div>
      {hasBaseline ? (
        <div role="group" className="mb-3 inline-flex gap-0.5 rounded-full border border-line bg-white p-1 text-xs font-semibold">
          {[true, false].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={onlyChanged === value}
              onClick={() => setOnlyChanged(value)}
              className={`rounded-full px-3 py-1.5 transition-colors ${onlyChanged === value ? "bg-rose-btn text-white shadow-md shadow-rose-btn/25" : "text-muted hover:text-rose"}`}
            >
              {value ? t.onlyChanged : t.all}
            </button>
          ))}
        </div>
      ) : null}

      {visible.length === 0 ? (
        <p className="rounded-2xl bg-blush px-4 py-6 text-center text-sm text-muted">{t.noChanges}</p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line">
          <table className="w-full text-sm">
            <thead className="bg-blush text-left text-xs font-bold tracking-wide text-muted uppercase">
              <tr>
                <th scope="col" className="w-1/4 px-4 py-2.5">{t.field}</th>
                {hasBaseline ? <th scope="col" className="px-4 py-2.5">{t.before}</th> : null}
                <th scope="col" className="px-4 py-2.5">{t.after}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visible.map((r) => (
                <tr key={r.key} className={hasBaseline && r.changed ? "bg-amber-50/60" : undefined}>
                  <th scope="row" className="px-4 py-3 text-left align-top font-semibold text-navy">
                    {r.label}
                  </th>
                  {hasBaseline ? (
                    <td className={`px-4 py-3 align-top whitespace-pre-line ${r.changed ? "text-muted line-through decoration-muted/50" : "text-navy/80"}`}>
                      {r.before ?? "—"}
                    </td>
                  ) : null}
                  <td className="px-4 py-3 align-top whitespace-pre-line text-navy">{r.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
