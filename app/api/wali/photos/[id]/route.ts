import { getActiveUser } from "@/lib/auth/user";
import { prisma } from "@/lib/prisma";
import { readObject, sniffImageType } from "@/lib/storage";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Фото для вали: подопечного и тех, с кем у подопечного взаимная симпатия.
 * Фото женщин (кроме самой подопечной) — размытые: вали не участник знакомства.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/wali/photos/[id]">) {
  const { id } = await params;
  const user = await getActiveUser();
  if (!user) return new Response(null, { status: 401 });
  if (!UUID_RE.test(id)) return new Response(null, { status: 404 });

  const photo = await prisma.profilePhoto.findFirst({
    where: { id, deletedAt: null, status: "approved" },
    select: { storageKey: true, blurredStorageKey: true, profile: { select: { userId: true, genderId: true } } },
  });
  if (!photo) return new Response(null, { status: 404 });
  const ownerId = photo.profile.userId;

  const wards = (await prisma.waliRelationship.findMany({ where: { waliUserId: user.id, status: "active" }, select: { wardUserId: true } })).map((r) => r.wardUserId);
  const isWard = wards.includes(ownerId);
  const isPartner = !isWard && wards.length
    ? (await prisma.match.count({ where: { status: "active", OR: [{ userOneId: ownerId, userTwoId: { in: wards } }, { userTwoId: ownerId, userOneId: { in: wards } }] } })) > 0
    : false;
  if (!isWard && !isPartner) return new Response(null, { status: 403 });

  const key = !isWard && photo.profile.genderId === 2 && photo.blurredStorageKey ? photo.blurredStorageKey : photo.storageKey;
  const data = await readObject(key);
  const type = data && sniffImageType(data);
  if (!data || !type) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(data), { headers: { "Content-Type": type, "Content-Disposition": "inline", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
