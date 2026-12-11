"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { acceptCallAction, hangUpAction } from "@/app/[lang]/cabinet/calls/actions";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import { PhoneDownIcon, VideoIcon } from "./call-icons";

type Texts = Dictionary["calls"];
type Calls = {
  incoming: { id: string; name: string; photoId: string | null } | null;
  active: { id: string; name: string } | null;
  ward: { id: string; ward: string; other: string; joined: boolean }[];
};

/** Мягкий сигнал входящего звонка (если браузер разрешит звук). */
function useRingtone(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
    const ring = () => {
      if (!ctx || ctx.state === "closed") return;
      [0, 0.25].forEach((d) => {
        const o = ctx!.createOscillator();
        const g = ctx!.createGain();
        o.frequency.value = 660;
        g.gain.setValueAtTime(0.0001, ctx!.currentTime + d);
        g.gain.exponentialRampToValueAtTime(0.12, ctx!.currentTime + d + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx!.currentTime + d + 0.2);
        o.connect(g).connect(ctx!.destination);
        o.start(ctx!.currentTime + d);
        o.stop(ctx!.currentTime + d + 0.22);
      });
    };
    ring();
    const timer = setInterval(ring, 2000);
    return () => {
      clearInterval(timer);
      void ctx?.close();
    };
  }, [on]);
}

/**
 * Следит за звонками на любой странице кабинета: входящий звонок (окно «Ответить / Отклонить»),
 * мой идущий звонок (плашка «Вернуться»), для вали — звонки подопечных («Присоединиться»).
 */
export function CallWatcher({ lang, t }: { lang: string; t: Texts }) {
  const router = useRouter();
  const pathname = usePathname();
  const [calls, setCalls] = useState<Calls>({ incoming: null, active: null, ward: [] });
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const busy = useRef(false);
  const onCallPage = pathname.includes("/cabinet/calls/");

  useEffect(() => {
    let stop = false;
    const load = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        const res = await fetch("/api/calls", { cache: "no-store" });
        if (res.ok && !stop) setCalls((await res.json()) as Calls);
      } catch {
        // сеть пропала — попробуем в следующий раз
      } finally {
        busy.current = false;
      }
    };
    void load();
    const timer = setInterval(() => void load(), document.hidden ? 6000 : 3000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [pathname]);

  const incoming = calls.incoming && calls.incoming.id !== dismissed && !onCallPage ? calls.incoming : null;
  useRingtone(Boolean(incoming));

  return (
    <>
      {incoming ? (
        <div className="fixed inset-0 z-[65] flex items-end justify-center bg-navy/50 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-labelledby="incoming-call">
          <div className="w-full max-w-sm overflow-hidden rounded-[2rem] bg-[radial-gradient(circle_at_top,#4a3355,#17131d)] p-7 text-center text-white shadow-2xl">
            <span className="relative mx-auto block h-28 w-28">
              <span className="absolute inset-0 animate-ping rounded-full bg-white/15" />
              {incoming.photoId ? (
                // eslint-disable-next-line @next/next/no-img-element -- приватное фото с проверкой прав
                <img src={`/api/photos/${incoming.photoId}`} alt="" className="relative h-28 w-28 rounded-full object-cover ring-4 ring-white/20" />
              ) : (
                <span className="relative flex h-28 w-28 items-center justify-center rounded-full bg-rose-btn font-display text-4xl font-bold">{incoming.name.slice(0, 1)}</span>
              )}
            </span>
            <p id="incoming-call" className="mt-6 font-display text-xl font-bold">
              {t.incoming.replace("{name}", incoming.name)}
            </p>
            <div className="mt-8 flex justify-center gap-10">
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      setDismissed(incoming.id);
                      await hangUpAction(incoming.id);
                    })
                  }
                  aria-label={t.decline}
                  className="flex h-16 w-16 items-center justify-center rounded-full bg-red-500 shadow-lg hover:bg-red-600"
                >
                  <PhoneDownIcon className="h-7 w-7" />
                </button>
                <span className="text-xs text-white/75">{t.decline}</span>
              </div>
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const ok = await acceptCallAction(incoming.id);
                      setDismissed(incoming.id);
                      if (ok) router.push(`/${lang}/cabinet/calls/${incoming.id}`);
                    })
                  }
                  aria-label={t.accept}
                  className="flex h-16 w-16 animate-bounce items-center justify-center rounded-full bg-emerald-500 shadow-lg hover:bg-emerald-600"
                >
                  <VideoIcon className="h-7 w-7" />
                </button>
                <span className="text-xs text-white/75">{t.accept}</span>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {!onCallPage && (calls.active || calls.ward.some((w) => !w.joined)) ? (
        <div className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[55] lg:bottom-4 mx-auto flex max-w-md flex-col gap-2">
          {calls.active ? (
            <Banner href={`/${lang}/cabinet/calls/${calls.active.id}`} text={t.returnToCall.replace("{name}", calls.active.name)} button={t.returnButton} />
          ) : null}
          {calls.ward
            .filter((w) => !w.joined)
            .map((w) => (
              <Banner key={w.id} href={`/${lang}/cabinet/calls/${w.id}`} text={t.wardInCall.replace("{ward}", w.ward).replace("{other}", w.other)} button={t.join} />
            ))}
        </div>
      ) : null}
    </>
  );
}

function Banner({ href, text, button }: { href: string; text: string; button: string }) {
  return (
    <div className="flex items-center gap-3 rounded-full bg-emerald-600 py-2 pr-2 pl-4 text-white shadow-xl shadow-emerald-900/25">
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/70" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{text}</span>
      <Link href={href} className="shrink-0 rounded-full bg-white px-4 py-1.5 text-sm font-bold text-emerald-700 hover:bg-emerald-50">
        {button}
      </Link>
    </div>
  );
}
