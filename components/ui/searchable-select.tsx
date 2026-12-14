"use client";

import { useState, useRef, useEffect } from "react";
import { CheckIcon } from "@/components/landing/icons";
import { authInputClass } from "@/components/auth/form-kit";

export type SelectOption = {
  value: string;
  label: string;
};

type SearchableSelectProps = {
  options: SelectOption[];
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder?: string;
  label?: string;
  id?: string;
};

/**
 * Select с поиском - для стран, городов и т.д.
 * Пользователь может искать или просто выбрать из списка
 */
export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Выберите или найдите...",
  label,
  id,
}: SearchableSelectProps) {
  const [search, setSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Закрытие при клике вне компонента
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Фильтрация опций
  const filtered = search
    ? options.filter((opt) =>
        opt.label.toLowerCase().includes(search.toLowerCase())
      )
    : options;

  // Текущая выбранная опция
  const selected = options.find((opt) => opt.value === value);

  return (
    <div ref={containerRef} className="relative">
      {/* Поле ввода/кнопка */}
      <div className="relative">
        <input
          id={id}
          type="text"
          value={isOpen ? search : selected?.label || ""}
          onChange={(e) => {
            setSearch(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          placeholder={placeholder}
          autoComplete="off"
          className={`${authInputClass} pr-10`}
          aria-label={label}
          aria-expanded={isOpen}
          aria-haspopup="listbox"
        />
        <div className="pointer-events-none absolute inset-y-0 right-3 flex items-center">
          <svg
            className={`h-5 w-5 text-muted transition-transform ${isOpen ? "rotate-180" : ""}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 9l-7 7-7-7"
            />
          </svg>
        </div>
      </div>

      {/* Выпадающий список */}
      {isOpen && (
        <div className="absolute z-50 mt-2 max-h-64 w-full overflow-auto rounded-2xl border border-line bg-white shadow-lg">
          {filtered.length === 0 ? (
            <div className="px-4 py-3 text-sm text-muted">Ничего не найдено</div>
          ) : (
            <ul role="listbox" className="py-1">
              {filtered.map((option) => {
                const isSelected = option.value === value;
                return (
                  <li key={option.value}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(option.value);
                        setSearch("");
                        setIsOpen(false);
                      }}
                      role="option"
                      aria-selected={isSelected}
                      className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm transition-colors ${
                        isSelected
                          ? "bg-rose-soft font-semibold text-rose-dark"
                          : "text-navy hover:bg-blush"
                      }`}
                    >
                      <span>{option.label}</span>
                      {isSelected && (
                        <CheckIcon className="h-4 w-4" strokeWidth={3} />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
