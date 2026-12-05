import Link from "next/link";
import type { ReactNode } from "react";
import { AlertIcon, CheckIcon } from "@/components/landing/icons";

/** Общие элементы админ-панели — единый вид всех разделов. */

export const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

export const inputClass =
  "w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-sm text-navy outline-none transition placeholder:text-muted/60 focus:border-rose focus:ring-4 focus:ring-rose/15 disabled:bg-blush/60 disabled:text-muted";

export const buttonClass = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-full bg-rose-btn px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-rose-btn/25 transition-colors hover:bg-rose-btn-hover disabled:pointer-events-none disabled:opacity-60",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-navy transition-colors hover:border-rose/40 hover:text-rose disabled:pointer-events-none disabled:opacity-60",
  danger:
    "inline-flex items-center justify-center gap-2 rounded-full border border-red-200 bg-white px-4 py-2 text-sm font-bold text-red-700 transition-colors hover:bg-red-50 disabled:pointer-events-none disabled:opacity-60",
  success:
    "inline-flex items-center justify-center gap-2 rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-emerald-700 disabled:pointer-events-none disabled:opacity-60",
} as const;

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Card({ title, actions, children, className = "" }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-3xl border border-line bg-white p-5 sm:p-6 ${className}`}>
      {title || actions ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title ? <h2 className="font-display text-lg font-semibold text-navy">{title}</h2> : <span />}
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

const TONES = {
  neutral: "bg-blush text-navy/70 ring-line",
  rose: "bg-rose-soft text-rose-dark ring-rose/20",
  success: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  warning: "bg-amber-50 text-amber-800 ring-amber-200",
  danger: "bg-red-50 text-red-700 ring-red-200",
  info: "bg-violet-50 text-violet-800 ring-violet-200",
} as const;
export type Tone = keyof typeof TONES;

export const USER_STATUS_TONE: Record<string, Tone> = {
  active: "success",
  pending_verification: "neutral",
  suspended: "warning",
  banned: "danger",
  deletion_pending: "neutral",
  deleted: "neutral",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ring-1 ${TONES[tone]}`}>{children}</span>;
}

export function Notice({ tone, children }: { tone: "success" | "warning" | "error" | "info"; children: ReactNode }) {
  const style = {
    success: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    warning: "bg-amber-50 text-amber-900 ring-amber-200",
    error: "bg-rose-soft text-rose-dark ring-rose/20",
    info: "bg-blush text-navy/80 ring-line",
  }[tone];
  const Icon = tone === "success" ? CheckIcon : AlertIcon;
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm font-medium ring-1 ${style}`}>
      {tone === "info" ? null : <Icon className="mt-px h-5 w-5 shrink-0" strokeWidth={2.2} />}
      <span>{children}</span>
    </p>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-3xl border border-line bg-white px-6 py-12 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blush text-rose">
        <CheckIcon className="h-6 w-6" strokeWidth={2.2} />
      </span>
      <p className="mt-3 font-semibold text-navy">{children}</p>
    </div>
  );
}

/** Группа фильтров-«таблеток» (ссылки, без JS). */
export function FilterGroup({ label, options }: { label: string; options: { href: string; label: string; active: boolean }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={label}>
      <span className="mr-1 text-xs font-bold tracking-wide text-muted uppercase">{label}</span>
      {options.map((o) => (
        <Link
          key={o.href}
          href={o.href}
          scroll={false}
          aria-current={o.active ? "true" : undefined}
          className={`rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${o.active ? "bg-navy text-white" : "text-navy/70 hover:bg-blush hover:text-rose"}`}
        >
          {o.label}
        </Link>
      ))}
    </div>
  );
}

export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-line bg-white px-4 py-2.5">{children}</div>;
}

export function Pagination({ page, pages, hrefFor, t }: { page: number; pages: number; hrefFor: (page: number) => string; t: { prev: string; next: string; page: string } }) {
  if (pages <= 1) return null;
  const label = fill(t.page, { page, pages });
  return (
    <nav className="flex items-center justify-between text-sm font-semibold" aria-label={label}>
      {page > 1 ? <Link href={hrefFor(page - 1)} className="text-rose hover:text-rose-dark">← {t.prev}</Link> : <span />}
      <span className="text-muted">{label}</span>
      {page < pages ? <Link href={hrefFor(page + 1)} className="text-rose hover:text-rose-dark">{t.next} →</Link> : <span />}
    </nav>
  );
}

/** Таблица данных: на узком экране прокручивается горизонтально внутри карточки. */
export function DataTable({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-3xl border border-line bg-white">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-blush text-left text-xs font-bold tracking-wide text-muted uppercase">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="px-4 py-3 whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold text-navy">
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function DefinitionList({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="space-y-2.5 text-sm">
      {items.map((i) => (
        <div key={i.label} className="flex justify-between gap-4">
          <dt className="shrink-0 whitespace-nowrap text-muted">{i.label}</dt>
          <dd className="text-right font-semibold break-words text-navy">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PanelSkeleton() {
  return (
    <div className="animate-pulse space-y-5" aria-hidden="true">
      <div className="h-12 w-60 rounded-2xl bg-blush" />
      <div className="h-12 rounded-2xl bg-blush" />
      <div className="h-96 rounded-3xl bg-blush" />
    </div>
  );
}
