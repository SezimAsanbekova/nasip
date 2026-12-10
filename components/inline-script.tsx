"use client";

/**
 * Встроенный скрипт, который выполняется до первой отрисовки (при загрузке страницы).
 * На сервере — обычный script, в браузере — text/plain: React не ругается на script внутри компонента,
 * а suppressHydrationWarning прощает разницу в type (рекомендация Next.js «Preventing flash»).
 */
export function InlineScript({ html }: { html: string }) {
  return <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}
