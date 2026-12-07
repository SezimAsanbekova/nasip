"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

/**
 * Выпадающий список в стиле сайта. Нативный <select> раскрывается системным
 * меню, которое нельзя оформить, поэтому список свой (роль listbox, клавиатура).
 * Значение уходит в форму через скрытое поле name — серверные действия не меняются.
 */

export type SelectOption = { value: string; label: string };

type Props = {
  /** Имя поля формы; без него список работает только через onChange */
  name?: string;
  options: SelectOption[];
  defaultValue?: string;
  id?: string;
  required?: boolean;
  /** Текст, пока ничего не выбрано */
  placeholder?: string;
  /** Классы кнопки — те же, что у полей формы (inputClass / authInputClass) */
  className: string;
  "aria-label"?: string;
  /** Выбор пункта (например, переход по ссылке фильтра) */
  onChange?: (value: string) => void;
  /** Подпись перед значением внутри кнопки: «Статус: Все» */
  prefix?: string;
  /** Компактный вид для фильтров: ширина по содержимому */
  compact?: boolean;
};

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 ${open ? "rotate-180 text-rose" : ""}`}
    >
      <path
        d="m5 7.5 5 5 5-5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Check() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="h-4 w-4 shrink-0"
    >
      <path
        d="m4.5 10.5 3.5 3.5 7.5-8"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Select({
  name,
  options,
  defaultValue = "",
  id,
  required,
  placeholder,
  className,
  "aria-label": ariaLabel,
  onChange,
  prefix,
  compact = false,
}: Props) {
  const autoId = useId();
  const buttonId = id ?? `${autoId}-button`;
  const listId = `${autoId}-list`;
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const hiddenRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((o) => o.value === value);

  // Закрыть по клику вне списка
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // Сброс формы (в том числе после серверного действия) возвращает исходное значение
  useEffect(() => {
    const form = hiddenRef.current?.form;
    if (!form) return;
    const onReset = () => setValue(defaultValue);
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, [defaultValue]);

  // Подсвеченный пункт всегда виден при прокрутке
  useEffect(() => {
    if (open)
      listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const openList = () => {
    setActive(
      Math.max(
        0,
        options.findIndex((o) => o.value === value),
      ),
    );
    setOpen(true);
  };

  const choose = (index: number) => {
    const option = options[index];
    if (!option) return;
    setValue(option.value);
    setOpen(false);
    if (option.value !== value) onChange?.(option.value);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) {
        e.preventDefault();
        openList();
      }
      return;
    }
    const last = options.length - 1;
    if (e.key === "ArrowDown") setActive((i) => Math.min(i + 1, last));
    else if (e.key === "ArrowUp") setActive((i) => Math.max(i - 1, 0));
    else if (e.key === "Home") setActive(0);
    else if (e.key === "End") setActive(last);
    else if (e.key === "Enter" || e.key === " ") choose(active);
    else if (e.key === "Escape" || e.key === "Tab") {
      setOpen(false);
      return;
    } else return;
    e.preventDefault();
  };

  return (
    <div
      ref={rootRef}
      className={compact ? "relative inline-block" : "relative"}
    >
      <button
        id={buttonId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        className={`${className} flex items-center justify-between gap-2 text-left ${open ? "border-rose ring-4 ring-rose/15" : ""}`}
      >
        <span className={`truncate ${selected ? "" : "text-muted/70"}`}>
          {prefix ? (
            <span className="font-medium text-muted">{prefix}: </span>
          ) : null}
          {selected?.label ?? placeholder ?? "—"}
        </span>
        <Chevron open={open} />
      </button>

      {/* Значение для формы; required проверяет браузер */}
      {name ? (
        <input
          ref={hiddenRef}
          name={name}
          value={value}
          required={required}
          onChange={() => undefined}
          onFocus={() => document.getElementById(buttonId)?.focus()}
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 bottom-0 h-px opacity-0"
        />
      ) : null}

      {open ? (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-labelledby={buttonId}
          className={`absolute top-full z-50 mt-2 max-h-72 ${compact ? "left-0 w-max min-w-full max-w-xs" : "inset-x-0"} animate-fade-up overflow-auto rounded-2xl border border-line bg-white p-1.5 shadow-[0_24px_50px_-20px_rgb(var(--shadow-tint)/0.45)]`}
        >
          {options.map((o, i) => {
            const isSelected = o.value === value;
            return (
              <li
                key={o.value}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${
                  isSelected ? "font-semibold text-rose-dark" : "text-navy"
                } ${i === active ? "bg-rose-soft/70" : isSelected ? "bg-blush/70" : ""}`}
              >
                <span>{o.label}</span>
                {isSelected ? <Check /> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
