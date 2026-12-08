/**
 * Фоны переписки (выбирает каждый участник для себя). Только CSS — без картинок-файлов:
 * градиенты и узоры из встроенного SVG. Ключи хранятся в chat_participants.wallpaper.
 */

const svg = (body: string, size: number) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 ${size} ${size}'>${body}</svg>`)}")`;

/** Восьмиконечная звезда — мотив исламского орнамента */
const GEO = svg(
  `<g fill='none' stroke='%COLOR%' stroke-width='1.1' opacity='0.3'><path d='M30 6l7 17 17 7-17 7-7 17-7-17-17-7 17-7z'/><path d='M30 14l16 16-16 16-16-16z'/><circle cx='30' cy='30' r='4'/></g>`,
  60,
);
const HEARTS = svg(
  `<g fill='%COLOR%' opacity='0.25'><path d='M14 22s-7-4.3-8.6-8.8C4.3 9.9 6.4 7 9.5 7c1.9 0 3.4 1 4.5 2.6C15.1 8 16.6 7 18.5 7c3.1 0 5.2 2.9 4.1 6.2C21 17.7 14 22 14 22Z' transform='scale(0.7)'/><path d='M14 22s-7-4.3-8.6-8.8C4.3 9.9 6.4 7 9.5 7c1.9 0 3.4 1 4.5 2.6C15.1 8 16.6 7 18.5 7c3.1 0 5.2 2.9 4.1 6.2C21 17.7 14 22 14 22Z' transform='translate(34 30) scale(0.5)'/></g>`,
  56,
);
const FLOWERS = svg(
  `<g opacity='0.32'><g fill='%COLOR%'><circle cx='14' cy='10' r='4'/><circle cx='18' cy='14' r='4'/><circle cx='14' cy='18' r='4'/><circle cx='10' cy='14' r='4'/></g><circle cx='14' cy='14' r='2.4' fill='%CORE%'/><g fill='%COLOR%' transform='translate(30 30) scale(0.7)'><circle cx='14' cy='10' r='4'/><circle cx='18' cy='14' r='4'/><circle cx='14' cy='18' r='4'/><circle cx='10' cy='14' r='4'/></g></g>`,
  56,
);
const STARS = svg(
  `<g fill='white'><circle cx='8' cy='12' r='1' opacity='0.8'/><circle cx='40' cy='6' r='0.7' opacity='0.6'/><circle cx='26' cy='30' r='1.2' opacity='0.9'/><circle cx='50' cy='44' r='0.8' opacity='0.7'/><circle cx='14' cy='50' r='0.6' opacity='0.5'/></g>`,
  60,
);

const color = (pattern: string, c: string, core = "#ffffff") => pattern.replaceAll("%25COLOR%25", encodeURIComponent(c)).replaceAll("%25CORE%25", encodeURIComponent(core));

export const WALLPAPERS = {
  default: { background: "linear-gradient(180deg, var(--color-cream), var(--color-blush))" },
  rose: { background: "linear-gradient(160deg, #fff1f6 0%, #fde2ec 100%)" },
  sky: { background: "linear-gradient(160deg, #f0f8fd 0%, #dceffa 100%)" },
  mint: { background: "linear-gradient(160deg, #f1fbf6 0%, #d9f3e6 100%)" },
  lavender: { background: "linear-gradient(160deg, #f6f2fd 0%, #e7defa 100%)" },
  sand: { background: "linear-gradient(160deg, #fdf8f0 0%, #f3e6d1 100%)" },
  ornament: { background: `${color(GEO, "#c9976a")} center / 84px, linear-gradient(160deg, #fdf8f0, #f5ead9)` },
  hearts: { background: `${color(HEARTS, "#ec6a9c")} center / 56px, linear-gradient(160deg, #fff5f9, #fde4ee)` },
  flowers: { background: `${color(FLOWERS, "#9cc9a8", "#f5c84c")} center / 56px, linear-gradient(160deg, #f6fbf7, #e3f2e8)` },
  night: { background: `${STARS} center / 60px, radial-gradient(ellipse at top, #3b3470 0%, #1f1b3d 70%)` },
} as const satisfies Record<string, { background: string }>;

export type WallpaperKey = keyof typeof WALLPAPERS;
export const WALLPAPER_KEYS = Object.keys(WALLPAPERS) as WallpaperKey[];
export const isWallpaper = (v: unknown): v is WallpaperKey => typeof v === "string" && v in WALLPAPERS;
/** Тёмный фон — подписи дат и «печатает…» делаем светлыми */
export const DARK_WALLPAPERS: readonly WallpaperKey[] = ["night"];
