import type { CSSProperties } from "react";

/**
 * Иллюстрация первого экрана: два деревянных домика, которые вместе
 * образуют сердце, на столе среди белых цветов.
 * Домики «съезжаются» при загрузке, затем распахиваются как двери — за ними тёплый свет,
 * вылетают белые птицы; потом двери закрываются (повтор раз в 10 с). Цветы покачиваются.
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
      {/* Домик — створка двери: распахивается наружу на внешней петле */}
      <g className={side === "left" ? "door-left" : "door-right"}>
        {/* Толщина доски */}
        <path d={d} transform="translate(7 7)" fill={`url(#${p}wood-side)`} mask={`url(#${p}heart-cut)`} />
        <g mask={`url(#${p}heart-cut)`}>
          <path d={d} fill={`url(#${p}wood)`} />
          <path d={d} fill="#000" filter={`url(#${p}grain)`} opacity="0.55" />
          <path d={d} fill={`url(#${p}wood-light)`} />
          <path d={d} fill="none" stroke="#fff4e6" strokeOpacity="0.6" strokeWidth="1.5" />
        </g>
      </g>
    </g>
  );
}

const lerp = (a: number, b: number, t: number) => +(a + (b - a) * t).toFixed(1);

/** Одно перо: основание в (x, y), смотрит вверх, повёрнуто на угол a; с тонким стержнем по центру */
function Feather({ x, y, a, len, w, fill, edge }: { x: number; y: number; a: number; len: number; w: number; fill: string; edge: string }) {
  const d = `M${-w / 2} 0C${-w * 0.55} ${-len * 0.45} ${-w * 0.42} ${-len * 0.86} ${w * 0.04} ${-len}C${w * 0.5} ${-len * 0.9} ${w * 0.56} ${-len * 0.45} ${w / 2} 0Z`;
  return (
    <g transform={`translate(${x} ${y}) rotate(${a})`}>
      <path d={d} fill={fill} stroke={edge} strokeWidth="1" />
      <path d={`M0 -2Q${w * 0.1} ${-len * 0.5} ${w * 0.04} ${-len * 0.9}`} fill="none" stroke={edge} strokeWidth="0.8" opacity="0.7" />
    </g>
  );
}

/**
 * Крыло голубки из настоящих перьев: маховые (кончик), второстепенные (задний край),
 * кроющие (у плеча). Плечо — в (0, 0), крыло поднято вверх и отведено назад (вправо).
 * far — дальнее крыло, оно в тени тела и потому темнее.
 */
function DoveWing({ p, far = false }: { p: string; far?: boolean }) {
  const fill = `url(#${p}${far ? "dove-feather-far" : "dove-feather"})`;
  const edge = far ? "#aebad0" : "#c5cfe0";
  const primaries = Array.from({ length: 8 }, (_, i) => {
    const t = i / 7;
    return { x: lerp(64, 34, t), y: lerp(-114, -80, t), a: lerp(36, 104, t), len: lerp(96, 62, t) };
  });
  const secondaries = Array.from({ length: 7 }, (_, i) => {
    const t = i / 6;
    return { x: lerp(30, 4, t), y: lerp(-78, -8, t), a: lerp(112, 146, t), len: lerp(58, 46, t) };
  });
  const coverts = Array.from({ length: 7 }, (_, i) => {
    const t = i / 6;
    return { x: lerp(46, 8, t), y: lerp(-100, -16, t), a: lerp(92, 128, t), len: lerp(34, 26, t) };
  });
  return (
    <g>
      {primaries.map((f, i) => <Feather key={`p${i}`} {...f} w={21} fill={fill} edge={edge} />)}
      {secondaries.map((f, i) => <Feather key={`s${i}`} {...f} w={23} fill={fill} edge={edge} />)}
      {coverts.map((f, i) => <Feather key={`c${i}`} {...f} w={18} fill={fill} edge={edge} />)}
      {/* Мелкие кроющие перья у плеча — мягкий «пух», прячет основания перьев */}
      <path d="M-10 6C-8 -30 10 -70 32 -90C46 -104 60 -116 70 -120C72 -106 62 -94 52 -80C42 -60 34 -34 22 -10C14 4 2 12 -10 6Z" fill={`url(#${p}${far ? "dove-feather-far" : "dove-body"})`} stroke={edge} strokeWidth="1" />
      <path d="M-2 0C6 -30 20 -62 40 -88" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" opacity={far ? 0.2 : 0.55} />
    </g>
  );
}

/**
 * Белая голубка в полёте (смотрит влево), объёмная: тело освещено сверху, снизу тень,
 * перья по отдельности. Крылья машут «в глубину» — поднимаются над спиной и уходят под тело.
 * withBranch — оливковая веточка в клюве. Нарисована вокруг (0, 0), размах ≈ 260.
 */
function Dove({ p, withBranch = false, flap = "0.7s" }: { p: string; withBranch?: boolean; flap?: string }) {
  const spline = { calcMode: "spline", keyTimes: "0;0.45;1", keySplines: "0.45 0 0.55 1;0.45 0 0.55 1" } as const;
  const edge = "#c5cfe0";
  const tail = Array.from({ length: 6 }, (_, i) => ({ x: 60, y: lerp(-2, 8, i / 5), a: lerp(76, 112, i / 5), len: lerp(66, 74, Math.sin((i / 5) * Math.PI)) }));
  return (
    <g>
      {/* Тело чуть подпрыгивает в такт взмахам */}
      <animateTransform attributeName="transform" type="translate" values="0 -4;0 6;0 -4" dur={flap} repeatCount="indefinite" {...spline} />
      {/* Дальнее крыло (в тени, за телом) */}
      <g transform="translate(-4 -30) scale(0.86)">
        <g>
          <animateTransform attributeName="transform" type="scale" values="1 1;0.92 -0.3;1 1" dur={flap} repeatCount="indefinite" {...spline} />
          <DoveWing p={p} far />
        </g>
      </g>
      {/* Хвост веером */}
      {tail.map((f, i) => <Feather key={i} {...f} w={20} fill={`url(#${p}dove-feather)`} edge={edge} />)}
      {/* Тело и голова — свет сверху слева, тень на брюшке */}
      <path d="M-70 -30C-50 -38 -20 -32 10 -24C40 -16 60 -8 74 -2C72 8 60 16 40 22C10 32 -30 32 -56 20C-76 10 -88 -4 -86 -16Z" fill={`url(#${p}dove-body)`} stroke={edge} strokeWidth="1" />
      <path d="M-58 18C-30 31 10 31 40 21C30 16 0 21 -30 15C-44 11 -52 9 -58 18Z" fill="#c3cde0" opacity="0.55" />
      <circle cx="-76" cy="-20" r="16" fill={`url(#${p}dove-body)`} stroke={edge} strokeWidth="1" />
      <ellipse cx="-18" cy="-22" rx="40" ry="6" fill="#fff" opacity="0.85" transform="rotate(10 -18 -22)" />
      <ellipse cx="-80" cy="-29" rx="8" ry="3.5" fill="#fff" opacity="0.9" transform="rotate(-20 -80 -29)" />
      {/* Лапки поджаты */}
      <path d="M-6 28l4 8M2 28l3 8" stroke="#e7999b" strokeWidth="2.4" strokeLinecap="round" />
      {/* Клюв с восковицей и глаз с бликом */}
      <path d="M-89 -23Q-98 -21 -105 -16Q-97 -14 -89 -15Z" fill="#d98f93" />
      <ellipse cx="-89" cy="-21" rx="3.6" ry="2.4" fill="#fbf7f4" />
      <circle cx="-80" cy="-23" r="4.4" fill="#dfe5ee" />
      <circle cx="-80" cy="-23" r="3.2" fill="#2b2133" />
      <circle cx="-79" cy="-24.2" r="1.1" fill="#fff" />
      {/* Оливковая веточка в клюве */}
      {withBranch ? (
        <g transform="translate(4 -18)">
          <path d="M-106 2C-112 18 -120 32 -134 46C-142 54 -150 58 -160 62" fill="none" stroke="#7a5a3a" strokeWidth="2.6" strokeLinecap="round" />
          {[
            [-112, 14, -40],
            [-122, 28, 30],
            [-128, 38, -55],
            [-140, 48, 20],
            [-148, 56, -35],
            [-158, 60, 40],
          ].map(([x, y, r], k) => (
            <g key={k} transform={`translate(${x} ${y}) rotate(${r})`}>
              <path d="M-12 0Q0 -6.5 12 0Q0 6.5 -12 0Z" fill={k % 2 ? "#6a9f4a" : "#86bd5c"} />
              <path d="M-11 0H10" stroke="#55823a" strokeWidth="0.7" opacity="0.7" />
            </g>
          ))}
          <circle cx="-131" cy="46" r="3.6" fill="#4f7a33" />
          <circle cx="-152" cy="64" r="3.2" fill="#4f7a33" />
        </g>
      ) : null}
      {/* Ближнее крыло: вверх — над спиной, вниз — под телом (видна нижняя сторона) */}
      <g transform="translate(-22 -24)">
        <g>
          <animateTransform attributeName="transform" type="scale" values="1 1;0.9 -0.72;1 1" dur={flap} repeatCount="indefinite" {...spline} />
          <DoveWing p={p} />
        </g>
      </g>
    </g>
  );
}

/** Звёздочка-искра (4 луча) */
const SPARK = "M0 -7C1 -2 2 -1 7 0C2 1 1 2 0 7C-1 2 -2 1 -7 0C-2 -1 -1 -2 0 -7Z";

/** Фонарик на шнурке — светится и покачивается */
function Lantern({ x, y, p, delay }: { x: number; y: number; p: string; delay: string }) {
  return (
    <g className="lantern-swing" style={{ animationDelay: delay }}>
      <line x1={x} y1={y - 40} x2={x} y2={y - 14} stroke="#c9a15a" strokeWidth="1.6" />
      <circle cx={x} cy={y + 8} r="34" fill={`url(#${p}lantern-glow)`} />
      <path d={`M${x - 7} ${y - 14}H${x + 7}L${x + 9} ${y - 8}H${x - 9}Z`} fill="#c9a15a" />
      <path d={`M${x - 11} ${y - 8}H${x + 11}L${x + 14} ${y + 6}L${x + 11} ${y + 22}H${x - 11}L${x - 14} ${y + 6}Z`} fill={`url(#${p}lantern-body)`} stroke="#c9a15a" strokeWidth="1.4" />
      <path d={`M${x} ${y - 8}V${y + 22}M${x - 13} ${y + 6}H${x + 13}`} stroke="#e7c27a" strokeWidth="0.9" opacity="0.8" />
      <path d={`M${x - 9} ${y + 22}H${x + 9}L${x + 6} ${y + 28}H${x - 6}Z`} fill="#c9a15a" />
      <circle cx={x} cy={y + 32} r="1.8" fill="#c9a15a" />
    </g>
  );
}

/**
 * Что видно, когда двери распахнуты: сумеречное небо с полумесяцем и звёздами,
 * золотые фонарики, сплетённые кольца никаха, поднимающиеся сердечки и искры.
 */
function DoorwayScene({ p, phrases }: { p: string; phrases: DoorPhrase[] }) {
  const stars = [
    { x: 182, y: 262, d: "0s", s: 0.8 },
    { x: 262, y: 238, d: "-1.2s", s: 0.6 },
    { x: 300, y: 252, d: "-0.6s", s: 0.7 },
    { x: 366, y: 258, d: "-2s", s: 0.6 },
    { x: 470, y: 262, d: "-0.3s", s: 0.9 },
    { x: 486, y: 282, d: "-1.6s", s: 0.55 },
    { x: 214, y: 282, d: "-2.4s", s: 0.5 },
  ];
  const rising = [
    { x: 312, d: "0s", heart: true },
    { x: 352, d: "-1.3s", heart: false },
    { x: 296, d: "-2.1s", heart: false },
    { x: 366, d: "-0.7s", heart: true },
    { x: 334, d: "-2.8s", heart: false },
  ];
  return (
    <g className="door-light" clipPath={`url(#${p}rooms)`}>
      {/* Небо */}
      <rect x="150" y="180" width="364" height="270" fill={`url(#${p}dusk)`} />
      {/* Мягкие лучи из центра */}
      <g className="rays-spin" opacity="0.55">
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d="M332 380L322 180H342Z" fill="#fff" opacity="0.35" transform={`rotate(${i * 30} 332 380)`} />
        ))}
      </g>
      {/* Полумесяц — в правом домике, чтобы его не закрывала открытая створка */}
      <g transform="translate(240 40)">
        <circle cx="206" cy="232" r="30" fill="#fff6dc" opacity="0.35" filter={`url(#${p}blur-soft)`} />
        <path d="M214 214A19 19 0 1 0 214 250A15 15 0 1 1 214 214Z" fill="#fff3cf" />
      </g>
      {/* Звёзды */}
      {stars.map((st, i) => (
        <path key={i} d={SPARK} fill="#fff" transform={`translate(${st.x} ${st.y}) scale(${st.s})`} className="twinkle-star" style={{ animationDelay: st.d }} />
      ))}
      {/* Фонарики */}
      <Lantern x={398} y={246} p={p} delay="0s" />
      <Lantern x={262} y={262} p={p} delay="-1.4s" />
      {/* Свет на полу */}
      <ellipse cx="332" cy="446" rx="150" ry="26" fill="#ffe8c7" opacity="0.8" filter={`url(#${p}blur-soft)`} />
      {/* Кольца никаха */}
      <g className="rings-float">
        <circle cx="332" cy="372" r="46" fill={`url(#${p}lantern-glow)`} />
        <circle cx="319" cy="376" r="17" fill="none" stroke={`url(#${p}gold)`} strokeWidth="5" />
        <circle cx="345" cy="376" r="17" fill="none" stroke={`url(#${p}gold)`} strokeWidth="5" />
        {/* «Переплетение»: кусочек левого кольца поверх правого */}
        <path d="M333 368A17 17 0 0 1 336 382" fill="none" stroke={`url(#${p}gold)`} strokeWidth="5" strokeLinecap="round" />
        <path d={SPARK} fill="#fff" transform="translate(352 362) scale(0.9)" className="twinkle-star" />
        <path d={SPARK} fill="#fff" transform="translate(312 386) scale(0.55)" className="twinkle-star" style={{ animationDelay: "-1s" }} />
      </g>
      {/* Надпись — при каждом открытии новая (3 фразы по кругу, по одной на открытие) */}
      {phrases.slice(0, 3).map((ph, i) => (
        <g key={i} className="door-phrase" style={{ animationDelay: `${1.6 + i * 10}s` }}>
          <rect x="196" y="298" width="272" height="50" rx="25" fill="#ffffff" opacity="0.72" />
          <text x="332" y="320" textAnchor="middle" fontSize="19" fontWeight="800" fill="#2d2858" style={{ fontFamily: "var(--font-manrope), system-ui, sans-serif" }}>
            {ph.title}
          </text>
          <text x="332" y="339" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#d9558b" style={{ fontFamily: "var(--font-inter), system-ui, sans-serif" }}>
            {ph.sub}
          </text>
        </g>
      ))}
      {/* Поднимающиеся сердечки и искры */}
      {rising.map((r, i) => (
        <g key={i} className="rise-up" style={{ animationDelay: r.d }}>
          {r.heart ? (
            <path d={`M${r.x} 352c-4-3-8-6-8-10 0-2.5 2-4.5 4.4-4.5 1.6 0 3 .9 3.6 2.2.6-1.3 2-2.2 3.6-2.2 2.4 0 4.4 2 4.4 4.5 0 4-4 7-8 10Z`} fill="#f7a8c8" />
          ) : (
            <path d={SPARK} fill="#fff7e0" transform={`translate(${r.x} 348) scale(0.5)`} />
          )}
        </g>
      ))}
    </g>
  );
}

export type DoorPhrase = { title: string; sub: string };

/** Кадр «крупно» — только домики, без пустого неба сверху (для телефона) */
export const HOUSES_CLOSE_UP = "90 140 484 340";

export function HousesIllustration({ className = "", idPrefix, phrases = [], viewBox = "0 0 640 560" }: { className?: string; idPrefix: string; phrases?: DoorPhrase[]; viewBox?: string }) {
  const p = `${idPrefix}-`;
  return (
    <svg viewBox={viewBox} className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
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
        {/* Голубка */}
        <radialGradient id={`${p}dove-body`} cx="0.38" cy="0.22" r="0.9">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.45" stopColor="#f7f9fc" />
          <stop offset="0.8" stopColor="#e2e8f2" />
          <stop offset="1" stopColor="#cdd6e6" />
        </radialGradient>
        <linearGradient id={`${p}dove-feather`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.55" stopColor="#f4f7fb" />
          <stop offset="1" stopColor="#d4dcea" />
        </linearGradient>
        <linearGradient id={`${p}dove-feather-far`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#e9edf5" />
          <stop offset="1" stopColor="#b9c5d9" />
        </linearGradient>
        {/* Сцена за дверями */}
        <linearGradient id={`${p}dusk`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b8a6ea" />
          <stop offset="0.45" stopColor="#f3b9d3" />
          <stop offset="0.8" stopColor="#ffd9c2" />
          <stop offset="1" stopColor="#fff0dc" />
        </linearGradient>
        <radialGradient id={`${p}lantern-glow`}>
          <stop offset="0" stopColor="#fff4c9" stopOpacity="0.95" />
          <stop offset="0.5" stopColor="#ffd98a" stopOpacity="0.35" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${p}lantern-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff6d8" />
          <stop offset="1" stopColor="#ffcf6e" />
        </linearGradient>
        <linearGradient id={`${p}gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fbe3a1" />
          <stop offset="0.5" stopColor="#d9a441" />
          <stop offset="1" stopColor="#f6d27a" />
        </linearGradient>
        <clipPath id={`${p}rooms`}>
          <path d={LEFT_HOUSE} />
          <path d={RIGHT_HOUSE} />
          {/* Щель между домиками — иначе надпись в середине обрезается */}
          <rect x="329" y="262" width="6" height="188" />
        </clipPath>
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
        {/* Тёплый свет за дверями — виден, когда они распахнуты */}
        <DoorwayScene p={p} phrases={phrases} />
        <House d={LEFT_HOUSE} side="left" p={p} />
        <House d={RIGHT_HOUSE} side="right" p={p} />
      </g>

      {/* Две белые голубки вылетают из распахнутых дверей (первая — с оливковой веточкой) */}
      <g aria-hidden="true">
        <g className="dove-fly-b">
          <Dove p={p} flap="0.62s" />
        </g>
        <g className="dove-fly-a">
          <Dove p={p} withBranch />
        </g>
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
