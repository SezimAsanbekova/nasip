/** Кнопка «Войти через Google» и разделитель «или» под ней. Обычная ссылка — работает и без JS. */

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function GoogleButton({ lang, label, divider }: { lang: string; label: string; divider: string }) {
  return (
    <div className="mt-7">
      <a
        href={`/api/auth/google/start?lang=${lang}`}
        className="flex w-full items-center justify-center gap-3 rounded-full border border-line bg-white px-6 py-3.5 text-[0.95rem] font-semibold text-navy shadow-sm transition-[border-color,box-shadow,translate] duration-300 hover:-translate-y-0.5 hover:border-rose/40 hover:shadow-md hover:shadow-rose/10 focus-visible:ring-4 focus-visible:ring-rose/15 focus-visible:outline-none"
      >
        <GoogleLogo />
        {label}
      </a>
      <div className="mt-6 flex items-center gap-3 text-xs font-semibold tracking-[0.12em] text-muted uppercase">
        <span className="h-px flex-1 bg-line" />
        {divider}
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}
