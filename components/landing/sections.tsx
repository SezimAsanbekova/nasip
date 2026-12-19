import Link from "next/link";
import type { ComponentType, CSSProperties, SVGProps } from "react";
import { htmlLang, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";
import type { CounterEntry, FaqEntry, StoryEntry } from "@/lib/landing/data";
import { Logo } from "./header";
import {
  ArrowRightIcon,
  BanIcon,
  CheckIcon,
  EyeOffIcon,
  FlagIcon,
  HeartIcon,
  HomeIcon,
  HourglassIcon,
  LockIcon,
  PlusIcon,
  RingsIcon,
  ShieldCheckIcon,
  SparkIcon,
} from "./icons";
import { animationDelay, revealDelay } from "./motion";
import { FloatingHearts } from "./ornaments";
import { SectionHeading } from "./section-heading";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const container = "mx-auto max-w-6xl px-5 sm:px-8";

// ---------------------------------------------------------------------------
// Как это работает
// ---------------------------------------------------------------------------
export function HowItWorks({ dict }: { dict: Dictionary["how"] }) {
  return (
    <section id="how" className="relative scroll-mt-20 overflow-hidden py-7 sm:py-12">
      <div className="pointer-events-none absolute top-20 -left-40 h-96 w-96 rounded-full bg-rose/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-40 bottom-0 h-96 w-96 rounded-full bg-rose/15 blur-3xl" />
      <div className={`relative ${container}`}>
        <SectionHeading eyebrow={dict.eyebrow} title={dict.title} />
        <ol data-reveal className="relative mt-5 grid gap-3 sm:mt-12 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
          {/* Линия прогресса заполняется при появлении */}
          <span className="absolute top-10 right-[12%] left-[12%] hidden h-1 rounded-full bg-line lg:block" aria-hidden="true">
            <span className="progress-line block h-full w-full rounded-full bg-brand" />
          </span>
          {dict.steps.map((step, i) => (
            <li
              key={step.title}
              className="group relative flex items-start gap-4 rounded-3xl bg-surface p-4 text-left shadow-[0_10px_40px_-15px_rgb(var(--shadow-tint)/0.3)] transition-all duration-500 hover:-translate-y-2 hover:shadow-[0_25px_60px_-15px_rgb(var(--shadow-tint)/0.45)] sm:block sm:p-7 sm:text-center"
            >
              <span className="spin-on-reveal relative flex h-14 w-14 shrink-0 items-center justify-center transition-transform duration-500 group-hover:scale-110 sm:mx-auto sm:-mt-14 sm:h-20 sm:w-20" style={{ "--i": i } as CSSProperties}>
                <span className="absolute inset-0 animate-spin rounded-full bg-[conic-gradient(from_0deg,#ec6a9c,#d9558b,#f7a8c8,#ec6a9c)] male:bg-[conic-gradient(from_0deg,#58a7d3,#3d8fbd,#a9d6ee,#58a7d3)]" style={animationDelay(i * -1000)} />
                <span className="absolute inset-1 rounded-full bg-surface" />
                <span className="text-brand relative font-display text-2xl font-bold sm:text-3xl">{i + 1}</span>
              </span>
              <span className="min-w-0 sm:block">
                <h3 className="font-display text-lg font-semibold text-navy sm:mt-5 sm:text-xl">{step.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted sm:mt-3">{step.text}</p>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Почему Nasip
// ---------------------------------------------------------------------------
const valueIcons: Icon[] = [RingsIcon, EyeOffIcon, HomeIcon, SparkIcon];
const valueGradients = [
  "from-rose to-rose",
  "from-rose-light to-rose-dark",
  "from-rose to-rose",
  "from-rose-light to-rose",
];

export function Values({ dict }: { dict: Dictionary["values"] }) {
  return (
    <section className="relative bg-blush py-7 sm:py-12">
      <div className={container}>
        <SectionHeading eyebrow={dict.eyebrow} title={dict.title} />
        <div className="mt-5 grid gap-3 sm:mt-8 sm:grid-cols-2 sm:gap-6">
          {dict.items.map((item, i) => {
            const IconCmp = valueIcons[i % valueIcons.length];
            return (
              <div
                key={item.title}
                data-reveal={i % 2 === 0 ? "left" : "right"}
                style={revealDelay(i, 120)}
                className="glow-border group rounded-[2rem] transition-transform duration-500 hover:-translate-y-2"
              >
                <article className="relative flex h-full items-start gap-4 overflow-hidden rounded-[calc(2rem-2px)] bg-surface p-4 sm:block sm:p-7">
                  <div
                    className={`pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full bg-linear-to-br ${valueGradients[i]} opacity-15 blur-2xl transition-all duration-700 group-hover:scale-150 group-hover:opacity-35`}
                  />
                  <span
                    className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br ${valueGradients[i]} text-white shadow-xl shadow-rose/30 transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-12 sm:h-16 sm:w-16`}
                  >
                    <IconCmp className="wiggle-on-hover h-6 w-6 sm:h-8 sm:w-8" strokeWidth={1.8} />
                  </span>
                  <span className="relative min-w-0 sm:block">
                    <h3 className="font-display text-lg leading-snug font-semibold text-navy sm:mt-5 sm:text-3xl">{item.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted sm:mt-3 sm:text-lg">{item.text}</p>
                  </span>
                </article>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Для семьи и вали
// ---------------------------------------------------------------------------
export function Family({ dict }: { dict: Dictionary["family"] }) {
  return (
    <section id="family" className="scroll-mt-20 px-3 py-4 sm:px-5">
      <div className="relative isolate mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-[linear-gradient(115deg,#fde7f0_0%,#fef2f6_45%,#fbe6ee_100%)] male:bg-[linear-gradient(115deg,#dff0fa_0%,#eef8fc_45%,#e2f3f4_100%)] px-5 py-7 sm:rounded-[2.75rem] sm:px-12 sm:py-12">
        <div className="pointer-events-none absolute -top-24 -right-24 -z-10 h-96 w-96 rounded-full bg-surface/80 blur-3xl" />
        <HeartIcon className="pointer-events-none absolute -right-16 -bottom-20 -z-10 h-96 w-96 animate-heartbeat text-rose/10" strokeWidth={1} />
        <FloatingHearts className="-z-10 text-rose/25" />

        <div className="grid items-center gap-6 sm:gap-10 lg:grid-cols-2">
          <div data-reveal="left">
            <p className="inline-flex items-center gap-2 rounded-full bg-surface px-4 py-2 text-xs font-bold tracking-[0.14em] text-rose uppercase shadow-sm">
              <HomeIcon className="h-4 w-4" strokeWidth={2.2} />
              {dict.eyebrow}
            </p>
            <h2 className="mt-4 text-[1.9rem] leading-[1.12] font-extrabold tracking-tight text-balance text-navy sm:mt-6 sm:text-5xl">
              {dict.title}
            </h2>
            <p className="mt-3 max-w-lg text-base leading-relaxed font-medium text-navy/75 sm:mt-6 sm:text-xl">{dict.text}</p>
          </div>

          <div data-reveal="right" style={revealDelay(2)} className="rounded-[2rem] bg-surface p-4 shadow-[0_25px_60px_-25px_rgb(var(--shadow-tint)/0.35)] sm:p-9">
            <ul className="space-y-2 sm:space-y-3">
              {dict.list.map((item, i) => (
                <li
                  key={item}
                  className="rise-on-reveal group flex items-center gap-3 rounded-2xl bg-blush p-3 transition-transform sm:gap-4 sm:p-4 duration-300 hover:translate-x-1.5"
                  style={{ "--i": i } as CSSProperties}
                >
                  <span className="wiggle-on-hover flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose text-white shadow-md shadow-rose/30 sm:h-10 sm:w-10">
                    <CheckIcon className="h-4 w-4 sm:h-5 sm:w-5" strokeWidth={3} />
                  </span>
                  <span className="text-[0.95rem] font-semibold text-navy sm:text-base">{item}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 flex items-center gap-2 border-t border-line pt-4 text-[0.95rem] font-semibold text-rose sm:mt-6 sm:pt-5 sm:text-base">
              <HeartIcon className="h-5 w-5 shrink-0" strokeWidth={2.2} />
              {dict.note}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Безопасность
// ---------------------------------------------------------------------------
const safetyIcons: Icon[] = [ShieldCheckIcon, EyeOffIcon, FlagIcon, BanIcon, LockIcon, HourglassIcon];

export function Safety({ dict }: { dict: Dictionary["safety"] }) {
  return (
    <section id="safety" className="scroll-mt-20 py-7 sm:py-12">
      <div className={container}>
        <SectionHeading eyebrow={dict.eyebrow} title={dict.title} />
        <div className="mt-5 grid grid-cols-2 gap-3 sm:mt-8 sm:gap-5 lg:grid-cols-3">
          {dict.items.map((item, i) => {
            const IconCmp = safetyIcons[i % safetyIcons.length];
            return (
              <div
                key={item.title}
                data-reveal="zoom"
                style={revealDelay(i, 90)}
                className="group relative overflow-hidden rounded-3xl border border-line bg-surface p-4 transition-all duration-500 hover:-translate-y-1.5 hover:border-transparent hover:shadow-[0_25px_50px_-15px_rgb(var(--shadow-tint)/0.4)] sm:p-7"
              >
                <div className="absolute inset-0 animate-gradient bg-brand opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
                <span className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-blush text-rose transition-all duration-500 group-hover:rotate-[-8deg] group-hover:bg-surface group-hover:text-rose sm:h-14 sm:w-14 sm:rounded-2xl">
                  <IconCmp className="wiggle-on-hover h-5 w-5 sm:h-7 sm:w-7" strokeWidth={1.8} />
                </span>
                <h3 className="relative mt-3 font-display text-[0.95rem] leading-snug font-semibold text-navy transition-colors duration-500 group-hover:text-white sm:mt-5 sm:text-xl">
                  {item.title}
                </h3>
                <p className="relative mt-1 text-xs leading-relaxed text-muted transition-colors duration-500 group-hover:text-white/90 sm:mt-2 sm:text-base">
                  {item.text}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Счётчики (только если включены и прошли порог — см. landing_counters_settings)
// ---------------------------------------------------------------------------
export function Counters({
  lang,
  dict,
  counters,
}: {
  lang: Locale;
  dict: Dictionary["counters"];
  counters: CounterEntry[];
}) {
  if (counters.length === 0) return null;
  const fmt = new Intl.NumberFormat(htmlLang[lang]);
  return (
    <section className="py-7 sm:py-10">
      <div className={container}>
        <h2 className="sr-only">{dict.title}</h2>
        <dl className="flex flex-wrap justify-center gap-x-20 gap-y-10 text-center">
          {counters.map((c, i) => (
            <div key={c.code} data-reveal="zoom" style={revealDelay(i)}>
              <dt className="sr-only">{dict.labels[c.code]}</dt>
              <dd className=" text-brand font-display text-6xl font-bold">{fmt.format(c.value)}</dd>
              <dd className="mt-2 font-medium text-muted">{dict.labels[c.code]}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Истории (только опубликованные с согласия обоих)
// ---------------------------------------------------------------------------
export function Stories({ dict, stories }: { dict: Dictionary["stories"]; stories: StoryEntry[] }) {
  if (stories.length === 0) return null;
  return (
    <section className="bg-blush py-7 sm:py-12">
      <div className={container}>
        <SectionHeading eyebrow={dict.eyebrow} title={dict.title} />
        <div className="mt-5 grid gap-4 sm:mt-8 sm:gap-6 md:grid-cols-3">
          {stories.map((s, i) => (
            <div key={s.id} data-reveal style={revealDelay(i)} className="glow-border rounded-[2rem]">
              <figure className="flex h-full flex-col rounded-[calc(2rem-2px)] bg-surface p-8">
                <span className="text-brand font-display text-6xl leading-none" aria-hidden="true">
                  «
                </span>
                <blockquote className="mt-2 flex-1 leading-relaxed text-ink/80">{s.text}</blockquote>
                <figcaption className="mt-6 border-t border-line pt-4">
                  <p className="font-display text-lg font-semibold text-navy">{s.title}</p>
                  <p className="mt-1 text-xs text-muted">
                    {s.isAnonymous ? dict.anonymous : null}
                    {s.marriageYear ? `${s.isAnonymous ? " · " : ""}${s.marriageYear}` : null}
                  </p>
                </figcaption>
              </figure>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// FAQ (из БД) — без JS, на <details>
// ---------------------------------------------------------------------------
export function Faq({ dict, items }: { dict: Dictionary["faq"]; items: FaqEntry[] }) {
  if (items.length === 0) return null;
  return (
    <section id="faq" className="scroll-mt-20 bg-blush py-7 sm:py-12">
      <div className="mx-auto max-w-3xl px-5 sm:px-8">
        <SectionHeading eyebrow={dict.eyebrow} title={dict.title} />
        <div className="mt-5 space-y-2.5 sm:mt-8 sm:space-y-3">
          {items.map((item, i) => (
            // Общее имя группы: браузер сам закрывает открытый вопрос, когда открывают другой
            <details
              key={item.id}
              name="faq"
              data-reveal
              style={revealDelay(i, 80)}
              className="group rounded-3xl border-2 border-transparent bg-surface px-5 shadow-[0_8px_30px_-12px_rgb(var(--shadow-tint)/0.25)] transition-all duration-300 open:border-rose/30 hover:border-rose/20"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-display text-base font-semibold text-navy sm:gap-6 sm:py-5 sm:text-lg">
                {item.question}
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blush text-rose transition-all duration-500 group-open:rotate-[135deg] sm:h-10 sm:w-10 group-open:bg-brand group-open:text-white">
                  <PlusIcon className="h-5 w-5" strokeWidth={2.4} />
                </span>
              </summary>
              <p className="pb-5 text-[0.95rem] leading-relaxed whitespace-pre-line text-muted sm:pb-6 sm:text-lg">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Финальный призыв
// ---------------------------------------------------------------------------
export function FinalCta({ lang, dict }: { lang: Locale; dict: Dictionary["finalCta"] }) {
  return (
    <section className="px-3 py-6 sm:px-5 sm:py-10">
      <div
        data-reveal="zoom"
        className="relative isolate mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-[linear-gradient(120deg,#e0558b_0%,#ec6a9c_50%,#f59bbf_100%)] male:bg-[linear-gradient(120deg,#3d8fbd_0%,#58a7d3_50%,#8fcbe6_100%)] px-5 py-8 text-center text-white shadow-[0_30px_70px_-30px_rgb(var(--shadow-tint)/0.55)] sm:rounded-[2.75rem] sm:px-12 sm:py-12"
      >
        <HeartIcon className="pointer-events-none absolute -top-16 -left-16 -z-10 h-72 w-72 animate-heartbeat text-white/10" strokeWidth={1} />
        <HeartIcon className="pointer-events-none absolute -right-10 -bottom-16 -z-10 h-56 w-56 text-white/10" strokeWidth={1} />
        <FloatingHearts className="-z-10 text-white/45" />
        <h2 className="mx-auto max-w-3xl text-[1.9rem] leading-[1.12] font-extrabold tracking-tight text-balance sm:text-5xl">
          {dict.title}
        </h2>
        <p className="mt-3 text-base font-medium text-white/90 sm:mt-5 sm:text-xl">{dict.text}</p>
        <Link
          href={`/${lang}/register`}
          className="group relative mt-6 inline-flex items-center gap-3 rounded-full bg-surface px-7 py-3.5 text-base font-bold sm:mt-8 sm:px-9 sm:py-4 sm:text-lg text-rose-btn-hover shadow-lg shadow-rose-btn/25 transition-transform duration-300 hover:-translate-y-1"
        >
          <span className="absolute inset-0 -z-10 animate-pulse-ring rounded-full bg-surface/60" />
          {dict.button}
          <ArrowRightIcon className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1.5" strokeWidth={2.4} />
        </Link>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Подвал
// ---------------------------------------------------------------------------
export function Footer({ lang, dict }: { lang: Locale; dict: Dictionary["footer"] }) {
  const links = [
    { href: `/${lang}/rules`, label: dict.links.rules },
    { href: `/${lang}/privacy`, label: dict.links.privacy },
    { href: `/${lang}/terms`, label: dict.links.terms },
    { href: `/${lang}/offer`, label: dict.links.offer },
    { href: `/${lang}/support`, label: dict.links.support },
  ];
  return (
    <footer className="relative border-t border-line bg-[linear-gradient(115deg,#fde7f0_0%,#fef2f6_45%,#fbe6ee_100%)] male:bg-[linear-gradient(115deg,#dff0fa_0%,#eef8fc_45%,#e2f3f4_100%)] pt-10 pb-8 text-muted">
      <div className={`flex flex-col gap-8 md:flex-row md:items-start md:justify-between ${container}`}>
        <div className="max-w-xs">
          <Logo lang={lang} />
          <p className="mt-3">{dict.tagline}</p>
        </div>
        <nav aria-label="Footer">
          <ul className="grid gap-3 font-medium text-navy/80 sm:grid-cols-2 sm:gap-x-12">
            {links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="transition-colors hover:text-rose">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <p className={`mt-8 border-t border-line pt-5 text-sm ${container}`}>{dict.rights}</p>
    </footer>
  );
}
