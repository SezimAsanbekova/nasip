"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { LogLevel, Room, RoomEvent, setLogLevel, Track, type LocalVideoTrack, type Participant, type RemoteTrack } from "livekit-client";
import { callTokenAction, hangUpAction, reportCallAction } from "@/app/[lang]/cabinet/calls/actions";
import { LockIcon, FlagIcon } from "@/components/landing/icons";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { CallState } from "@/lib/calls/calls";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import { MicIcon, MicOffIcon, PhoneDownIcon, VideoIcon, VideoOffIcon } from "./call-icons";

type Texts = Dictionary["calls"];
// Служебные сообщения видеобиблиотеки (в т.ч. «канал закрыт», когда сервер закрывает комнату) — не в консоль
setLogLevel(LogLevel.silent);
const ACTIVE = ["initiated", "ringing", "connected"];

const mmss = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Видео одного участника */
function VideoTile({ track, mirror, className = "" }: { track: LocalVideoTrack | RemoteTrack | undefined; mirror?: boolean; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!track || !el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);
  return <video ref={ref} autoPlay playsInline muted className={`h-full w-full object-cover ${mirror ? "-scale-x-100" : ""} ${className}`} />;
}

function Avatar({ name, photo, size = "h-28 w-28" }: { name: string; photo: string | null; size?: string }) {
  return photo ? (
    // eslint-disable-next-line @next/next/no-img-element -- приватное фото с проверкой прав
    <img src={photo} alt="" className={`${size} rounded-full object-cover ring-4 ring-white/20`} />
  ) : (
    <span className={`${size} flex items-center justify-center rounded-full bg-rose-btn font-display text-4xl font-bold text-white ring-4 ring-white/20`}>{name.slice(0, 1)}</span>
  );
}

function Round({ onClick, label, danger, active = true, children, disabled }: { onClick: () => void; label: string; danger?: boolean; active?: boolean; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`flex h-14 w-14 items-center justify-center rounded-full transition-colors disabled:opacity-50 ${danger ? "bg-red-500 text-white hover:bg-red-600" : active ? "bg-white/15 text-white hover:bg-white/25" : "bg-white text-navy hover:bg-white/90"}`}
    >
      {children}
    </button>
  );
}

/**
 * Экран видеозвонка. Состояние (ожидание, соединение, таймер, завершение) — с сервера, опрос раз в 2 с;
 * видео и звук — через видеосервер LiveKit. Уход со страницы не завершает звонок (можно вернуться в течение минуты).
 */
export function CallRoom({ lang, callId, initial, t }: { lang: string; callId: string; initial: CallState; t: Texts }) {
  const [state, setState] = useState(initial);
  const [offset, setOffset] = useState(() => initial.serverNow - Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [room, setRoom] = useState<Room | null>(null);
  const [, setTick] = useState(0);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [mediaError, setMediaError] = useState(false);
  const [confirmReport, setConfirmReport] = useState(false);
  const [reported, setReported] = useState(false);
  const audioBox = useRef<HTMLDivElement>(null);
  const joining = useRef(false);
  const alive = useRef(true);
  const roomRef = useRef<Room | null>(null);
  const published = useRef(false);

  const active = ACTIVE.includes(state.status);
  const iAmParty = state.role !== "wali";
  const other = state.role === "initiator" ? state.receiver : state.initiator;
  const photoBase = iAmParty ? "/api/photos" : "/api/wali/photos";
  const canPublish = !state.waliRequired || state.status === "connected" || state.role === "wali";
  const mayJoin = active && (state.role === "initiator" || state.accepted);

  const poll = useCallback(async () => {
    const res = await fetch(`/api/calls/${callId}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as CallState;
    setOffset(data.serverNow - Date.now());
    setState(data);
  }, [callId]);

  // Опрос состояния и тиканье таймера
  useEffect(() => {
    if (!active) return;
    const p = setInterval(() => void poll(), 2000);
    const c = setInterval(() => setNow(Date.now()), 500);
    return () => {
      clearInterval(p);
      clearInterval(c);
    };
  }, [active, poll]);

  // Вход в комнату видеосервера (один раз; при уходе со страницы — отключение)
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void roomRef.current?.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!mayJoin || joining.current) return;
    joining.current = true;
    const r = new Room({ adaptiveStream: true, dynacast: true });
    const bump = () => setTick((x) => x + 1);
    r.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Audio && audioBox.current) audioBox.current.appendChild(track.attach());
      bump();
    })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach().forEach((el) => el.remove());
        bump();
      })
      .on(RoomEvent.ParticipantConnected, bump)
      .on(RoomEvent.ParticipantDisconnected, bump)
      .on(RoomEvent.TrackMuted, bump)
      .on(RoomEvent.TrackUnmuted, bump)
      .on(RoomEvent.LocalTrackPublished, bump)
      .on(RoomEvent.Disconnected, bump);
    void (async () => {
      const access = await callTokenAction(callId);
      if (!access) {
        joining.current = false;
        return;
      }
      try {
        await r.connect(access.url, access.token);
        if (!alive.current) return void r.disconnect();
        roomRef.current = r;
        setRoom(r);
      } catch {
        joining.current = false;
      }
    })();
  }, [mayJoin, callId]);

  // Камера и микрофон — когда можно (при «только при вали» — после его прихода)
  useEffect(() => {
    if (!room || !canPublish || !active || published.current) return;
    published.current = true;
    room.localParticipant.enableCameraAndMicrophone().then(
      () => setTick((x) => x + 1),
      (e: unknown) => {
        published.current = false;
        // Ошибку показываем, только если браузер не дал камеру/микрофон
        const name = (e as { name?: string })?.name ?? "";
        if (["NotAllowedError", "NotFoundError", "NotReadableError", "SecurityError"].includes(name)) setMediaError(true);
      },
    );
  }, [room, canPublish, active]);

  // Звонок закончился — отключаемся; уход со страницы — тоже
  useEffect(() => {
    if (!active && room) void room.disconnect();
  }, [active, room]);

  const remaining = state.endsAt ? state.endsAt - (now + offset) : null;
  const warning = remaining !== null && remaining <= 10_000 && remaining > 0 ? t.secondsLeft : remaining !== null && remaining <= 60_000 && remaining > 50_000 ? t.minuteLeft : null;

  const end = async () => {
    await hangUpAction(callId);
    await poll();
  };

  // Участники
  const remotes: Participant[] = room ? [...room.remoteParticipants.values()] : [];
  const cameraOf = (p: Participant | undefined) => p?.getTrackPublication(Track.Source.Camera);
  const videoOf = (p: Participant | undefined) => {
    const pub = cameraOf(p);
    return pub && !pub.isMuted ? (pub.track as RemoteTrack | LocalVideoTrack | undefined) : undefined;
  };
  const mainIds = [state.initiator.id, state.receiver.id];
  const mainRemote = remotes.filter((p) => mainIds.includes(p.identity));
  const waliRemote = remotes.filter((p) => !mainIds.includes(p.identity));
  const local = room?.localParticipant;
  const nameOf = (p: Participant) => (p.identity === state.initiator.id ? state.initiator.name : p.identity === state.receiver.id ? state.receiver.name : p.name || t.waliInCall);
  const photoOf = (id: string) => {
    const pid = id === state.initiator.id ? state.initiator.photoId : id === state.receiver.id ? state.receiver.photoId : null;
    return pid ? `${photoBase}/${pid}` : null;
  };

  // ---------- Звонок завершён ----------
  if (!active) {
    const title = state.endReason === "duration_limit" ? t.endedLimit : t.ended[state.status as keyof Texts["ended"]] ?? t.ended.completed;
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[radial-gradient(circle_at_top,#3b2a44,#15121b)] p-6 text-white">
        <div className="w-full max-w-sm text-center">
          <div className="mx-auto w-fit">
            <Avatar name={other.name} photo={photoOf(other.id)} />
          </div>
          <h1 className="mt-6 font-display text-2xl font-bold">{title}</h1>
          <p className="mt-1 text-white/70">{iAmParty ? other.name : `${state.initiator.name} · ${state.receiver.name}`}</p>
          {state.durationSeconds ? <p className="mt-3 text-sm text-white/60">{t.duration.replace("{time}", mmss(state.durationSeconds * 1000))}</p> : null}
          {state.money ? <p className="mt-3 text-sm font-semibold text-white/80">{t[state.money].replace("{price}", String(state.price))}</p> : null}
          {reported ? <p className="mt-4 rounded-2xl bg-white/10 px-4 py-3 text-sm">{t.reportDone}</p> : null}
          <Link href={iAmParty && state.chatId ? `/${lang}/cabinet/chats/${state.chatId}` : `/${lang}/cabinet`} className="mt-8 inline-flex rounded-full bg-white px-6 py-3 text-sm font-bold text-navy hover:bg-white/90">
            {t.backToChat}
          </Link>
        </div>
      </div>
    );
  }

  const connected = state.status === "connected";
  const bigRemote = iAmParty ? mainRemote[0] : undefined;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-[#15121b] text-white">
      <div ref={audioBox} className="hidden" />

      {/* ---------- Видео ---------- */}
      <div className="absolute inset-0">
        {iAmParty ? (
          bigRemote && videoOf(bigRemote) ? (
            <VideoTile track={videoOf(bigRemote)} />
          ) : (
            // Нет видео собеседника: своё видео размыто на фоне + аватар
            <div className="relative flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_top,#3b2a44,#15121b)]">
              {local && videoOf(local) ? <VideoTile track={videoOf(local)} mirror className="absolute inset-0 scale-110 opacity-35 blur-2xl" /> : null}
              <div className="relative flex flex-col items-center gap-5 px-6 text-center">
                <span className="relative">
                  {!connected ? <span className="absolute inset-0 animate-ping rounded-full bg-white/15" /> : null}
                  <Avatar name={other.name} photo={photoOf(other.id)} size="h-32 w-32" />
                </span>
                <div>
                  <p className="font-display text-2xl font-bold">{connected ? other.name : state.role === "initiator" && !state.accepted ? t.calling.replace("{name}", other.name) : state.waliRequired ? t.waitingWali : t.connecting}</p>
                  {connected ? <p className="mt-1 text-sm text-white/60">{t.noVideo}</p> : state.role === "initiator" && !state.accepted ? <p className="mt-1 text-sm text-white/60">{t.callingHint} · {mmss(state.ringUntil - (now + offset))}{state.price ? <span className="mt-2 block text-xs text-white/50">{t.priceNote.replace("{price}", String(state.price))}</span> : null}</p> : null}
                </div>
              </div>
            </div>
          )
        ) : (
          // Вали видит обоих
          <div className="grid h-full grid-rows-2 gap-1 sm:grid-cols-2 sm:grid-rows-1">
            {[state.initiator, state.receiver].map((p) => {
              const part = remotes.find((r) => r.identity === p.id);
              return (
                <div key={p.id} className="relative flex items-center justify-center bg-[radial-gradient(circle_at_top,#3b2a44,#15121b)]">
                  {part && videoOf(part) ? <VideoTile track={videoOf(part)} /> : <Avatar name={p.name} photo={photoOf(p.id)} />}
                  <span className="absolute top-3 right-3 rounded-full bg-black/45 px-3 py-1 text-xs font-semibold backdrop-blur sm:top-auto sm:right-auto sm:bottom-28 sm:left-3">{p.name}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ---------- Шапка: имя, таймер, «без записи» ---------- */}
      <div className="relative flex items-start justify-between gap-3 bg-gradient-to-b from-black/60 to-transparent px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-8 sm:px-6">
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-bold">{iAmParty ? other.name : `${state.initiator.name} · ${state.receiver.name}`}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-white/70">
            <LockIcon className="h-3.5 w-3.5" strokeWidth={2.2} />
            {t.noRecording}
          </p>
        </div>
        {remaining !== null ? (
          <span className={`shrink-0 rounded-full px-3.5 py-1.5 font-mono text-sm font-bold tabular-nums backdrop-blur ${remaining <= 10_000 ? "bg-red-500" : remaining <= 60_000 ? "bg-amber-500 text-navy" : "bg-white/15"}`}>{mmss(remaining)}</span>
        ) : null}
      </div>

      {warning ? (
        <div className="relative mx-auto mt-2 animate-fade-in rounded-full bg-amber-400 px-5 py-2 text-sm font-bold text-navy shadow-lg" role="status">
          {warning}
        </div>
      ) : null}
      {mediaError ? <p className="relative mx-4 mt-2 rounded-2xl bg-red-500/90 px-4 py-3 text-center text-sm sm:mx-auto sm:max-w-md">{t.noCamera}</p> : null}

      {/* Вали в звонке — маленькие окна слева */}
      {iAmParty && waliRemote.length ? (
        <div className="absolute top-24 left-4 z-10 flex flex-col gap-2">
          {waliRemote.map((w) => (
            <div key={w.identity} className="relative h-32 w-24 overflow-hidden rounded-2xl bg-black/50 ring-2 ring-white/30 sm:h-40 sm:w-28">
              {videoOf(w) ? <VideoTile track={videoOf(w)} /> : <span className="flex h-full items-center justify-center text-2xl font-bold">{nameOf(w).slice(0, 1)}</span>}
              <span className="absolute top-1.5 left-1.5 rounded-full bg-emerald-500 px-2 py-0.5 text-[0.6rem] font-bold tracking-wide uppercase">{t.waliInCall}</span>
              <span className="absolute inset-x-1 bottom-1 truncate rounded-full bg-black/50 px-2 py-0.5 text-center text-[0.65rem] font-semibold">{nameOf(w)}</span>
            </div>
          ))}
        </div>
      ) : null}

      {/* Своё видео — маленькое окно справа */}
      {local && videoOf(local) && (bigRemote ? Boolean(videoOf(bigRemote)) : !iAmParty) ? (
        <div className="absolute right-4 bottom-32 z-10 h-40 w-28 overflow-hidden rounded-2xl bg-black/50 ring-2 ring-white/30 sm:h-48 sm:w-36">
          <VideoTile track={videoOf(local)} mirror />
          <span className="absolute inset-x-1 bottom-1 rounded-full bg-black/50 px-2 py-0.5 text-center text-[0.65rem] font-semibold">{t.you}</span>
        </div>
      ) : null}

      {/* ---------- Кнопки ---------- */}
      <div className="relative mt-auto flex items-center justify-center gap-4 bg-gradient-to-t from-black/70 to-transparent px-4 pt-10 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <Round
          label={mic ? t.micOn : t.micOff}
          active={mic}
          disabled={!room || !canPublish}
          onClick={() => {
            const v = !mic;
            setMic(v);
            void room?.localParticipant.setMicrophoneEnabled(v);
          }}
        >
          {mic ? <MicIcon className="h-6 w-6" /> : <MicOffIcon className="h-6 w-6" />}
        </Round>
        <button type="button" onClick={() => void end()} aria-label={t.hangUp} title={t.hangUp} className="flex h-16 w-16 items-center justify-center rounded-full bg-red-500 text-white shadow-lg shadow-red-900/40 transition-colors hover:bg-red-600">
          <PhoneDownIcon className="h-7 w-7" />
        </button>
        <Round
          label={cam ? t.camOn : t.camOff}
          active={cam}
          disabled={!room || !canPublish}
          onClick={() => {
            const v = !cam;
            setCam(v);
            void room?.localParticipant.setCameraEnabled(v).then(() => setTick((x) => x + 1));
          }}
        >
          {cam ? <VideoIcon className="h-6 w-6" /> : <VideoOffIcon className="h-6 w-6" />}
        </Round>
        {iAmParty ? (
          <Round label={t.report} onClick={() => setConfirmReport(true)}>
            <FlagIcon className="h-5 w-5" strokeWidth={2.2} />
          </Round>
        ) : null}
      </div>

      {confirmReport ? (
        <ConfirmDialog
          title={t.reportTitle}
          text={t.reportText}
          confirmLabel={t.report}
          cancelLabel={t.cancel}
          danger
          icon="alert"
          onCancel={() => setConfirmReport(false)}
          onConfirm={() => {
            setConfirmReport(false);
            void reportCallAction(callId).then((ok) => {
              if (ok) setReported(true);
              return poll();
            });
          }}
        />
      ) : null}
    </div>
  );
}
