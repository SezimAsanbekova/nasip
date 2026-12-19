/**
 * Фоновые задачи сервера (только Node.js, один раз на процесс — при горячей перезагрузке не дублируются):
 *  - рассылка уведомлений (e-mail, push) — раз в 10 секунд;
 *  - окончательное удаление аккаунтов, у которых прошли 30 дней, — раз в час.
 * На Vercel (serverless) такие циклы ненадёжны: там рассылку запускают сами запросы
 * (kickDispatch через after()), а удаление — расписание /api/cron/maintenance (vercel.json).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const g = globalThis as { __nasipDispatch?: ReturnType<typeof setInterval>; __nasipDeletion?: ReturnType<typeof setInterval> };
  if (!g.__nasipDispatch) {
    const { dispatchPending } = await import("./lib/notifications/dispatch");
    g.__nasipDispatch = setInterval(() => void dispatchPending().catch(() => {}), 10_000);
  }
  if (!g.__nasipDeletion) {
    const { processDueDeletions } = await import("./lib/account/deletion");
    setTimeout(() => void processDueDeletions().catch(() => {}), 30_000);
    g.__nasipDeletion = setInterval(() => void processDueDeletions().catch(() => {}), 60 * 60_000);
  }
}
