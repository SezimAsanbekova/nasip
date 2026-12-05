import { canViewSensitive } from "@/lib/admin/moderation";
import { getAdminIdentity } from "@/lib/auth/admin";
import { canAccessSection } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { readObject, sniffImageType } from "@/lib/storage";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Селфи или документ для верификации (ТЗ 3.6). Только сотрудник раздела модерации;
 * документы женщин — только сотрудница. Истёкший документ (30 дней) не отдаётся.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/admin/verifications/[id]">) {
  const { id } = await params;
  const admin = await getAdminIdentity();
  if (!admin || !canAccessSection(admin.role, "moderation")) return new Response(null, { status: 401 });
  if (!UUID_RE.test(id)) return new Response(null, { status: 404 });

  const v = await prisma.userVerification.findUnique({
    where: { id },
    select: { storageKey: true, expiresAt: true, user: { select: { profile: { select: { genderId: true } } } } },
  });
  if (!v?.storageKey || (v.expiresAt && v.expiresAt < new Date())) return new Response(null, { status: 404 });
  if (!canViewSensitive(admin, v.user.profile?.genderId ?? null)) return new Response(null, { status: 403 });

  const data = await readObject(v.storageKey);
  const type = data && sniffImageType(data);
  if (!data || !type) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": type, "Content-Disposition": "inline", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
