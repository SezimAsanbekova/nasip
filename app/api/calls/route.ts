import { getActiveUser } from "@/lib/auth/user";
import { myCalls } from "@/lib/calls/calls";

/** Опрос из кабинета: входящий звонок, мой идущий звонок, звонки подопечных (для вали). */
export async function GET() {
  const user = await getActiveUser();
  if (!user) return Response.json({ incoming: null, active: null, ward: [] }, { status: 401 });
  return Response.json(await myCalls(user.id), { headers: { "Cache-Control": "no-store" } });
}
