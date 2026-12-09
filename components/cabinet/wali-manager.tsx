"use client";

import { useActionState, useState, useTransition } from "react";
import { cancelInviteAction, inviteAction, loginLinkAction, permissionAction, revokeAction, type InviteState } from "@/app/[lang]/cabinet/wali/actions";
import { waliOnlyAction } from "@/app/[lang]/cabinet/calls/actions";
import { authButtonClass, authInputClass, FormAlert, Spinner } from "@/components/auth/form-kit";
import { CheckIcon } from "@/components/landing/icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Select } from "@/components/ui/select";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";

type Texts = Dictionary["wali"];
type Permission = "view_matches" | "view_chat" | "approve_chat";

/** Готовая ссылка: скопировать или отправить в WhatsApp. */
function LinkPanel({ link, t, children }: { link: string; t: Texts; children: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  const ti = t.invite;
  const share = `https://wa.me/?text=${encodeURIComponent(ti.shareText.replace("{link}", link))}`;
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
        <CheckIcon className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.6} />
        <div>{children}</div>
      </div>
      <p className="rounded-2xl bg-blush px-4 py-3 font-mono text-xs break-all text-navy/80">{link}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(link).then(() => setCopied(true));
          }}
          className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-navy hover:border-rose/40 hover:text-rose"
        >
          {copied ? ti.copied : ti.copy}
        </button>
        <a href={share} target="_blank" rel="noopener noreferrer" className="rounded-full bg-[#25D366] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1ebe5b]">
          {ti.share}
        </a>
      </div>
      <p className="text-xs text-muted">{ti.validFor}</p>
    </div>
  );
}

/** Новая ссылка для входа подключённого вали (сменил телефон, вышел из аккаунта). */
export function NewLoginLink({ lang, relationshipId, name, t }: { lang: string; relationshipId: string; name: string; t: Texts }) {
  const [link, setLink] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (link) return <LinkPanel link={link} t={t}>{t.loginLinkReady.replace("{name}", name)}</LinkPanel>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="max-w-md text-xs text-muted">{t.newLinkText.replace("{name}", name)}</p>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await loginLinkAction(lang, relationshipId);
            if (r.link) setLink(r.link);
          })
        }
        className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-navy hover:border-rose/40 hover:text-rose disabled:opacity-60"
      >
        {pending ? <Spinner /> : null}
        {t.newLink}
      </button>
    </div>
  );
}

/** Форма приглашения вали: имя + кем приходится (+ e-mail по желанию); после — ссылка (скопировать / WhatsApp). */
export function WaliInviteForm({ lang, t }: { lang: string; t: Texts }) {
  const [state, action, pending] = useActionState<InviteState, FormData>(inviteAction.bind(null, lang), {});
  const ti = t.invite;

  if (state.ok && state.link) {
    return (
      <LinkPanel link={state.link} t={t}>
        {state.email ? ti.sent.replace("{email}", state.email) : ti.linkReady.replace("{name}", state.name ?? "")}
        {state.emailFailed ? <span className="mt-2 block text-xs text-amber-900">{ti.errors.delivery}</span> : null}
      </LinkPanel>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="wali-name" className="mb-2 block text-sm font-semibold text-navy">{ti.name}</label>
        <input id="wali-name" name="name" required minLength={2} maxLength={100} autoComplete="off" placeholder={ti.namePlaceholder} className={authInputClass} />
      </div>
      <div>
        <label htmlFor="wali-relation" className="mb-2 block text-sm font-semibold text-navy">{ti.relation}</label>
        <Select id="wali-relation" name="relation" required defaultValue="father" className={`${authInputClass} py-3`} options={Object.entries(t.relations).map(([value, label]) => ({ value, label }))} />
      </div>
      <div>
        <label htmlFor="wali-email" className="mb-2 block text-sm font-semibold text-navy">
          {ti.email} <span className="font-normal text-muted">{ti.optional}</span>
        </label>
        <input id="wali-email" name="email" type="email" inputMode="email" autoComplete="off" placeholder="name@mail.com" className={authInputClass} />
        <p className="mt-1.5 text-xs text-muted">{ti.emailHint}</p>
      </div>
      {state.error ? <FormAlert id="wali-error">{ti.errors[state.error]}</FormAlert> : null}
      <button type="submit" disabled={pending} className={authButtonClass}>
        {pending ? <Spinner /> : null}
        {ti.submit}
      </button>
    </form>
  );
}

function Toggle({ on, disabled, onChange, label }: { on: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${on ? "bg-rose-btn" : "bg-line"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${on ? "left-[1.375rem]" : "left-0.5"}`} />
    </button>
  );
}

/** Права одного вали — переключатели (сохраняются сразу). */
export function WaliPermissions({ relationshipId, permissions, t }: { relationshipId: string; permissions: Record<Permission, boolean>; t: Texts }) {
  const [state, setState] = useState(permissions);
  const [pending, start] = useTransition();
  return (
    <ul className="divide-y divide-line">
      {(Object.keys(t.permissions) as Permission[]).map((p) => (
        <li key={p} className="flex items-start justify-between gap-4 py-3">
          <div>
            <p className="text-sm font-semibold text-navy">{t.permissions[p].title}</p>
            <p className="mt-0.5 text-xs text-muted">{t.permissions[p].text}</p>
          </div>
          <Toggle
            on={state[p]}
            disabled={pending}
            label={t.permissions[p].title}
            onChange={(v) => {
              setState((s) => ({ ...s, [p]: v }));
              start(async () => {
                const r = await permissionAction(relationshipId, p, v);
                if (!r.ok) setState((s) => ({ ...s, [p]: !v }));
              });
            }}
          />
        </li>
      ))}
    </ul>
  );
}

export function RevokeWali({ relationshipId, t }: { relationshipId: string; t: Texts }) {
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <button type="button" disabled={pending} onClick={() => setConfirm(true)} className="text-sm font-semibold text-rose-dark hover:underline">
        {t.revoke}
      </button>
      {confirm ? (
        <ConfirmDialog
          title={t.revokeTitle}
          text={t.revokeText}
          confirmLabel={t.revoke}
          cancelLabel={t.cancel}
          danger
          icon="alert"
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            start(async () => void (await revokeAction(relationshipId)));
          }}
        />
      ) : null}
    </>
  );
}

export function CancelInvite({ invitationId, label }: { invitationId: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(async () => void (await cancelInviteAction(invitationId)))} className="text-xs font-semibold text-muted hover:text-rose">
      {label}
    </button>
  );
}

/** «Видеозвонки только в присутствии вали» (ТЗ 3.12) — переключатель, сохраняется сразу. */
export function WaliOnlyCalls({ initial, title, text }: { initial: boolean; title: string; text: string }) {
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="text-sm font-semibold text-navy">{title}</p>
        <p className="mt-0.5 text-xs text-muted">{text}</p>
      </div>
      <Toggle
        on={on}
        disabled={pending}
        label={title}
        onChange={(v) => {
          setOn(v);
          start(async () => void (await waliOnlyAction(v)));
        }}
      />
    </div>
  );
}
