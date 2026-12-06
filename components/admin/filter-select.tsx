"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Select } from "@/components/ui/select";

export type FilterOption = { href: string; label: string; active: boolean };

/** Фильтр списка: выпадающий список, выбор пункта открывает его ссылку. Первый пункт — «Все». */
export function FilterSelect({ label, options }: { label: string; options: FilterOption[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Значение — номер пункта: ссылки меняются после каждого перехода, номера — нет
  const activeIndex = Math.max(0, options.findIndex((o) => o.active));
  const filtered = activeIndex > 0;

  return (
    <div className={pending ? "opacity-60 transition-opacity" : undefined}>
      <Select
        key={activeIndex}
        compact
        prefix={label}
        aria-label={label}
        defaultValue={String(activeIndex)}
        options={options.map((o, i) => ({ value: String(i), label: o.label }))}
        onChange={(i) => startTransition(() => router.push(options[Number(i)].href, { scroll: false }))}
        className={`rounded-full border px-4 py-2 text-sm font-semibold text-navy transition-colors outline-none hover:border-rose/40 focus-visible:ring-4 focus-visible:ring-rose/15 ${
          filtered ? "border-rose/40 bg-rose-soft/50" : "border-line bg-white"
        }`}
      />
    </div>
  );
}
