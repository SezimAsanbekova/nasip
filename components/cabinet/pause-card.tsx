import { SubmitButton } from "@/components/admin/forms";
import { buttonClass } from "@/components/admin/ui";
import { setPauseAction } from "@/app/[lang]/cabinet/account/actions";
import { htmlLang, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries";

type Texts = Dictionary["pause"];

function PauseGlyph({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <rect x="6.5" y="5" width="3.6" height="14" rx="1.2" />
      <rect x="13.9" y="5" width="3.6" height="14" rx="1.2" />
    </svg>
  );
}

/** Кнопка «Поставить на паузу» / «Снять с паузы» — одна форма на оба состояния. */
export function PauseButton({ paused, t, className }: { paused: boolean; t: Texts; className?: string }) {
  return (
    <form action={setPauseAction.bind(null, !paused)}>
      {paused ? (
        <SubmitButton className={className ?? buttonClass.primary}>{t.resume}</SubmitButton>
      ) : (
        <SubmitButton className={className ?? buttonClass.secondary} confirm={t.confirm}>
          {t.pause}
        </SubmitButton>
      )}
    </form>
  );
}

/** Карточка в настройках: что делает пауза и текущее состояние. */
export function PauseSettings({ pausedAt, lang, t }: { pausedAt: Date | null; lang: Locale; t: Texts }) {
  const date = new Intl.DateTimeFormat(htmlLang[lang], { dateStyle: "long", timeZone: "Asia/Bishkek" });
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${pausedAt ? "bg-amber-100 text-amber-700" : "bg-blush text-rose"}`}>
        <PauseGlyph className="h-5 w-5" />
      </span>
      <p className="flex-1 text-sm leading-relaxed text-navy/80">
        {pausedAt ? <span className="font-semibold text-navy">{t.activeText.replace("{date}", date.format(pausedAt))} </span> : null}
        {t.text}
      </p>
      <PauseButton paused={pausedAt !== null} t={t} />
    </div>
  );
}

/** Экран вместо кандидатов и симпатий, пока анкета на паузе. */
export function PausedScreen({ t }: { t: Texts }) {
  return (
    <section className="rounded-3xl border border-line bg-white p-8 text-center">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-amber-700">
        <PauseGlyph className="h-6 w-6" />
      </span>
      <h1 className="mt-4 font-display text-xl font-bold text-navy">{t.lockedTitle}</h1>
      <p className="mx-auto mt-2 max-w-md text-muted">{t.lockedText}</p>
      <div className="mt-5 flex justify-center">
        <PauseButton paused t={t} />
      </div>
    </section>
  );
}

/** Полоска на главной кабинета, пока анкета на паузе. */
export function PausedBanner({ t }: { t: Texts }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
      <PauseGlyph className="h-4 w-4 shrink-0" />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">{t.lockedTitle}.</span> {t.lockedText}
      </p>
      <PauseButton paused t={t} className="inline-flex items-center gap-2 rounded-full bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60" />
    </div>
  );
}
