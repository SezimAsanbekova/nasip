import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { buttonClass, Card, Field, inputClass, PanelSkeleton } from "@/components/admin/ui";
import { CheckIcon } from "@/components/landing/icons";
import { requireUser } from "@/lib/auth/user";
import { getAccountSettings, listActiveSessions } from "@/lib/cabinet";
import { BlockButton } from "@/components/cabinet/block-button";
import { DeleteAccount } from "@/components/cabinet/deletion";
import { InstallApp } from "@/components/cabinet/install-app";
import { NotificationSettings } from "@/components/cabinet/notification-settings";
import { PauseSettings } from "@/components/cabinet/pause-card";
import { PhotoPrivacySettings } from "@/components/cabinet/photo-privacy";
import { listBlocked } from "@/lib/dating/blocks";
import { describeDevice } from "@/lib/device";
import { vapidPublicKey } from "@/lib/notifications/dispatch";
import { notificationPrefs } from "@/lib/notifications/inbox";
import { hasLocale, htmlLang, languageNames, locales, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { changePasswordAction, endAllSessionsAction, endSessionAction, setLanguageAction } from "../actions";

type Texts = Dictionary["cabinet"]["settings"];

function Verified({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
      <CheckIcon className="h-3.5 w-3.5" strokeWidth={2.6} />
      {label}
    </span>
  );
}

async function Settings({ lang, t, tn, tb, td, tp, tz, tpp }: { lang: Locale; t: Texts; tn: Dictionary["notifications"]["settings"]; tb: Dictionary["block"]; td: Dictionary["deletion"]; tp: Dictionary["pwa"]["install"]; tz: Dictionary["pause"]; tpp: Dictionary["photoPrivacy"] }) {
  const user = await requireUser(lang);
  const now = new Date();
  const [account, sessions, prefs, blocked] = await Promise.all([getAccountSettings(user.id), listActiveSessions(user.id, now), notificationPrefs(user.id), listBlocked(user.id)]);
  const dateTime = new Intl.DateTimeFormat(htmlLang[lang], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bishkek" });
  const date = new Intl.DateTimeFormat(htmlLang[lang], { dateStyle: "long", timeZone: "Asia/Bishkek" });
  // Вали, вошедший по ссылке: ни почты, ни телефона, ни пароля
  const linkOnly = !account.email && !account.phone;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-navy sm:text-4xl">{t.title}</h1>
        <p className="mt-1 text-muted">{t.subtitle}</p>
      </div>

      {linkOnly ? (
        <Card title={t.account}>
          <p className="text-sm leading-relaxed text-navy/80">{t.linkOnly}</p>
        </Card>
      ) : (
      <Card title={t.account}>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-semibold text-muted">{t.email}</dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2 font-semibold text-navy">
              {account.email ?? <span className="font-normal text-muted">{t.notSet}</span>}
              {account.email && account.emailVerifiedAt ? <Verified label={t.verified} /> : null}
            </dd>
          </div>
          {/* Телефон — только у старых аккаунтов; новые регистрируются по e-mail */}
          {account.phone ? (
            <div>
              <dt className="font-semibold text-muted">{t.phone}</dt>
              <dd className="mt-1 flex flex-wrap items-center gap-2 font-semibold text-navy">
                {account.phone}
                {account.phoneVerifiedAt ? <Verified label={t.verified} /> : null}
              </dd>
            </div>
          ) : null}
        </dl>
        <p className="mt-4 text-xs text-muted">{t.changeContactsNote}</p>
      </Card>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Card title={t.language}>
          <ActionForm action={setLanguageAction.bind(null, lang)} messages={t.messages} className="space-y-4">
            <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={t.language}>
              {locales.map((l) => (
                <label
                  key={l}
                  className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-line bg-white px-4 py-3 text-sm font-semibold text-navy transition-colors hover:border-rose/40 has-checked:border-rose has-checked:bg-rose-soft has-checked:text-rose-dark"
                >
                  <input type="radio" name="language" value={l} defaultChecked={account.preferredLanguageCode === l} className="accent-rose" />
                  {languageNames[l]}
                </label>
              ))}
            </div>
            <SubmitButton className={buttonClass.secondary}>{t.languageSave}</SubmitButton>
          </ActionForm>
        </Card>

        {linkOnly ? null : (
          <Card title={t.password}>
            <ActionForm action={changePasswordAction.bind(null, lang)} messages={t.messages} className="space-y-4" resetOnSuccess>
              {account.passwordChangedAt ? <p className="text-xs text-muted">{t.passwordChanged.replace("{date}", date.format(account.passwordChangedAt))}</p> : null}
              <Field label={t.currentPassword} htmlFor="cur-password">
                <input id="cur-password" name="currentPassword" type="password" required autoComplete="current-password" maxLength={256} className={inputClass} />
              </Field>
              <Field label={t.newPassword} htmlFor="new-password">
                <input id="new-password" name="newPassword" type="password" required maxLength={256} autoComplete="new-password" className={inputClass} />
              </Field>
              <Field label={t.newPassword2} htmlFor="new-password2">
                <input id="new-password2" name="newPassword2" type="password" required maxLength={256} autoComplete="new-password" className={inputClass} />
              </Field>
              <p className="text-xs text-muted">{t.passwordNote}</p>
              <SubmitButton className={buttonClass.primary}>{t.passwordSave}</SubmitButton>
            </ActionForm>
          </Card>
        )}
      </div>

      {account.profile ? (
        <Card title={tpp.title}>
          <PhotoPrivacySettings female={account.profile.genderId === 2} blurred={account.profile.privacySettings?.photoVisibility === "blurred"} t={tpp} />
        </Card>
      ) : null}

      {/* Пауза — только у тех, кто уже отправлял анкету */}
      {account.profile && account.profile.currentVersion > 0 ? (
        <Card title={tz.title}>
          <PauseSettings pausedAt={account.profile.pausedAt} lang={lang} t={tz} />
        </Card>
      ) : null}

      <Card title={tp.title}>
        <InstallApp t={tp} />
      </Card>

      <Card title={tn.title}>
        <p className="mb-4 text-sm text-muted">{tn.text}</p>
        <NotificationSettings initial={prefs} vapidKey={vapidPublicKey()} t={tn} />
      </Card>

      <Card
        title={t.sessions}
        actions={
          <form action={endAllSessionsAction.bind(null, lang)}>
            <SubmitButton className={buttonClass.danger} confirm={t.endAllConfirm}>
              {t.endAll}
            </SubmitButton>
          </form>
        }
      >
        <ul className="divide-y divide-line">
          {sessions.map((s) => {
            const current = s.id === user.sessionId;
            return (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-navy">
                    {describeDevice(s.userAgent) ?? t.unknownDevice}
                    {current ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">{t.thisDevice}</span> : null}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    {t.lastActive.replace("{date}", dateTime.format(s.lastUsedAt ?? s.createdAt))}
                    {" · "}
                    {t.signedIn.replace("{date}", dateTime.format(s.createdAt))}
                    {s.ipAddress ? ` · ${s.ipAddress}` : ""}
                  </p>
                </div>
                {current ? null : (
                  <form action={endSessionAction.bind(null, lang, s.id)}>
                    <SubmitButton className={buttonClass.secondary}>{t.endSession}</SubmitButton>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      <Card title={tb.listTitle}>
        <p className="mb-4 text-sm text-muted">{tb.listText}</p>
        {blocked.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{tb.listEmpty}</p>
        ) : (
          <ul className="divide-y divide-line/70">
            {blocked.map((b) => (
              <li key={b.userId} className="flex items-center gap-3 py-3">
                <span className="h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-blush">
                  {b.photoId ? (
                    // eslint-disable-next-line @next/next/no-img-element -- приватное фото с проверкой прав
                    <img src={`/api/photos/${b.photoId}`} alt="" className="h-full w-full object-cover blur-sm" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center font-display font-bold text-rose">{b.name.slice(0, 1)}</span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-navy">{b.name}</span>
                  <span className="block text-xs text-muted">{[b.city, tb.since.replace("{date}", date.format(b.since))].filter(Boolean).join(" · ")}</span>
                </span>
                <BlockButton userId={b.userId} name={b.name} blocked t={tb} variant="button" />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title={td.title}>
        <DeleteAccount lang={lang} t={td} />
      </Card>
    </div>
  );
}

export default async function CabinetSettingsPage({ params }: PageProps<"/[lang]/cabinet/settings">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Settings lang={lang} t={dict.cabinet.settings} tn={dict.notifications.settings} tb={dict.block} td={dict.deletion} tp={dict.pwa.install} tz={dict.pause} tpp={dict.photoPrivacy} />
    </Suspense>
  );
}
