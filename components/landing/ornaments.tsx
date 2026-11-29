import type { CSSProperties, SVGProps } from "react";

/**
 * Тюндюк — венец юрты: символ дома, семьи и неба над ними.
 * pathLength=1 позволяет «рисовать» его линией (.draw-on-reveal).
 */
export function Tunduk({ strokeWidth = 1.6, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" aria-hidden="true" {...props}>
      <circle cx="24" cy="24" r="20" pathLength={1} />
      <path d="M18 4.9Q14 24 18 43.1M24 4v40M30 4.9Q34 24 30 43.1" pathLength={1} />
      <path d="M4.9 18Q24 14 43.1 18M4 24h40M4.9 30Q24 34 43.1 30" pathLength={1} />
    </svg>
  );
}

/** Кочкор мүйүз (бараньи рога) — самый узнаваемый мотив ширдака. */
export function RamHorn(props: SVGProps<SVGSVGElement>) {
  const horn =
    "M0 10C0 3 -4 -2 -9 -2C-13 -2 -15 1 -15 4C-15 7 -13 9 -10.5 9C-8.5 9 -7 7.5 -7 5.5C-7 4 -8 3 -9.5 3";
  return (
    <svg viewBox="-18 -6 36 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d={horn} pathLength={1} />
      <path d={horn} transform="scale(-1 1)" pathLength={1} />
      <path d="M0 10v3" pathLength={1} />
    </svg>
  );
}

/** Разделитель секций: линия — рога — линия. Рога «рисуются» при появлении. */
export function OrnamentDivider({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center justify-center gap-4 text-rose ${className}`} aria-hidden="true">
      <span className="h-px w-16 bg-linear-to-r from-transparent to-rose/60" />
      <RamHorn className="draw-on-reveal h-5 w-9" />
      <span className="h-px w-16 bg-linear-to-l from-transparent to-rose/60" />
    </div>
  );
}

/** Четырёхлучевая звёздочка для мерцания. */
export function Sparkle({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" className={className} style={style} fill="currentColor" aria-hidden="true">
      <path d="M12 0c.6 6.2 5.8 11.4 12 12-6.2.6-11.4 5.8-12 12-.6-6.2-5.8-11.4-12-12C6.2 11.4 11.4 6.2 12 0Z" />
    </svg>
  );
}

/**
 * Фоновый узор-решётка из ромбов (как стёжка ширдака).
 * id обязателен и должен быть уникален на странице.
 */
export function LatticePattern({ id, className = "" }: { id: string; className?: string }) {
  return (
    <svg className={`pointer-events-none absolute inset-0 h-full w-full ${className}`} aria-hidden="true">
      <defs>
        <pattern id={id} width="48" height="48" patternUnits="userSpaceOnUse">
          <path d="M24 2 46 24 24 46 2 24Z" fill="none" stroke="currentColor" strokeWidth="0.8" />
          <path d="M24 16 32 24 24 32 16 24Z" fill="none" stroke="currentColor" strokeWidth="0.8" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/**
 * Всплывающие сердечки — фон для ярких блоков. Позиции фиксированы
 * (одинаковы на сервере и клиенте). Контейнер-родитель: relative + overflow-hidden.
 */
const HEARTS = [
  { left: 6, size: 14, delay: 0, dur: 9 },
  { left: 18, size: 22, delay: 3.2, dur: 11 },
  { left: 31, size: 12, delay: 6.1, dur: 8 },
  { left: 47, size: 18, delay: 1.6, dur: 10 },
  { left: 60, size: 10, delay: 4.8, dur: 9 },
  { left: 72, size: 24, delay: 7.4, dur: 12 },
  { left: 84, size: 14, delay: 2.4, dur: 9.5 },
  { left: 94, size: 18, delay: 5.6, dur: 10.5 },
];

export function FloatingHearts({ className = "text-rose-light" }: { className?: string }) {
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
      {HEARTS.map((h, i) => (
        <svg
          key={i}
          viewBox="0 0 24 24"
          className="absolute -bottom-8 animate-rise"
          style={{ left: `${h.left}%`, width: h.size, height: h.size, animationDelay: `${h.delay}s`, animationDuration: `${h.dur}s` }}
          fill="currentColor"
        >
          <path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4Z" />
        </svg>
      ))}
    </div>
  );
}
