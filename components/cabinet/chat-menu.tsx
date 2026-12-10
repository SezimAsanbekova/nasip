"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { blockAction, unblockAction } from "@/app/[lang]/cabinet/block-actions";
import { closeChatAction } from "@/app/[lang]/cabinet/chats/actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import { isWallpaper } from "@/lib/chat/wallpapers";
import { ReportButton } from "./candidate-actions";
import { WALLPAPER_EVENT, WallpaperPicker } from "./wallpaper-picker";

/** Меню «⋯» в шапке чата: фон, пожаловаться, заблокировать, завершить знакомство. */
export function ChatMenu({ lang, chatId, profileId, otherUserId, name, t, candidates, blockTexts, blockedByMe, wallpaper, canWrite }: { lang: string; chatId: string; profileId: string; otherUserId: string; name: string; t: Dictionary["chat"]; candidates: Dictionary["candidates"]; blockTexts: Dictionary["block"]; blockedByMe: boolean; wallpaper: string | null; canWrite: boolean }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [report, setReport] = useState(false);
  const [picker, setPicker] = useState(false);
  const [block, setBlock] = useState(false);
  const router = useRouter();
  const [currentWallpaper, setCurrentWallpaper] = useState(isWallpaper(wallpaper) ? wallpaper : "default");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const on = (e: Event) => setCurrentWallpaper((e as CustomEvent<string>).detail as typeof currentWallpaper);
    window.addEventListener(WALLPAPER_EVENT, on);
    return () => window.removeEventListener(WALLPAPER_EVENT, on);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="…" className="flex h-10 w-10 items-center justify-center rounded-full text-navy/70 transition-colors hover:bg-blush hover:text-rose">
        <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden="true">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {open ? (
        <div className="absolute top-full right-0 z-30 mt-2 w-56 overflow-hidden rounded-2xl bg-white p-1.5 shadow-xl ring-1 ring-line">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setPicker(true);
            }}
            className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-navy hover:bg-blush"
          >
            {t.wallpaper.menu}
          </button>
          <button type="button" onClick={() => {
              setOpen(false);
              setReport(true);
            }} className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-navy hover:bg-blush">
            {t.report}
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              if (blockedByMe) void unblockAction(otherUserId).then(() => router.refresh());
              else setBlock(true);
            }}
            className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-rose-dark hover:bg-rose-soft"
          >
            {blockedByMe ? blockTexts.unblock : blockTexts.block}
          </button>
          <button type="button" onClick={() => {
              setOpen(false);
              setConfirm(true);
            }} className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-rose-dark hover:bg-rose-soft">
            {t.close}
          </button>
        </div>
      ) : null}
      {/* Окна — порталом в <body>: шапка чата с размытием фона иначе «запирает» их внутри себя */}
      {picker
        ? createPortal(
            <WallpaperPicker
              chatId={chatId}
              current={currentWallpaper}
              canShare={canWrite}
              t={t.wallpaper}
              onClose={() => {
                setPicker(false);
              }}
            />,
            document.body,
          )
        : null}
      {confirm ? createPortal(
        <ConfirmDialog
          title={t.closeTitle}
          text={t.closeText}
          confirmLabel={t.close}
          cancelLabel={t.cancel}
          danger
          icon="alert"
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            void closeChatAction(lang, chatId);
          }}
        />,
        document.body,
      ) : null}
      {block
        ? createPortal(
            <ConfirmDialog
              title={blockTexts.title.replace("{name}", name)}
              text={blockTexts.text}
              confirmLabel={blockTexts.block}
              cancelLabel={blockTexts.cancel}
              danger
              icon="alert"
              onCancel={() => setBlock(false)}
              onConfirm={() => {
                setBlock(false);
                void blockAction(otherUserId).then(() => router.refresh());
              }}
            />,
            document.body,
          )
        : null}
      {report ? createPortal(<ReportButton profileId={profileId} name={name} t={candidates} startOpen onClose={() => setReport(false)} />, document.body) : null}
    </div>
  );
}
