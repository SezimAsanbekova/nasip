import type { Slice } from "@/lib/admin/dashboard";

// Пара проверена валидатором палитры (CVD ΔE 15.4, контраст ≥ 3:1 на белом)
const GENDER_COLORS: Record<string, string> = { "1": "#6250d6", "2": "#d9558b" };
const NEUTRAL = "#c9c3d3";
const BAR = "#d9558b";

type Names = { notSet: string; other: string };

const nameOf = (slice: Slice, names: Names) =>
  slice.label ?? (slice.key === "other" ? names.other : names.notSet);

/** Одно целое, разбитое на части: высокая сегментированная полоса + легенда. */
export function GenderSplit({ slices, total, title, names, locale }: { slices: Slice[]; total: number; title: string; names: Names; locale: string }) {
  const pct = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
  const num = new Intl.NumberFormat(locale);
  const parts = slices.filter((s) => s.value > 0);

  return (
    <div>
      <h3 className="text-sm font-semibold text-navy">{title}</h3>
      <div
        role="img"
        aria-label={`${title}: ${parts.map((s) => `${nameOf(s, names)} ${num.format(s.value)} (${pct.format(s.value / total)})`).join(", ")}`}
        className="mt-3 flex h-7 gap-0.5"
      >
        {parts.map((s) => {
          const share = s.value / total;
          return (
            <div
              key={s.key}
              className="flex min-w-1 items-center rounded px-2 text-xs font-bold text-white"
              style={{ flexGrow: s.value, flexBasis: 0, background: GENDER_COLORS[s.key] ?? NEUTRAL }}
            >
              {share >= 0.12 ? pct.format(share) : null}
            </div>
          );
        })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
        {parts.map((s) => (
          <li key={s.key} className="flex items-center gap-2 text-navy/80">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: GENDER_COLORS[s.key] ?? NEUTRAL }} aria-hidden="true" />
            {nameOf(s, names)}
            <span className="font-semibold text-navy tabular-nums">{num.format(s.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Горизонтальные полосы, значение у конца каждой — подписи читаются без наведения. */
export function BarList({ slices, title, names, locale }: { slices: Slice[]; title: string; names: Names; locale: string }) {
  const num = new Intl.NumberFormat(locale);
  const max = Math.max(...slices.map((s) => s.value), 1);

  return (
    <div>
      <h3 className="text-sm font-semibold text-navy">{title}</h3>
      <ul className="mt-3 space-y-3">
        {slices.map((s) => (
          <li key={s.key} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate text-navy/80" title={nameOf(s, names)}>
                {nameOf(s, names)}
              </span>
              <span className="shrink-0 font-semibold text-navy tabular-nums">{num.format(s.value)}</span>
            </div>
            <div className="mt-1.5" aria-hidden="true">
              <div
                className="h-2 rounded-l-[1px] rounded-r"
                style={{ width: `${(s.value / max) * 100}%`, minWidth: 3, background: s.key === "other" || s.key === "none" ? NEUTRAL : BAR }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
