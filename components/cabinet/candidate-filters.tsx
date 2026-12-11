"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Spinner } from "@/components/auth/form-kit";
import { CheckIcon, ShieldCheckIcon } from "@/components/landing/icons";
import { Select } from "@/components/ui/select";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

/**
 * Фильтры кандидатов в окне. При первом заходе в раздел окно открывается само
 * («Кого вы ищете?»), дальше — по кнопке «Фильтры». Выбор переносится в адрес страницы.
 */

type Texts = Dictionary["candidates"];
type Option = { value: string; label: string };

export type FilterValues = {
  ageFrom?: number;
  ageTo?: number;
  country?: string;
  region?: string;
  nationality?: string;
  marital?: string;
  children?: string;
  prayer?: string;
  hijab?: string;
  education?: string;
  verified?: boolean;
  online?: boolean;
};

type Props = {
  base: string;
  /** Текущие параметры адреса (сортировка, вкладка) — сохраняются при применении */
  keep: Record<string, string>;
  values: FilterValues;
  /** Возраст из требований к партнёру — подставляется при первом заходе */
  defaults: { ageFrom: number; ageTo: number };
  activeCount: number;
  t: Texts;
  options: { countries: Option[]; regions: Option[]; nationalities: Option[]; marital: Option[]; prayer: Option[]; hijab: Option[] | null; education: Option[] };
};

const SEEN_KEY = "nasip-candidates-filters-seen";
/** Сигнал «список обновляется» для карточек (они бледнеют, пока грузится новый порядок) */
const LOADING_EVENT = "nasip:candidates-loading";
const signal = (loading: boolean) => {
  window.dispatchEvent(new CustomEvent(LOADING_EVENT, { detail: loading }));
};

/** Обёртка списка кандидатов: бледнеет, пока применяются сортировка или фильтры. */
export function ResultsFade({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const on = (e: Event) => setLoading(Boolean((e as CustomEvent<boolean>).detail));
    window.addEventListener(LOADING_EVENT, on);
    return () => window.removeEventListener(LOADING_EVENT, on);
  }, []);
  return (
    <div className={`transition-opacity duration-200 ${loading ? "pointer-events-none opacity-40" : ""}`} aria-busy={loading}>
      {children}
    </div>
  );
}
const AGE_PRESETS = [
  [18, 25],
  [25, 30],
  [30, 35],
  [35, 45],
] as const;

const pill = "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold transition-colors";
const pillOff = "border-line bg-white text-navy/80 hover:border-rose/40 hover:text-rose";
const pillOn = "border-rose bg-rose-soft text-rose-dark";

function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="h-4.5 w-4.5" aria-hidden="true">
      <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
      <circle cx="16" cy="6" r="2" />
      <circle cx="10" cy="12" r="2" />
      <circle cx="18" cy="18" r="2" />
    </svg>
  );
}

/** Один вариант из нескольких; повторное нажатие снимает выбор («любой»). */
function Pills({ options, value, onChange, anyLabel }: { options: Option[]; value?: string; onChange: (v?: string) => void; anyLabel: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => onChange(undefined)} className={`${pill} ${!value ? pillOn : pillOff}`}>
        {!value ? <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} /> : null}
        {anyLabel}
      </button>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(value === o.value ? undefined : o.value)} className={`${pill} ${value === o.value ? pillOn : pillOff}`}>
          {value === o.value ? <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} /> : null}
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2.5">
      <p className="text-sm font-bold text-navy">{title}</p>
      {children}
    </div>
  );
}

function Toggle({ on, onChange, label, icon }: { on: boolean; onChange: (v: boolean) => void; label: string; icon?: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-left text-sm font-semibold text-navy transition-colors hover:border-rose/40">
      <span className="flex items-center gap-2">
        {icon}
        {label}
      </span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-rose-btn" : "bg-line"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${on ? "left-[1.375rem]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

export function CandidateFilters({ base, keep, values, defaults, activeCount, t, options, iconOnly = false }: Props & { iconOnly?: boolean }) {
  const tf = t.filters;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [first, setFirst] = useState(false);
  const [draft, setDraft] = useState<FilterValues>(values);
  const [pending, start] = useTransition();
  useEffect(() => {
    signal(pending);
  }, [pending]);

  const markSeen = () => {
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      // не страшно — окно просто покажется ещё раз
    }
  };
  const close = () => {
    markSeen();
    setOpen(false);
    setFirst(false);
  };
  // Первый заход в раздел — окно открывается само, с возрастом из требований к партнёру
  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(SEEN_KEY) === "1";
    } catch {
      // без хранилища окно само не показываем
    }
    if (seen || activeCount > 0) return;
    const timer = setTimeout(() => {
      setFirst(true);
      setDraft((d) => ({ ...d, ageFrom: d.ageFrom ?? defaults.ageFrom, ageTo: d.ageTo ?? defaults.ageTo }));
      setOpen(true);
    }, 400);
    return () => clearTimeout(timer);
  }, [activeCount, defaults.ageFrom, defaults.ageTo]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  });

  const set = <K extends keyof FilterValues>(key: K, value: FilterValues[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const apply = (next: FilterValues) => {
    markSeen();
    const params = new URLSearchParams(keep);
    params.delete("page");
    for (const [k, v] of Object.entries(next)) {
      if (v === undefined || v === false || v === "") params.delete(k);
      else params.set(k, v === true ? "1" : String(v));
    }
    start(() => {
      router.push(params.toString() ? `${base}?${params}` : base);
      setOpen(false);
      setFirst(false);
    });
  };

  const age = (v: string) => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) ? Math.min(99, Math.max(18, n)) : undefined;
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setDraft(values);
          setOpen(true);
        }}
        aria-label={tf.title}
        className={
          iconOnly
            ? `relative flex h-11 w-11 items-center justify-center rounded-full transition-colors ${activeCount ? "bg-rose-soft text-rose-dark" : "bg-white text-navy ring-1 ring-line hover:text-rose"}`
            : "inline-flex items-center gap-2 rounded-full border border-line bg-white px-5 py-2.5 text-sm font-semibold text-navy shadow-sm transition-colors hover:border-rose/40 hover:text-rose"
        }
      >
        <FilterIcon />
        {iconOnly ? null : tf.title}
        {activeCount ? (
          <span className={`flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-btn px-1.5 text-[0.7rem] font-bold text-white ${iconOnly ? "absolute -top-1 -right-1 ring-2 ring-cream" : ""}`}>{activeCount}</span>
        ) : null}
      </button>

      {/* Портал в <body>: окно поверх всей страницы, а не внутри блока заголовка */}
      {open ? createPortal(
        <div role="dialog" aria-modal="true" aria-labelledby="filters-title" className="fixed inset-0 z-[70] flex items-end justify-center bg-navy/40 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div className="flex max-h-[92vh] w-full max-w-xl animate-fade-up flex-col overflow-hidden rounded-t-[2rem] bg-cream shadow-2xl sm:rounded-[2rem]">
            {/* Шапка окна */}
            <div className="relative bg-[linear-gradient(120deg,var(--color-rose-dark),var(--color-rose),var(--color-rose-light))] px-6 pt-6 pb-5 text-white">
              <button type="button" onClick={close} aria-label={tf.close} className="absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-xl leading-none transition-colors hover:bg-white/30">
                ×
              </button>
              <h2 id="filters-title" className="pr-10 font-display text-2xl font-bold">{first ? tf.welcomeTitle : tf.title}</h2>
              <p className="mt-1 pr-6 text-sm text-white/90">{first ? tf.welcomeText : tf.subtitle}</p>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
              <Block title={tf.age}>
                <div className="flex flex-wrap gap-2">
                  {AGE_PRESETS.map(([a, b]) => {
                    const on = draft.ageFrom === a && draft.ageTo === b;
                    return (
                      <button key={a} type="button" onClick={() => setDraft((d) => ({ ...d, ageFrom: a, ageTo: b }))} className={`${pill} ${on ? pillOn : pillOff}`}>
                        {a}–{b}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-3">
                  <input type="number" inputMode="numeric" min={18} max={99} value={draft.ageFrom ?? ""} onChange={(e) => set("ageFrom", age(e.target.value))} placeholder={tf.from} aria-label={`${tf.age} ${tf.from}`} className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-center text-navy outline-none focus:border-rose focus:ring-4 focus:ring-rose/15" />
                  <span className="text-muted">—</span>
                  <input type="number" inputMode="numeric" min={18} max={99} value={draft.ageTo ?? ""} onChange={(e) => set("ageTo", age(e.target.value))} placeholder={tf.to} aria-label={`${tf.age} ${tf.to}`} className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-center text-navy outline-none focus:border-rose focus:ring-4 focus:ring-rose/15" />
                </div>
              </Block>

              <div className="grid gap-5 sm:grid-cols-2">
                <Block title={tf.country}>
                  <Select
                    key={`c-${draft.country ?? ""}`}
                    aria-label={tf.country}
                    defaultValue={draft.country ?? ""}
                    onChange={(v) => setDraft((d) => ({ ...d, country: v || undefined, region: v && v !== "KG" ? undefined : d.region }))}
                    options={[{ value: "", label: tf.any }, ...options.countries]}
                    className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm text-navy"
                  />
                </Block>
                {/* Область — только для Кыргызстана */}
                {!draft.country || draft.country === "KG" ? (
                  <Block title={tf.region}>
                    <Select key={`r-${draft.region ?? ""}`} aria-label={tf.region} defaultValue={draft.region ?? ""} onChange={(v) => set("region", v || undefined)} options={[{ value: "", label: tf.any }, ...options.regions]} className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm text-navy" />
                  </Block>
                ) : null}
                <Block title={tf.nationality}>
                  <Select key={`n-${draft.nationality ?? ""}`} aria-label={tf.nationality} defaultValue={draft.nationality ?? ""} onChange={(v) => set("nationality", v || undefined)} options={[{ value: "", label: tf.any }, ...options.nationalities]} className="w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm text-navy" />
                </Block>
              </div>

              <Block title={tf.prayer}>
                <Pills options={options.prayer} value={draft.prayer} onChange={(v) => set("prayer", v)} anyLabel={tf.any} />
              </Block>
              {options.hijab ? (
                <Block title={tf.hijab}>
                  <Pills options={options.hijab} value={draft.hijab} onChange={(v) => set("hijab", v)} anyLabel={tf.any} />
                </Block>
              ) : null}
              <Block title={tf.marital}>
                <Pills options={options.marital} value={draft.marital} onChange={(v) => set("marital", v)} anyLabel={tf.any} />
              </Block>
              <Block title={tf.children}>
                <Pills
                  options={[
                    { value: "no", label: tf.childrenNo },
                    { value: "yes", label: tf.childrenYes },
                  ]}
                  value={draft.children}
                  onChange={(v) => set("children", v)}
                  anyLabel={tf.any}
                />
              </Block>
              <Block title={tf.education}>
                <Pills options={options.education} value={draft.education} onChange={(v) => set("education", v)} anyLabel={tf.any} />
              </Block>

              <div className="space-y-2">
                <Toggle on={Boolean(draft.verified)} onChange={(v) => set("verified", v)} label={tf.verified} icon={<ShieldCheckIcon className="h-4.5 w-4.5 text-emerald-600" strokeWidth={2.2} />} />
                <Toggle on={Boolean(draft.online)} onChange={(v) => set("online", v)} label={tf.online} icon={<span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />} />
              </div>
            </div>

            {/* Кнопки — всегда видны внизу */}
            <div className="flex items-center gap-3 border-t border-line bg-white px-6 py-4">
              <button type="button" onClick={() => setDraft({})} className="rounded-full px-4 py-3 text-sm font-semibold text-muted transition-colors hover:text-navy">
                {tf.reset}
              </button>
              <button type="button" onClick={() => apply(draft)} disabled={pending} className="flex flex-1 items-center justify-center gap-2 rounded-full bg-rose-btn px-6 py-3 font-bold text-white shadow-lg shadow-rose-btn/25 transition-colors hover:bg-rose-btn-hover disabled:opacity-70">
                {pending ? <Spinner /> : null}
                {first ? tf.welcomeApply : tf.apply}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}

function SortIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
      <path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5" />
    </svg>
  );
}

/** Сортировка круглой кнопкой-иконкой с маленьким меню (как в мессенджерах). */
export function SortMenu({ base, keep, value, t }: { base: string; keep: Record<string, string>; value: string; t: Texts }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  useEffect(() => {
    signal(pending);
  }, [pending]);
  const choose = (v: string) => {
    setOpen(false);
    if (v === value) return;
    const params = new URLSearchParams(keep);
    params.delete("page");
    if (v === "match") params.delete("sort");
    else params.set("sort", v);
    start(() => router.push(params.toString() ? `${base}?${params}` : base));
  };
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`${t.sort.label}: ${t.sort[value as "match" | "new" | "online"]}`}
        className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${value !== "match" ? "bg-rose-soft text-rose-dark" : "bg-white text-navy ring-1 ring-line hover:text-rose"}`}
      >
        {pending ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-rose/30 border-t-rose" /> : <SortIcon />}
      </button>
      {open ? (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden="true" />
          <div className="absolute top-full right-0 z-50 mt-2 w-60 animate-fade-in overflow-hidden rounded-3xl bg-white p-1.5 shadow-[0_20px_50px_-15px_rgb(var(--shadow-tint)/0.55)] ring-1 ring-line">
            <p className="px-4 pt-2 pb-1 text-xs font-bold tracking-wide text-muted uppercase">{t.sort.label}</p>
            {(["match", "new", "online"] as const).map((s) => (
              <button key={s} type="button" onClick={() => choose(s)} className={`flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left text-[0.95rem] font-semibold transition-colors ${s === value ? "text-rose-dark" : "text-navy hover:bg-blush"}`}>
                {t.sort[s]}
                {s === value ? <CheckIcon className="h-4.5 w-4.5" strokeWidth={2.6} /> : null}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
