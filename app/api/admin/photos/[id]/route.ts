import { canViewSensitive } from "@/lib/admin/moderation";
import { getAdminIdentity } from "@/lib/auth/admin";
import { canAccessSection } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { readObject, sniffImageType } from "@/lib/storage";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Фото анкеты для модерации. Права проверяются на каждый запрос (ТЗ 5.1, защита от IDOR):
 * только администратор, а фото женщин — только сотрудница (ТЗ 2.1).
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/admin/photos/[id]">) {
  const { id } = await params;
  const admin = await getAdminIdentity();
  if (!admin || !canAccessSection(admin.role, "moderation")) return new Response(null, { status: 401 });
  if (!UUID_RE.test(id)) return new Response(null, { status: 404 });

  const photo = await prisma.profilePhoto.findUnique({
    where: { id },
    select: { storageKey: true, deletedAt: true, profile: { select: { genderId: true } } },
  });
  if (!photo || photo.deletedAt) return new Response(null, { status: 404 });
  if (!canViewSensitive(admin, photo.profile.genderId)) return new Response(null, { status: 403 });

  const data = await readObject(photo.storageKey);
  const type = data && sniffImageType(data);
  if (!data || !type) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
