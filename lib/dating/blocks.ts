import "server-only";
import { endCallsBetween } from "@/lib/calls/calls";
import { prisma } from "@/lib/prisma";

/**
 * Личная блокировка (ТЗ 3.13): заблокированный больше не видит анкету и не может писать и звонить.
 * Действует в обе стороны (анкеты скрыты друг от друга — visibleTo). Пара не удаляется:
 * после разблокировки переписку можно продолжить.
 */
export async function blockUser(userId: string, otherUserId: string, reason?: string) {
  if (userId === otherUserId) return false;
  const other = await prisma.user.findUnique({ where: { id: otherUserId }, select: { id: true } });
  if (!other) return false;
  await prisma.$transaction([
    prisma.userBlock.upsert({
      where: { blockerUserId_blockedUserId: { blockerUserId: userId, blockedUserId: otherUserId } },
      create: { blockerUserId: userId, blockedUserId: otherUserId, reason: reason?.slice(0, 255) || null },
      update: {},
    }),
    // Неотвеченные симпатии между ними гаснут
    prisma.profileLike.updateMany({ where: { senderUserId: otherUserId, receiverUserId: userId, status: "pending" }, data: { status: "declined" } }),
    prisma.profileLike.updateMany({ where: { senderUserId: userId, receiverUserId: otherUserId, status: "pending" }, data: { status: "withdrawn" } }),
  ]);
  // Идущий звонок между ними — сразу завершается
  await endCallsBetween(userId, otherUserId);
  return true;
}

export async function unblockUser(userId: string, otherUserId: string) {
  await prisma.userBlock.deleteMany({ where: { blockerUserId: userId, blockedUserId: otherUserId } });
}

/** Кого я заблокировал(а) — для настроек */
export async function listBlocked(userId: string) {
  const rows = await prisma.userBlock.findMany({
    where: { blockerUserId: userId },
    orderBy: { createdAt: "desc" },
    select: { blockedUserId: true, createdAt: true, blocked: { select: { waliName: true, profile: { select: { firstName: true, city: true, photos: { where: { deletedAt: null, status: "approved" }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1, select: { id: true } } } } } } },
  });
  return rows.map((r) => ({ userId: r.blockedUserId, name: r.blocked.profile?.firstName ?? r.blocked.waliName ?? "", city: r.blocked.profile?.city ?? null, photoId: r.blocked.profile?.photos[0]?.id ?? null, since: r.createdAt }));
}

/** Кто кого заблокировал в паре — для плашки в чате */
export async function blockState(userId: string, otherUserId: string) {
  const rows = await prisma.userBlock.findMany({ where: { OR: [{ blockerUserId: userId, blockedUserId: otherUserId }, { blockerUserId: otherUserId, blockedUserId: userId }] }, select: { blockerUserId: true } });
  return { byMe: rows.some((r) => r.blockerUserId === userId), byOther: rows.some((r) => r.blockerUserId === otherUserId) };
}
