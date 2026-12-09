import { getActiveUser } from "@/lib/auth/user";
import { callState } from "@/lib/calls/calls";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Состояние звонка для экрана звонка (опрос раз в 2 секунды). Каждый опрос продвигает серверный таймер. */
export async function GET(_request: Request, { params }: RouteContext<"/api/calls/[id]">) {
  const { id } = await params;
  const user = await getActiveUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!UUID_RE.test(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const state = await callState(user.id, id);
  if (!state) return Response.json({ error: "not_found" }, { status: 404 });
  return Response.json(state, { headers: { "Cache-Control": "no-store" } });
}
