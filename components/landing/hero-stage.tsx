"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

/**
 * Передаёт положение курсора в CSS-переменные:
 *   --mx, --my ∈ [-1, 1] — для 3D-наклона и параллакса карточек
 *   --gx, --gy (px)     — для светового пятна за курсором
 * На тач-устройствах и при «уменьшить движение» ничего не делает.
 */
export function HeroStage({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!window.matchMedia("(pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width;
        const y = (e.clientY - r.top) / r.height;
        el.style.setProperty("--mx", (x * 2 - 1).toFixed(3));
        el.style.setProperty("--my", (y * 2 - 1).toFixed(3));
        el.style.setProperty("--gx", `${Math.round(e.clientX - r.left)}px`);
        el.style.setProperty("--gy", `${Math.round(e.clientY - r.top)}px`);
      });
    };
    const onLeave = () => {
      el.style.setProperty("--mx", "0");
      el.style.setProperty("--my", "0");
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div
      ref={ref}
      className={className}
      style={{ "--mx": 0, "--my": 0, "--gx": "70%", "--gy": "35%" } as CSSProperties}
    >
      {children}
    </div>
  );
}

