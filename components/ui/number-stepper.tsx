"use client";

import { authInputClass } from "@/components/auth/form-kit";

type NumberStepperProps = {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  id?: string;
};

/**
 * Числовое поле с кнопками +/- для удобного ввода
 * Используется для количества детей, возраста и т.д.
 */
export function NumberStepper({
  value,
  onChange,
  min = 0,
  max = 20,
  step = 1,
  label,
  id,
}: NumberStepperProps) {
  const decrease = () => {
    const newValue = value - step;
    if (newValue >= min) onChange(newValue);
  };

  const increase = () => {
    const newValue = value + step;
    if (newValue <= max) onChange(newValue);
  };

  const handleInputChange = (inputValue: string) => {
    const num = parseInt(inputValue, 10);
    if (!isNaN(num) && num >= min && num <= max) {
      onChange(num);
    } else if (inputValue === "") {
      onChange(min);
    }
  };

  return (
    <div className="inline-flex items-stretch overflow-hidden rounded-2xl border border-line bg-white">
      <button
        type="button"
        onClick={decrease}
        disabled={value <= min}
        className="px-4 py-3 font-bold text-rose transition-colors hover:bg-blush disabled:cursor-not-allowed disabled:text-muted disabled:opacity-50"
        aria-label="Уменьшить"
      >
        <svg
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2.5}
            d="M20 12H4"
          />
        </svg>
      </button>

      <input
        id={id}
        type="number"
        value={value}
        onChange={(e) => handleInputChange(e.target.value)}
        min={min}
        max={max}
        step={step}
        aria-label={label}
        className="w-20 border-x border-line bg-white px-3 py-3 text-center font-semibold text-navy outline-none focus:bg-blush/30"
      />

      <button
        type="button"
        onClick={increase}
        disabled={value >= max}
        className="px-4 py-3 font-bold text-rose transition-colors hover:bg-blush disabled:cursor-not-allowed disabled:text-muted disabled:opacity-50"
        aria-label="Увеличить"
      >
        <svg
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2.5}
            d="M12 4v16m8-8H4"
          />
        </svg>
      </button>
    </div>
  );
}
