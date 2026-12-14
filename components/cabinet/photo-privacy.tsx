import { SubmitButton } from "@/components/admin/forms";
import { buttonClass } from "@/components/admin/ui";
import { setPhotoPrivacyAction } from "@/app/[lang]/cabinet/account/actions";
import type { Dictionary } from "@/lib/i18n/dictionaries";

function EyeOffIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 5.1A9.8 9.8 0 0 1 12 5c5 0 8.5 4.2 9.5 7-.4 1.1-1.2 2.5-2.4 3.7M6.2 6.6C4.4 7.9 3.1 9.8 2.5 12c1 2.8 4.5 7 9.5 7 1.7 0 3.2-.5 4.5-1.2" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  );
}

/** Карточка в настройках: женщинам — пояснение (размытие всегда), мужчинам — переключатель. */
export function PhotoPrivacySettings({ female, blurred, t }: { female: boolean; blurred: boolean; t: Dictionary["photoPrivacy"] }) {
  const on = female || blurred;
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${on ? "bg-blush text-rose" : "bg-cream text-navy/60 ring-1 ring-line"}`}>
        <EyeOffIcon className="h-5 w-5" />
      </span>
      <div className="flex-1 text-sm leading-relaxed text-navy/80">
        <p>{female ? t.femaleText : t.maleText}</p>
        {female ? null : <p className="mt-1 font-semibold text-navy">{blurred ? t.on : t.off}</p>}
      </div>
      {female ? null : (
        <form action={setPhotoPrivacyAction.bind(null, !blurred)}>
          <SubmitButton className={blurred ? buttonClass.secondary : buttonClass.primary}>{blurred ? t.disable : t.enable}</SubmitButton>
        </form>
      )}
    </div>
  );
}
