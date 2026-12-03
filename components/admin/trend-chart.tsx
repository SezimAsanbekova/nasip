"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { SeriesPoint, TrendMetric } from "@/lib/admin/dashboard";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

type Texts = Dictionary["admin"]["dashboard"]["trend"];

const METRICS: TrendMetric[] = ["registrations", "matches", "calls", "blocks"];
const HEIGHT = 240;
const PAD = { top: 16, right: 16, bottom: 28, left: 40 };
// Цвет серии проверен валидатором палитры: контраст ≥ 3:1 на белом
const SERIES = "#d9558b";

/** «Красивые» деления оси: 0, 5, 10… / 0, 20, 40… */
function niceTicks(max: number, count = 4) {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw;
  const top = Math.max(step, Math.ceil(max / step) * step);
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

export type DayLabels = Record<string, { short: string; long: string }>;

/**
 * Подписи дат приходят готовыми с сервера: данные локали «ky» в Node и в браузере
 * различаются, и форматирование на клиенте ломало гидратацию.
 */
export function TrendChart({ series, dayLabels, t }: { series: Record<TrendMetric, SeriesPoint[]>; dayLabels: DayLabels; t: Texts }) {
  const [metric, setMetric] = useState<TrendMetric>("registrations");
  const [showTable, setShowTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const [width, setWidth] = useState(640);
  const wrapRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, [showTable]);

  const points = series[metric];
  const total = points.reduce((sum, p) => sum + p.value, 0);
  // Группировка разрядов в ru и kg одинаковая (пробел), а данные ru стабильны везде
  const num = useMemo(() => new Intl.NumberFormat("ru-RU"), []);
  const shortDate = (day: string) => dayLabels[day]?.short ?? day;
  const longDate = (day: string) => dayLabels[day]?.long ?? day;

  const ticks = niceTicks(Math.max(...points.map((p) => p.value)));
  const yMax = ticks[ticks.length - 1];
  const innerW = width - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (points.length <= 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / yMax) * innerH;

  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
  const labelEvery = Math.ceil(points.length / Math.max(2, Math.floor(innerW / 80)));

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left - PAD.left) / innerW;
    setActive(Math.min(points.length - 1, Math.max(0, Math.round(ratio * (points.length - 1)))));
  };
  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const last = points.length - 1;
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };
    if (event.key in moves) {
      event.preventDefault();
      setActive((current) => Math.min(last, Math.max(0, (current ?? last) + moves[event.key])));
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setActive(event.key === "Home" ? 0 : last);
    }
  };

  const activePoint = active !== null ? points[active] : null;
  const tooltipLeft = active !== null ? Math.min(Math.max(x(active), 70), width - 70) : 0;

  return (
    <section className="rounded-3xl border border-line bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-navy">{t.title}</h2>
          <p className="mt-0.5 text-sm text-muted">{t.total.replace("{value}", num.format(total))}</p>
        </div>
        <button
          type="button"
          onClick={() => setShowTable((v) => !v)}
          className="rounded-full border border-line px-3.5 py-1.5 text-xs font-semibold text-navy transition-colors hover:border-rose/40 hover:text-rose"
        >
          {showTable ? t.showChart : t.showTable}
        </button>
      </div>

      <div role="tablist" aria-label={t.title} className="mt-4 flex flex-wrap gap-1.5">
        {METRICS.map((m) => (
          <button
            key={m}
            role="tab"
            type="button"
            aria-selected={m === metric}
            onClick={() => {
              setMetric(m);
              setActive(null);
            }}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${
              m === metric ? "bg-rose-btn text-white" : "bg-blush text-navy/80 hover:text-rose"
            }`}
          >
            {t.metrics[m]}
          </button>
        ))}
      </div>

      {showTable ? (
        <div className="mt-4 max-h-72 overflow-y-auto rounded-2xl border border-line">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-blush text-left text-xs font-bold tracking-wide text-muted uppercase">
              <tr>
                <th scope="col" className="px-4 py-2.5">{t.date}</th>
                <th scope="col" className="px-4 py-2.5 text-right">{t.metrics[metric]}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...points].reverse().map((p) => (
                <tr key={p.day}>
                  <td className="px-4 py-2 text-navy">{longDate(p.day)}</td>
                  <td className="px-4 py-2 text-right font-semibold text-navy tabular-nums">{num.format(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={wrapRef} className="relative mt-4 overflow-hidden">
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            tabIndex={0}
            aria-label={`${t.metrics[metric]}. ${t.total.replace("{value}", num.format(total))}`}
            aria-describedby={activePoint ? tooltipId : undefined}
            onPointerMove={onPointerMove}
            onPointerLeave={() => setActive(null)}
            onKeyDown={onKeyDown}
            onBlur={() => setActive(null)}
            className="block touch-pan-y rounded-xl outline-none focus-visible:ring-4 focus-visible:ring-rose/15"
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(tick)} y2={y(tick)} stroke="#f6d5e3" strokeWidth={1} />
                <text x={PAD.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted text-[11px] tabular-nums">
                  {num.format(tick)}
                </text>
              </g>
            ))}
            {points.map((p, i) =>
              i % labelEvery === 0 || i === points.length - 1 ? (
                <text key={p.day} x={x(i)} y={HEIGHT - 8} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} className="fill-muted text-[11px]">
                  {shortDate(p.day)}
                </text>
              ) : null,
            )}

            <path d={area} fill={SERIES} fillOpacity={0.1} />
            <path d={line} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

            {active !== null && activePoint ? (
              <g pointerEvents="none">
                <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + innerH} stroke="#6b6480" strokeOpacity={0.35} strokeWidth={1} />
                <circle cx={x(active)} cy={y(activePoint.value)} r={5} fill={SERIES} stroke="#fff" strokeWidth={2} />
              </g>
            ) : (
              <circle cx={x(points.length - 1)} cy={y(points[points.length - 1]?.value ?? 0)} r={4} fill={SERIES} stroke="#fff" strokeWidth={2} />
            )}
          </svg>

          {activePoint ? (
            <div
              id={tooltipId}
              role="status"
              className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-xl bg-navy px-3 py-2 text-xs text-white shadow-lg"
              style={{ left: tooltipLeft }}
            >
              <p className="text-base font-bold tabular-nums">{num.format(activePoint.value)}</p>
              <p className="flex items-center gap-1.5 text-white/75">
                <span className="inline-block h-0.5 w-3 rounded-full" style={{ background: SERIES }} aria-hidden="true" />
                {longDate(activePoint.day)}
              </p>
            </div>
          ) : null}

          {total === 0 ? (
            <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm font-medium text-muted">{t.empty}</p>
          ) : null}
        </div>
      )}
    </section>
  );
}
