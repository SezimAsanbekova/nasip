import { Sparkle } from "./ornaments";

export function SectionHeading({
  eyebrow,
  title,
  tone = "light",
}: {
  eyebrow: string;
  title: string;
  tone?: "light" | "dark";
}) {
  const dark = tone === "dark";
  return (
    <div data-reveal className="mx-auto max-w-3xl text-center">
      <p
        className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-[0.7rem] sm:px-4 sm:py-1.5 sm:text-xs font-bold tracking-[0.18em] uppercase ${
          dark ? "bg-white/15 text-white" : "bg-blush text-rose"
        }`}
      >
        <Sparkle className={`h-3 w-3 animate-twinkle ${dark ? "text-rose-soft" : "text-rose"}`} />
        {eyebrow}
      </p>
      <h2
        className={`mt-3 font-display text-[1.7rem] leading-[1.12] font-semibold text-balance sm:mt-4 sm:text-4xl lg:text-5xl ${
          dark ? "text-white" : "text-navy"
        }`}
      >
        {title}
      </h2>
      <span className="grow-on-reveal mx-auto mt-3 block h-1 w-16 animate-gradient rounded-full bg-brand sm:mt-5 sm:h-1.5 sm:w-24" />
    </div>
  );
}
