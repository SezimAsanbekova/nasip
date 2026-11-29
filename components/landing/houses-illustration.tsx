import type { CSSProperties } from "react";

/**
 * Иллюстрация первого экрана: два деревянных домика, которые вместе
 * образуют сердце, на столе среди белых цветов.
 * Домики «съезжаются» при загрузке, цветы покачиваются.
 * Чтобы заменить на фото — см. HERO_PHOTO в hero.tsx.
 */

type Daisy = { x: number; y: number; r: number; tilt?: number };

function DaisyFlower({ x, y, r, tilt = 0 }: Daisy) {
  const petals = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <g transform={`translate(${x} ${y}) rotate(${tilt})`}>
      {petals.map((a) => (
        <ellipse
          key={a}
          cx="0"
          cy={-r * 0.58}
          rx={r * 0.26}
          ry={r * 0.55}
          transform={`rotate(${a})`}
          fill="#ffffff"
          stroke="#f1e4ea"
          strokeWidth="0.6"
        />
      ))}
      <circle r={r * 0.3} fill="#f5c84c" />
      <circle r={r * 0.17} fill="#e3a93a" />
    </g>
  );
}

function Cluster({
  stems,
  flowers,
  className,
  style,
  blur,
}: {
  stems: string[];
  flowers: Daisy[];
  className?: string;
  style?: CSSProperties;
  blur?: string;
}) {
  return (
    <g className={className} style={style} filter={blur}>
      {stems.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="#9db58b" strokeWidth="2.2" strokeLinecap="round" />
      ))}
      {flowers.map((f, i) => (
        <DaisyFlower key={i} {...f} />
      ))}
    </g>
  );
}

const HEART =
  "M332 394C300 372 272 352 272 324C272 305 287 292 304 292C317 292 327 300 332 311C337 300 347 292 360 292C377 292 392 305 392 324C392 352 364 372 332 394Z";
const LEFT_HOUSE = "M150 270L241 180L331 270V450H150Z";
const RIGHT_HOUSE = "M333 270L423 180L514 270V450H333Z";

function House({ d, side, p }: { d: string; side: "left" | "right"; p: string }) {
  return (
    <g
      className={`svg-anim ${side === "left" ? "animate-house-left" : "animate-house-right"}`}
      style={{ animationDelay: "250ms" }}
    >
      {/* Толщина доски */}
      <path d={d} transform="translate(7 7)" fill={`url(#${p}wood-side)`} mask={`url(#${p}heart-cut)`} />
      <g mask={`url(#${p}heart-cut)`}>
        <path d={d} fill={`url(#${p}wood)`} />
        <path d={d} fill="#000" filter={`url(#${p}grain)`} opacity="0.55" />
        <path d={d} fill={`url(#${p}wood-light)`} />
        <path d={d} fill="none" stroke="#fff4e6" strokeOpacity="0.6" strokeWidth="1.5" />
      </g>
    </g>
  );
}

export function HousesIllustration({ className = "", idPrefix }: { className?: string; idPrefix: string }) {
  const p = `${idPrefix}-`;
  return (
    <svg viewBox="0 0 640 560" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={`${p}wood`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f3dcc0" />
          <stop offset="0.55" stopColor="#e6c19b" />
          <stop offset="1" stopColor="#d6a87b" />
        </linearGradient>
        <linearGradient id={`${p}wood-light`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="0.6" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${p}wood-side`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c99a6d" />
          <stop offset="1" stopColor="#a87650" />
        </linearGradient>
        <linearGradient id={`${p}table`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f7ece4" />
          <stop offset="1" stopColor="#ead7c8" />
        </linearGradient>
        <radialGradient id={`${p}heart-glow`}>
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#ffd3e4" />
          <stop offset="1" stopColor="#ffd3e4" stopOpacity="0" />
        </radialGradient>

        {/* Текстура дерева: вытянутый шум, окрашенный в коричневый, только внутри фигуры */}
        <filter id={`${p}grain`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.008 0.18" numOctaves="3" seed="11" />
          <feColorMatrix type="matrix" values="0 0 0 0 0.55  0 0 0 0 0.34  0 0 0 0 0.18  0 0 0 1.4 -0.55" />
          <feComposite in2="SourceGraphic" operator="in" />
        </filter>
        <filter id={`${p}blur-soft`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3.5" />
        </filter>
        <filter id={`${p}blur-deep`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="9" />
        </filter>

        <mask id={`${p}heart-cut`} maskUnits="userSpaceOnUse" x="0" y="0" width="640" height="560">
          <rect width="640" height="560" fill="#fff" />
          <path d={HEART} fill="#000" />
        </mask>
      </defs>

      {/* Боке */}
      <g filter={`url(#${p}blur-deep)`} opacity="0.8">
        <circle cx="470" cy="70" r="46" fill="#fff" />
        <circle cx="600" cy="170" r="34" fill="#fff" />
        <circle cx="390" cy="40" r="26" fill="#ffe3ee" />
        <circle cx="560" cy="300" r="30" fill="#fff" />
      </g>

      {/* Дальние цветы (размыты) */}
      <Cluster
        className="svg-anim-bottom animate-sway-slow"
        blur={`url(#${p}blur-soft)`}
        stems={["M610 330C590 250 560 190 520 120", "M610 330C600 260 600 190 610 90", "M610 330C620 270 640 210 650 150"]}
        flowers={[
          { x: 520, y: 118, r: 17 },
          { x: 556, y: 150, r: 14 },
          { x: 610, y: 88, r: 19 },
          { x: 585, y: 200, r: 13 },
          { x: 650, y: 150, r: 16 },
          { x: 540, y: 222, r: 12 },
          { x: 470, y: 160, r: 11 },
          { x: 628, y: 250, r: 14 },
        ]}
      />

      {/* Стол */}
      <path d="M0 438C160 430 480 430 640 438V560H0Z" fill={`url(#${p}table)`} />

      {/* Тень от домиков */}
      <ellipse cx="335" cy="456" rx="200" ry="16" fill="#8a5a3a" opacity="0.22" filter={`url(#${p}blur-soft)`} />

      {/* Свет в сердце */}
      <path d={HEART} fill={`url(#${p}heart-glow)`} className="svg-anim animate-glow" transform="translate(0 0)" />

      <g className="svg-anim-bottom animate-breathe" style={{ animationDelay: "1.8s" }}>
        <House d={LEFT_HOUSE} side="left" p={p} />
        <House d={RIGHT_HOUSE} side="right" p={p} />
      </g>

      {/* Ближние цветы */}
      <Cluster
        className="svg-anim-bottom animate-sway"
        stems={["M600 560C590 500 575 450 560 400", "M600 560C605 500 615 450 625 395", "M600 560C580 520 545 490 520 470", "M600 560C620 520 640 490 660 470"]}
        flowers={[
          { x: 560, y: 398, r: 21, tilt: 10 },
          { x: 625, y: 392, r: 24 },
          { x: 520, y: 468, r: 18, tilt: -12 },
          { x: 588, y: 440, r: 16 },
          { x: 655, y: 462, r: 19 },
          { x: 548, y: 512, r: 15 },
        ]}
      />
      <Cluster
        className="svg-anim-bottom animate-sway-slow"
        style={{ animationDelay: "-2s" }}
        stems={["M70 560C80 520 95 495 110 470", "M70 560C60 525 45 500 30 485"]}
        flowers={[
          { x: 110, y: 468, r: 15 },
          { x: 30, y: 483, r: 13 },
          { x: 75, y: 505, r: 11 },
        ]}
      />
    </svg>
  );
}
