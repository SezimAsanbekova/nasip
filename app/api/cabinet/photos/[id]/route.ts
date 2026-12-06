import { getUserIdentity } from "@/lib/auth/user";
import { ownPhotoKey } from "@/lib/profile/photos";
import { readObject, sniffImageType } from "@/lib/storage";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Своё фото для владельца анкеты. Чужие фото отсюда не отдаются (защита от IDOR). */
export async function GET(_request: Request, { params }: RouteContext<"/api/cabinet/photos/[id]">) {
  const { id } = await params;
  const user = await getUserIdentity();
  if (!user) return new Response(null, { status: 401 });
  if (!UUID_RE.test(id)) return new Response(null, { status: 404 });

  const key = await ownPhotoKey(user.id, id);
  const data = key ? await readObject(key) : null;
  const type = data && sniffImageType(data);
  if (!data || !type) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": type, "Content-Disposition": "inline", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
