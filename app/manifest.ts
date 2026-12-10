import type { MetadataRoute } from "next";

/**
 * PWA: сайт можно установить на телефон/компьютер как приложение (/manifest.webmanifest).
 * Иконки — из логотипа app/icon.svg (public/icons). Язык выбирает сам сайт по адресу «/».
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Nasip — знакомства для никаха",
    short_name: "Nasip",
    description: "Знакомства для никаха: анкеты, симпатии, переписка и видеозвонки — с участием семьи (вали).",
    lang: "ru",
    dir: "ltr",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait",
    background_color: "#FFF7FA",
    theme_color: "#EC6A9C",
    categories: ["lifestyle", "social"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/logo.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      { name: "Кандидаты", url: "/ru/cabinet/candidates", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Сообщения", url: "/ru/cabinet/chats", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Симпатии", url: "/ru/cabinet/likes", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
