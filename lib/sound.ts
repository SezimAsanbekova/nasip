/**
 * Короткие звуки сайта (новое сообщение, уведомление) — синтез через Web Audio, без файлов.
 * Браузер разрешает звук только после первого действия человека на странице: до этого — тишина.
 * Выключить: Настройки → Уведомления → «Звук на сайте» (хранится в этом браузере).
 */
const KEY = "nasip:sound";
let ctx: AudioContext | null = null;

export function soundEnabled() {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // приватный режим — не запоминаем
  }
}

/** Подготовить звук по первому касанию/клику (иначе браузер заблокирует) */
export function unlockSound() {
  if (typeof window === "undefined") return;
  const unlock = () => {
    try {
      ctx ??= new AudioContext();
      void ctx.resume();
    } catch {
      // нет Web Audio
    }
  };
  window.addEventListener("pointerdown", unlock, { once: true, capture: true });
  window.addEventListener("keydown", unlock, { once: true, capture: true });
}

function tone(freq: number, start: number, length: number, volume: number) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = "sine";
  o.frequency.value = freq;
  const t = ctx.currentTime + start;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(volume, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + length + 0.02);
}

/**
 * Входящий звонок: мелодия «дзынь-дзынь» каждые 3 секунды + вибрация (Android; iPhone вибрацию сайтам не даёт).
 * Звучит всегда, даже если «Звук на сайте» выключен — звонок пропускать нельзя.
 * Использует общий AudioContext, разблокированный первым касанием, — новый контекст телефон бы заглушил.
 * Возвращает функцию «остановить».
 */
export function startRingtone() {
  if (typeof window === "undefined") return () => {};
  const vibrate = (p: number[] | number) => {
    try {
      navigator.vibrate?.(p);
    } catch {
      // нет вибрации
    }
  };
  const ring = () => {
    if (ctx && ctx.state === "suspended") void ctx.resume();
    if (ctx && ctx.state === "running") {
      // Двойной звонок, как у телефона: два тона вместе, дважды
      for (const d of [0, 0.45]) {
        tone(440, d, 0.38, 0.22);
        tone(480, d, 0.38, 0.22);
      }
    }
    vibrate([500, 250, 500]);
  };
  ring();
  const timer = setInterval(ring, 3000);
  return () => {
    clearInterval(timer);
    vibrate(0);
  };
}

/** «Динь-дилинь» — новое сообщение; мягкий одиночный — уведомление */
export function playSound(kind: "message" | "notification" = "message") {
  if (!soundEnabled() || !ctx || ctx.state !== "running") return;
  if (kind === "message") {
    tone(880, 0, 0.18, 0.12);
    tone(1320, 0.12, 0.28, 0.1);
  } else {
    tone(740, 0, 0.3, 0.08);
  }
}
