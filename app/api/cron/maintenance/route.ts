import { timingSafeEqual } from "node:crypto";
import { processDueDeletions } from "@/lib/account/deletion";
import { dispatchPending } from "@/lib/notifications/dispatch";

/**
 * Обслуживание по расписанию (Vercel Cron, vercel.json): на serverless нет фонового цикла
 * из instrumentation.ts, поэтому раз в сутки:
 *  - окончательно удаляем аккаунты, у которых прошли 30 дней;
 *  - досылаем уведомления, которые никто не подобрал.
 * Vercel присылает заголовок Authorization: Bearer <CRON_SECRET>.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (!secret || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return Response.json({ ok: false }, { status: 401 });
  }
  await processDueDeletions();
  await dispatchPending();
  return Response.json({ ok: true });
}
