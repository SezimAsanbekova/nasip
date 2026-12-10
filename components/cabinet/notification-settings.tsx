"use client";

import { useEffect, useState, useTransition } from "react";
import { preferenceAction, pushSubscribeAction, pushUnsubscribeAction } from "@/app/[lang]/cabinet/notifications/actions";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import type { Category, Channel } from "@/lib/notifications/catalog";
import { playSound, setSoundEnabled, soundEnabled } from "@/lib/sound";

type Texts = Dictionary["notifications"]["settings"];
type Prefs = Record<Category, Record<Channel, boolean>>;
type PushState = "loading" | "unsupported" | "denied" | "off" | "on";

function Switch({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? "bg-rose-btn" : "bg-line"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left] ${on ? "left-[1.375rem]" : "left-0.5"}`} />
    </button>
  );
}

const keyBytes = (base64: string) => {
  const s = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
};

/** Настройки уведомлений: push в этом браузере + какие группы присылать на почту и в браузер. */
export function NotificationSettings({ initial, vapidKey, t }: { initial: Prefs; vapidKey: string; t: Texts }) {
  const [prefs, setPrefs] = useState(initial);
  const [push, setPush] = useState<PushState>("loading");
  const [busy, start] = useTransition();
  const [sound, setSound] = useState(true);
  useEffect(() => {
    void Promise.resolve().then(() => setSound(soundEnabled()));
  }, []);

  // Что умеет этот браузер и подписан ли он уже (только в браузере, после загрузки)
  useEffect(() => {
    void Promise.resolve()
      .then(async (): Promise<PushState> => {
        if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window) || !vapidKey) return "unsupported";
        if (Notification.permission === "denied") return "denied";
        const sub = await (await navigator.serviceWorker.register("/sw.js")).pushManager.getSubscription();
        return sub && Notification.permission === "granted" ? "on" : "off";
      })
      .then(setPush, () => setPush("unsupported"));
  }, [vapidKey]);

  const enable = () =>
    start(async () => {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPush(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) }));
      const ok = await pushSubscribeAction(sub.toJSON());
      setPush(ok ? "on" : "off");
    });

  const disable = () =>
    start(async () => {
      const reg = await navigator.serviceWorker.getRegistration("/sw.js");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await pushUnsubscribeAction(sub.endpoint);
        await sub.unsubscribe();
      }
      setPush("off");
    });

  const toggle = (category: Category, channel: Channel, value: boolean) => {
    setPrefs((p) => ({ ...p, [category]: { ...p[category], [channel]: value } }));
    void preferenceAction(category, channel, value).then((ok) => {
      if (!ok) setPrefs((p) => ({ ...p, [category]: { ...p[category], [channel]: !value } }));
    });
  };

  return (
    <div className="space-y-5">
      {/* Push в этом браузере */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-blush/70 px-4 py-3.5 ring-1 ring-line">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-navy">{t.pushTitle}</p>
          <p className="mt-0.5 text-xs text-muted">{push === "on" ? t.pushOn : push === "denied" ? t.pushDenied : push === "unsupported" ? t.pushUnsupported : t.pushOff}</p>
        </div>
        {push === "on" ? (
          <button type="button" disabled={busy} onClick={disable} className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-navy hover:border-rose/40 disabled:opacity-60">
            {t.pushDisable}
          </button>
        ) : push === "off" ? (
          <button type="button" disabled={busy} onClick={enable} className="rounded-full bg-rose-btn px-4 py-2 text-sm font-bold text-white hover:bg-rose-btn-hover disabled:opacity-60">
            {t.pushEnable}
          </button>
        ) : null}
      </div>

      {/* Звук на сайте (хранится в этом браузере) */}
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-blush/70 px-4 py-3.5 ring-1 ring-line">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-navy">{t.soundTitle}</p>
          <p className="mt-0.5 text-xs text-muted">{t.soundText}</p>
        </div>
        <Switch
          on={sound}
          label={t.soundTitle}
          onChange={(v) => {
            setSound(v);
            setSoundEnabled(v);
            if (v) playSound("message");
          }}
        />
      </div>

      {/* Какие группы куда присылать */}
      <div>
        <div className="mb-1 grid grid-cols-[1fr_3.5rem_3.5rem] items-center gap-2 px-1 text-xs font-bold tracking-wide text-muted uppercase sm:grid-cols-[1fr_5rem_5rem]">
          <span />
          <span className="text-center">{t.email}</span>
          <span className="text-center">{t.push}</span>
        </div>
        <ul className="divide-y divide-line/70">
          {(Object.keys(t.categories) as Category[]).map((c) => (
            <li key={c} className="grid grid-cols-[1fr_3.5rem_3.5rem] items-center gap-2 px-1 py-3 sm:grid-cols-[1fr_5rem_5rem]">
              <span className="text-sm font-medium text-navy">{t.categories[c]}</span>
              <span className="flex justify-center">
                <Switch on={prefs[c].email} label={`${t.categories[c]} — ${t.email}`} onChange={(v) => toggle(c, "email", v)} />
              </span>
              <span className="flex justify-center">
                <Switch on={prefs[c].push} label={`${t.categories[c]} — ${t.push}`} onChange={(v) => toggle(c, "push", v)} />
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">{t.alwaysEmail}</p>
      </div>
    </div>
  );
}
