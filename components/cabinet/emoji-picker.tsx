"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Панель эмодзи для чата (как в мессенджерах): вкладки по темам и «Недавние».
 * Свой небольшой набор — без сторонних библиотек; недавние хранятся в браузере.
 */

const RECENT_KEY = "nasip-emoji-recent";

const GROUPS = [
  {
    key: "smileys",
    icon: "😊",
    items: "😊 🙂 😀 😃 😄 😁 😆 😅 😂 🤣 🥲 ☺️ 😇 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😜 🤪 😝 🤗 🤭 🫢 🤫 🤔 🫡 🤐 🤨 😐 😑 😶 🫥 😏 😒 🙄 😬 😮‍💨 😔 😪 😴 😷 🤒 🤕 🥴 😵 🤯 🥳 🥺 😟 🙁 ☹️ 😮 😯 😲 😳 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😠 🤓 😎 🤠",
  },
  {
    key: "hearts",
    icon: "❤️",
    items: "❤️ 🩷 🧡 💛 💚 🩵 💙 💜 🤎 🖤 🤍 💕 💞 💓 💗 💖 💘 💝 💟 ❣️ ❤️‍🩹 ❤️‍🔥 💌 🌹 🌸 💐 🌷 🌺 🌼 🌻",
  },
  {
    key: "hands",
    icon: "🤲",
    items: "🤲 🙏 👍 👎 👌 🤌 ✌️ 🤞 🫶 🤝 👏 🙌 👐 👋 🤚 ✋ 🖐️ 👆 👇 👈 👉 ☝️ 💪 ✍️ 🫰 🤙",
  },
  {
    key: "faith",
    icon: "🕌",
    items: "🕌 🕋 ☪️ 🌙 🌛 ⭐ 🌟 ✨ 📿 📖 🕯️ 🤲 🙏 🌄 🌅 🏔️ 🌿 🍃",
  },
  {
    key: "life",
    icon: "🏡",
    items: "🏡 🏠 👨‍👩‍👧 👨‍👩‍👧‍👦 👪 👶 🧒 👵 👴 💍 🎓 💼 📚 ✈️ 🚗 🏞️ 🌍 ⚽ 🏐 🏃 🧘 🎶 🎨 📷 🍳 🧁 🎂 🎁 🎉 🎈",
  },
  {
    key: "food",
    icon: "🍵",
    items: "🍵 ☕ 🫖 🥛 🍯 🍞 🥐 🥟 🍲 🍜 🥗 🍕 🍔 🍉 🍎 🍐 🍊 🍋 🍇 🍓 🍒 🍑 🥭 🍍 🥥 🍫 🍬 🍪 🍰 🍦",
  },
  {
    key: "nature",
    icon: "🌸",
    items: "☀️ 🌤️ ⛅ 🌧️ ⛈️ ❄️ ☃️ 🌈 🌊 🌲 🌳 🌴 🌵 🍀 🍁 🍂 🌾 🐎 🐑 🐈 🐕 🐦 🦋 🐝 🐞 🌕 🌙 ⭐ 🔥 💧",
  },
  {
    key: "signs",
    icon: "✅",
    items: "✅ ☑️ ✔️ ❌ ❗ ❓ ‼️ ⁉️ 💯 🔔 📌 📍 ⏰ ⌛ 🆗 🆕 ➕ ➖ 👀 💬 💭 🗓️ 📞 ✉️ 🔒 🎯 🏆 🥇 💡 💤",
  },
].map((g) => ({ ...g, items: g.items.split(" ") }));

export function EmojiPicker({ onPick, label }: { onPick: (emoji: string) => void; label: string }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<string>("smileys");
  const [recent, setRecent] = useState<string[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  // Недавние — из браузера при открытии
  const openPanel = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as string[];
      setRecent(saved);
      if (saved.length && tab === "smileys") setTab("recent");
    } catch {
      setRecent([]);
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const pick = (emoji: string) => {
    onPick(emoji);
    const next = [emoji, ...recent.filter((e) => e !== emoji)].slice(0, 24);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // без хранилища «недавние» просто не запоминаются
    }
  };

  const tabs = [...(recent.length ? [{ key: "recent", icon: "🕘", items: recent }] : []), ...GROUPS];
  const current = tabs.find((g) => g.key === tab) ?? tabs[0];

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : openPanel())}
        aria-label={label}
        aria-expanded={open}
        className={`flex h-12 w-12 items-center justify-center rounded-full text-2xl transition-colors ${open ? "bg-rose-soft" : "hover:bg-blush"}`}
      >
        <span aria-hidden="true">🙂</span>
      </button>
      {open ? (
        <div className="absolute bottom-full left-0 z-30 mb-2 w-[min(22rem,calc(100vw-2.5rem))] animate-fade-up overflow-hidden rounded-3xl bg-white shadow-2xl ring-1 ring-line">
          <div className="flex gap-0.5 overflow-x-auto border-b border-line bg-cream px-2 py-1.5">
            {tabs.map((g) => (
              <button
                key={g.key}
                type="button"
                onClick={() => setTab(g.key)}
                aria-pressed={g.key === current.key}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-lg transition-colors ${g.key === current.key ? "bg-rose-soft" : "hover:bg-blush"}`}
              >
                {g.icon}
              </button>
            ))}
          </div>
          <div className="grid max-h-60 grid-cols-8 gap-0.5 overflow-y-auto p-2">
            {current.items.map((e, i) => (
              <button key={`${e}-${i}`} type="button" onClick={() => pick(e)} className="flex aspect-square items-center justify-center rounded-xl text-2xl transition-transform hover:scale-110 hover:bg-blush">
                {e}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
