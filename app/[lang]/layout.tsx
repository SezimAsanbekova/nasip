import type { Metadata, Viewport } from "next";
import { Inter, Manrope } from "next/font/google";
import { notFound } from "next/navigation";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { hasLocale, htmlLang, locales, ogLocale } from "@/lib/i18n/config";
import "../globals.css";
import { PALETTE_SCRIPT } from "@/components/landing/palette-choice";
import { InlineScript } from "@/components/inline-script";
import { Pwa } from "@/components/pwa";

// cyrillic-ext обязателен: в нём кыргызские ң, ө, ү
const manrope = Manrope({
  subsets: ["cyrillic", "cyrillic-ext", "latin"],
  variable: "--font-manrope",
  display: "swap",
});

const inter = Inter({
  subsets: ["cyrillic", "cyrillic-ext", "latin"],
  variable: "--font-inter",
  display: "swap",
});

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export const viewport: Viewport = {
  themeColor: "#EC6A9C",
  width: "device-width",
  initialScale: 1,
  // Страница по ширине экрана и не масштабируется (iPhone приближает её при вводе — и она «ездит» вбок)
  maximumScale: 1,
  // Учитываем вырез экрана и нижнюю полосу iPhone
  viewportFit: "cover",
};

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);

  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
    applicationName: "Nasip",
    // Установка на iPhone: «На экран „Домой“» — открывается без адресной строки
    appleWebApp: { capable: true, title: "Nasip", statusBarStyle: "default" },
    formatDetection: { telephone: false },
    title: dict.meta.title,
    description: dict.meta.description,
    alternates: {
      canonical: `/${lang}`,
      languages: {
        ru: "/ru",
        ky: "/kg",
        "x-default": "/ru",
      },
    },
    openGraph: {
      type: "website",
      siteName: "Nasip",
      title: dict.meta.title,
      description: dict.meta.description,
      locale: ogLocale[lang],
      alternateLocale: locales.filter((l) => l !== lang).map((l) => ogLocale[l]),
      url: `/${lang}`,
    },
  };
}

export default async function LangLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <html lang={htmlLang[lang]} className={`${manrope.variable} ${inter.variable}`} data-scroll-behavior="smooth" suppressHydrationWarning>
      <body className="min-h-screen">
        {/* Цвет оформления (голубой / розовый) — до отрисовки страницы, без вспышки другого цвета */}
        <InlineScript html={PALETTE_SCRIPT} />
        {children}
        {/* Приложение (PWA): офлайн-главная, push; плашка «нет интернета» */}
        <Pwa offlineText={dict.pwa.offline} />
      </body>
    </html>
  );
}
