"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Снимок с камеры прямо на сайте (getUserMedia). Браузер сам спросит разрешение.
 * Работает только по HTTPS или на localhost — это ограничение браузеров.
 */

type Texts = { cameraTitle: string; cameraHint: string; shoot: string; retake: string; usePhoto: string; close: string; cameraDenied: string; cameraMissing: string };

export function CameraCapture({ t, onCapture, onClose }: { t: Texts; onCapture: (file: File) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // Нет поддержки камеры в браузере — известно сразу, без эффекта
  const [unsupported] = useState(() => typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia);
  const [failure, setError] = useState<string | null>(null);
  const error = unsupported ? t.cameraMissing : failure;
  const [shot, setShot] = useState<{ url: string; blob: Blob } | null>(null);

  // Включаем камеру при открытии и обязательно выключаем при закрытии
  useEffect(() => {
    let cancelled = false;
    if (unsupported) return;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
      .then((stream) => {
        if (cancelled) return stream.getTracks().forEach((track) => track.stop());
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      })
      .catch((e: unknown) => setError(e instanceof DOMException && e.name === "NotFoundError" ? t.cameraMissing : t.cameraDenied));
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, [unsupported, t.cameraDenied, t.cameraMissing]);

  useEffect(() => () => (shot ? URL.revokeObjectURL(shot.url) : undefined), [shot]);

  // Закрытие по Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const shoot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // Превью зеркальное (как в зеркале), а снимок сохраняем как есть — так его увидят другие
    ctx.drawImage(video, 0, 0);
    canvas.toBlob((blob) => blob && setShot({ url: URL.createObjectURL(blob), blob }), "image/jpeg", 0.92);
  };

  const use = () => {
    if (!shot) return;
    onCapture(new File([shot.blob], "camera.jpg", { type: "image/jpeg" }));
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={t.cameraTitle} className="fixed inset-0 z-50 flex items-center justify-center bg-navy/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md animate-fade-up rounded-[2rem] bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-lg font-bold text-navy">{t.cameraTitle}</h3>
          <button type="button" onClick={onClose} className="rounded-full px-3 py-1.5 text-sm font-semibold text-muted transition-colors hover:bg-blush hover:text-navy">
            {t.close}
          </button>
        </div>

        <div className="relative mt-4 aspect-[3/4] overflow-hidden rounded-3xl bg-navy/90">
          {error ? (
            <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm leading-relaxed text-white/90">{error}</p>
          ) : shot ? (
            // eslint-disable-next-line @next/next/no-img-element -- локальный снимок (blob:), не с сервера
            <img src={shot.url} alt="" className="h-full w-full object-cover" />
          ) : (
            <video ref={videoRef} autoPlay playsInline muted className="h-full w-full -scale-x-100 object-cover" />
          )}
          {!error && !shot ? <div className="pointer-events-none absolute inset-[18%_22%] rounded-[50%] border-2 border-dashed border-white/60" /> : null}
        </div>
        {!error ? <p className="mt-3 text-center text-xs text-muted">{t.cameraHint}</p> : null}

        <div className="mt-4 flex flex-col gap-2">
          {error ? null : shot ? (
            <>
              <button type="button" onClick={use} className="w-full rounded-full bg-rose-btn px-6 py-3 font-bold text-white shadow-lg shadow-rose-btn/25 transition-colors hover:bg-rose-btn-hover">
                {t.usePhoto}
              </button>
              <button type="button" onClick={() => setShot(null)} className="w-full rounded-full px-6 py-2.5 text-sm font-semibold text-muted transition-colors hover:text-navy">
                {t.retake}
              </button>
            </>
          ) : (
            <button type="button" onClick={shoot} className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-4 border-rose-soft bg-rose-btn shadow-lg shadow-rose-btn/30 transition-transform hover:scale-105" aria-label={t.shoot}>
              <span className="h-6 w-6 rounded-full bg-white" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
