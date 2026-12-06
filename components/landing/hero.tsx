import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import type { Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import { primaryButton } from "./header";
import { HeroStage } from "./hero-stage";
import { HousesIllustration } from "./houses-illustration";
import { ArrowRightIcon, CrescentIcon, HeartIcon, LockIcon, PlayIcon } from "./icons";
import { animationDelay, parallax } from "./motion";
import { FloatingHearts } from "./ornaments";

/** Главная кнопка-призыв (малиновая, со стрелкой и бликом). */
export function CtaButton({ href, children, className = "" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={`group relative inline-flex items-center gap-3 overflow-hidden rounded-full px-9 py-4 text-lg font-bold ${primaryButton} ${className}`}
    >
      <span className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-shine bg-linear-to-r from-transparent via-white/50 to-transparent" />
      <span className="relative">{children}</span>
      <ArrowRightIcon className="relative h-5 w-5 transition-transform duration-300 group-hover:translate-x-1.5" strokeWidth={2.4} />
    </Link>
  );
}

const PETALS = [
  { left: "62%", delay: 0, size: 10 },
  { left: "78%", delay: 2600, size: 8 },
  { left: "90%", delay: 5200, size: 11 },
  { left: "70%", delay: 7000, size: 7 },
  { left: "96%", delay: 3800, size: 9 },
];

const FEATURE_ICONS = [CrescentIcon, LockIcon, HeartIcon];

export function Hero({ lang, dict }: { lang: Locale; dict: Dictionary["hero"] }) {
  return (
    <section className="px-3 pb-4 sm:px-5">
      <HeroStage className="relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-[linear-gradient(115deg,#fde7f0_0%,#fef2f6_42%,#fbe6ee_100%)] male:bg-[linear-gradient(115deg,#dff0fa_0%,#eef8fc_42%,#e2f3f4_100%)] sm:rounded-[2.75rem]">
        {/* Мягкие световые пятна */}
        <div className="pointer-events-none absolute -top-32 -left-24 h-96 w-96 rounded-full bg-surface/70 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-rose-soft blur-3xl" />

        {/* Иллюстрация (десктоп): плавно растворяется к тексту */}
        <div
          className="pointer-events-none absolute inset-y-0 right-0 hidden w-[60%] lg:block"
          style={{ maskImage: "linear-gradient(to right, transparent 0%, #000 22%)", WebkitMaskImage: "linear-gradient(to right, transparent 0%, #000 22%)" }}
        >
          <div className="h-full w-full" style={parallax(0.35)}>
            <HousesIllustration className="h-full w-full" idPrefix="hero-desktop" />
          </div>
        </div>

        <FloatingHearts className="text-rose-light/60" />

        {/* Падающие лепестки */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          {PETALS.map((p, i) => (
            <span
              key={i}
              className="absolute -top-6 animate-petal rounded-[60%_40%_60%_40%] bg-surface shadow-[0_2px_6px_rgb(var(--shadow-tint)/0.15)]"
              style={{ left: p.left, width: p.size, height: p.size * 1.4, animationDelay: `${p.delay}ms` }}
            />
          ))}
        </div>

        <div className="relative z-10 px-6 pt-12 sm:px-14 sm:pt-16 lg:pt-20">
          <div className="lg:w-[52%]">
            <h1 className="text-[2.5rem] leading-[1.1] font-extrabold tracking-tight text-balance text-navy sm:text-6xl lg:text-[4.1rem]">
              {dict.title.split(" ").map((word, i, all) => (
                <Fragment key={i}>
                  <span className="inline-block animate-word-in" style={animationDelay(100 + i * 110)}>
                    {word}
                  </span>
                  {i < all.length - 1 ? " " : null}
                </Fragment>
              ))}
              <HeartIcon
                className="ml-3 inline-block h-[0.78em] w-[0.78em] animate-heartbeat align-[-0.08em] text-rose"
                strokeWidth={2.6}
              />
            </h1>

            <p
              className="mt-6 max-w-lg animate-fade-up text-lg leading-relaxed font-medium text-navy/75 sm:text-xl"
              style={animationDelay(300)}
            >
              {dict.subtitle}
            </p>

            <div className="mt-8 flex animate-fade-up flex-wrap items-center gap-6" style={animationDelay(500)}>
              <CtaButton href={`/${lang}/register`}>{dict.primaryCta}</CtaButton>
              <a href="#how" className="group inline-flex items-center gap-3 font-bold text-navy">
                <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-surface text-rose shadow-lg shadow-rose/15 transition-transform duration-300 group-hover:scale-110">
                  <span className="absolute inset-0 animate-pulse-ring rounded-full bg-rose/20" />
                  <PlayIcon className="relative ml-0.5 h-5 w-5" />
                </span>
                <span className="transition-colors group-hover:text-rose">{dict.secondaryCta}</span>
              </a>
            </div>
          </div>

          {/* Иллюстрация (мобильная) */}
          <div
            className="-mx-6 mt-8 h-[330px] sm:-mx-14 sm:h-[420px] lg:hidden"
            style={{ maskImage: "linear-gradient(to bottom, transparent 0%, #000 18%)", WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, #000 18%)" }}
          >
            <HousesIllustration className="h-full w-full" idPrefix="hero-mobile" />
          </div>

          {/* Плашка преимуществ */}
          <ul
            className="relative mt-2 mb-6 grid animate-fade-up divide-y divide-line rounded-[1.75rem] bg-surface/90 px-3 py-1 shadow-[0_20px_50px_-20px_rgb(var(--shadow-tint)/0.3)] backdrop-blur-md sm:mb-10 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:py-2 lg:mt-16"
            style={animationDelay(800)}
          >
            {dict.features.map((f, i) => {
              const Icon = FEATURE_ICONS[i % FEATURE_ICONS.length];
              return (
                <li
                  key={f}
                  className="group flex animate-pop-in cursor-default items-center gap-4 px-5 py-4 sm:justify-center"
                  style={animationDelay(1000 + i * 150)}
                >
                  <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blush transition-colors duration-300 group-hover:bg-rose-soft">
                    <Icon className="wiggle-on-hover h-7 w-7 text-rose" strokeWidth={1.8} />
                  </span>
                  <span className="font-semibold text-navy">{f}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </HeroStage>
    </section>
  );
}
