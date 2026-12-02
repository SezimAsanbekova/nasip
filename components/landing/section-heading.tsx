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
        className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-bold tracking-[0.18em] uppercase ${
          dark ? "bg-white/15 text-white" : "bg-blush text-rose"
        }`}
      >
        <Sparkle className={`h-3 w-3 animate-twinkle ${dark ? "text-rose-soft" : "text-rose"}`} />
        {eyebrow}
      </p>
      <h2
        className={`mt-4 font-display text-3xl leading-[1.1] font-semibold text-balance sm:text-4xl lg:text-5xl ${
          dark ? "text-white" : "text-navy"
        }`}
      >
        {title}
      </h2>
      <span className="grow-on-reveal mx-auto mt-5 block h-1.5 w-24 animate-gradient rounded-full bg-brand" />
    </div>
  );
}
