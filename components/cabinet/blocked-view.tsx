import { BanIcon, CheckIcon, HourglassIcon } from "@/components/landing/icons";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import { AppealForm } from "./appeal-form";

/** Кабинет во время блокировки (ТЗ 3.11): только статус блокировки и апелляция. */

type Texts = Dictionary["cabinet"]["blocked"];

export function BlockedView({
  t,
  locale,
  ban,
  appeal,
}: {
  t: Texts;
  locale: string;
  ban: { type: string; reason: string; startsAt: Date; endsAt: Date | null } | null;
  appeal: { status: string; decision: string | null; createdAt: Date } | null;
}) {
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Bishkek" });
  const forever = !ban?.endsAt;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <section className="rounded-3xl border border-red-200 bg-white p-6 text-center sm:p-8">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-red-50 text-red-500">
          <BanIcon className="h-8 w-8" strokeWidth={2} />
        </span>
        <h1 className="mt-4 font-display text-2xl font-bold text-navy sm:text-3xl">{t.title}</h1>
        {ban ? (
          <p className="mt-2 text-muted">{forever ? t.forever : t.until.replace("{date}", dateTime.format(ban.endsAt!))}</p>
        ) : (
          <p className="mt-2 text-muted">{t.noDetails}</p>
        )}

        {ban ? (
          <dl className="mt-6 space-y-3 rounded-2xl bg-blush/60 p-4 text-left text-sm">
            <div>
              <dt className="font-semibold text-muted">{t.reason}</dt>
              <dd className="mt-0.5 font-medium text-navy">{ban.reason}</dd>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <div>
                <dt className="font-semibold text-muted">{t.start}</dt>
                <dd className="mt-0.5 text-navy">{dateTime.format(ban.startsAt)}</dd>
              </div>
              <div>
                <dt className="font-semibold text-muted">{t.end}</dt>
                <dd className="mt-0.5 text-navy">{ban.endsAt ? dateTime.format(ban.endsAt) : t.never}</dd>
              </div>
            </div>
          </dl>
        ) : null}

        <ul className="mt-5 space-y-1.5 text-left text-sm text-navy/75">
          {t.restrictions.map((r) => (
            <li key={r} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-400" />
              {r}
            </li>
          ))}
        </ul>
        {!forever && ban ? <p className="mt-4 text-xs text-muted">{t.auto}</p> : null}
      </section>

      {ban ? (
        <section className="rounded-3xl border border-line bg-white p-6 sm:p-8">
          <h2 className="font-display text-xl font-bold text-navy">{t.appealTitle}</h2>
          {!appeal ? (
            <>
              <p className="mt-1 text-sm text-muted">{t.appealIntro}</p>
              <AppealForm t={t} />
            </>
          ) : appeal.status === "pending" ? (
            <p className="mt-3 flex items-start gap-2.5 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <HourglassIcon className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
              {t.appealPending.replace("{date}", dateTime.format(appeal.createdAt))}
            </p>
          ) : appeal.status === "approved" ? (
            <p className="mt-3 flex items-start gap-2.5 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <CheckIcon className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.4} />
              {t.appealApproved}
            </p>
          ) : (
            <div className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">
              <p className="font-semibold">{t.appealRejected}</p>
              {appeal.decision ? <p className="mt-1">{appeal.decision}</p> : null}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
