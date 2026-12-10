/**
 * Фоновая рассылка уведомлений (e-mail, push): раз в 10 секунд — только на сервере Node.js.
 * Один цикл на процесс (при горячей перезагрузке в разработке не дублируется).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const g = globalThis as { __nasipDispatch?: ReturnType<typeof setInterval> };
  if (g.__nasipDispatch) return;
  const { dispatchPending } = await import("./lib/notifications/dispatch");
  g.__nasipDispatch = setInterval(() => void dispatchPending().catch(() => {}), 10_000);
}
