"use client";

import { useState, useRef, useEffect, type KeyboardEvent } from "react";
import { CheckIcon, PlusIcon, XIcon } from "@/components/landing/icons";
import { authInputClass } from "@/components/auth/form-kit";

export type TagOption = {
  id: string;
  name: string;
};

type TagInputProps = {
  /** Предустановленные опции для выбора */
  options: TagOption[];
  /** Выбранные значения (ID) */
  value: string[];
  /** Callback при изменении */
  onChange: (value: string[]) => void;
  /** Placeholder для поля ввода */
  placeholder?: string;
  /** Разрешить добавлять свои варианты */
  allowCustom?: boolean;
  /** Максимальное количество выбранных */
  maxTags?: number;
  /** ID опции "Другое" - при выборе показывается поле ввода */
  otherId?: string;
  /** Значение поля "Другое" */
  otherValue?: string | null;
  /** Callback для изменения поля "Другое" */
  onOtherChange?: (value: string) => void;
  /** Текст для кнопки добавления */
  addButtonText?: string;
};

const chip =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold transition-colors";
const chipOff = "border-line bg-white text-navy/80 hover:border-rose/40 hover:text-rose";
const chipOn = "border-rose bg-rose-soft text-rose-dark";

/**
 * Компонент для выбора нескольких вариантов из списка + возможность добавить свой
 * Используется для языков, интересов, национальностей и т.д.
 */
export function TagInput({
  options,
  value,
  onChange,
  placeholder = "Введите и нажмите Enter",
  allowCustom = false,
  maxTags,
  otherId,
  otherValue,
  onOtherChange,
  addButtonText = "Добавить",
}: TagInputProps) {
  const [search, setSearch] = useState("");
  const [showInput, setShowInput] = useState(false);
  const [customInput, setCustomInput] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const customRef = useRef<HTMLInputElement>(null);

  // Автофокус при открытии поиска
  useEffect(() => {
    if (showInput && customRef.current) {
      customRef.current.focus();
    }
  }, [showInput]);

  // Фильтрация опций по поиску
  const filteredOptions = search
    ? options.filter((opt) =>
        opt.name.toLowerCase().includes(search.toLowerCase()) && !value.includes(opt.id)
      )
    : options.filter((opt) => !value.includes(opt.id));

  // Добавить/удалить опцию
  const toggle = (id: string) => {
    if (value.includes(id)) {
      onChange(value.filter((v) => v !== id));
    } else {
      if (maxTags && value.length >= maxTags) return;
      onChange([...value, id]);
    }
  };

  // Добавить кастомное значение
  const addCustom = () => {
    const trimmed = customInput.trim();
    if (!trimmed) return;
    
    // Проверяем, нет ли уже такого в опциях
    const existing = options.find((opt) =>
      opt.name.toLowerCase() === trimmed.toLowerCase()
    );
    
    if (existing) {
      // Если есть в опциях - выбираем его
      toggle(existing.id);
    } else if (allowCustom) {
      // Создаем новый ID для кастомного значения
      const customId = `custom_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      onChange([...value, customId]);
      // Можно добавить в options для отображения
    }
    
    setCustomInput("");
    setShowInput(false);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addCustom();
    } else if (e.key === "Escape") {
      setCustomInput("");
      setShowInput(false);
    }
  };

  // Выбранные теги
  const selectedOptions = value
    .map((id) => options.find((opt) => opt.id === id))
    .filter((opt): opt is TagOption => opt !== undefined);

  const hasOther = otherId && value.includes(otherId);

  return (
    <div className="space-y-3">
      {/* Поле поиска/фильтрации */}
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={placeholder}
          className={authInputClass}
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            className="absolute inset-y-0 right-3 flex items-center text-muted hover:text-navy"
          >
            <XIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Выбранные теги */}
      {selectedOptions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selectedOptions.map((opt) => (
            <span
              key={opt.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-rose bg-rose-soft px-3 py-1.5 text-sm font-semibold text-rose-dark"
            >
              <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} />
              {opt.name}
              <button
                type="button"
                onClick={() => toggle(opt.id)}
                className="ml-0.5 rounded-full p-0.5 hover:bg-rose/20"
                aria-label={`Удалить ${opt.name}`}
              >
                <XIcon className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Доступные опции для выбора */}
      {filteredOptions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {filteredOptions.map((opt) => (
            <label key={opt.id} className={`${chip} ${chipOff}`}>
              <input
                type="checkbox"
                checked={false}
                onChange={() => toggle(opt.id)}
                disabled={maxTags !== undefined && value.length >= maxTags && !value.includes(opt.id)}
                className="sr-only"
              />
              {opt.name}
            </label>
          ))}
        </div>
      )}

      {/* Поле "Другое" */}
      {hasOther && onOtherChange && (
        <div className="rounded-2xl bg-blush/50 p-4">
          <input
            type="text"
            value={otherValue || ""}
            onChange={(e) => onOtherChange(e.target.value)}
            placeholder="Укажите свой вариант"
            className={authInputClass}
            autoFocus
          />
          <p className="mt-1.5 text-xs text-muted">
            Введите и нажмите вне поля - система автоматически проверит, есть ли это в списке
          </p>
        </div>
      )}

      {/* Кнопка добавления кастомного значения */}
      {allowCustom && !showInput && (
        <button
          type="button"
          onClick={() => setShowInput(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-rose/40 px-4 py-2 text-sm font-semibold text-rose transition-colors hover:border-rose hover:bg-rose-soft"
        >
          <PlusIcon className="h-4 w-4" strokeWidth={2.5} />
          {addButtonText}
        </button>
      )}

      {/* Поле для добавления кастомного значения */}
      {allowCustom && showInput && (
        <div className="rounded-2xl border-2 border-rose/20 bg-blush/50 p-4">
          <input
            ref={customRef}
            type="text"
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Введите свой вариант"
            className={authInputClass}
          />
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={addCustom}
              disabled={!customInput.trim()}
              className="flex-1 rounded-full bg-rose-btn px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-rose-btn-hover disabled:opacity-50"
            >
              Добавить
            </button>
            <button
              type="button"
              onClick={() => {
                setCustomInput("");
                setShowInput(false);
              }}
              className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-muted hover:border-rose/40 hover:text-rose"
            >
              Отмена
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">
            Нажмите Enter или кнопку "Добавить"
          </p>
        </div>
      )}

      {maxTags && value.length >= maxTags && (
        <p className="text-xs font-semibold text-muted">
          Максимум {maxTags} вариантов
        </p>
      )}
    </div>
  );
}
