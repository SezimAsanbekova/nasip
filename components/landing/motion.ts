import type { CSSProperties } from "react";

/** Каскадная задержка для [data-reveal] и анимаций входа: revealDelay(i) → style */
export const revealDelay = (index: number, stepMs = 110): CSSProperties =>
  ({ "--reveal-delay": `${index * stepMs}ms` }) as CSSProperties;

/** Задержка для CSS-анимации (animate-fade-up и т.п.) */
export const animationDelay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

/**
 * Слой параллакса внутри <HeroStage>: depth — насколько сильно слой
 * наклоняется и смещается за курсором (переменные --mx/--my).
 */
export function parallax(depth: number): CSSProperties {
  return {
    transform: `perspective(1200px) rotateY(calc(var(--mx) * ${10 * depth}deg)) rotateX(calc(var(--my) * ${-8 * depth}deg)) translate3d(calc(var(--mx) * ${18 * depth}px), calc(var(--my) * ${18 * depth}px), 0)`,
    transition: "transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1)",
    transformStyle: "preserve-3d",
  };
}
