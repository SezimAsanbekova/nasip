import "server-only";

import { photosPrivate, PRIVACY_SELECT } from "@/lib/profile/privacy";
import { ageFrom } from "@/lib/cabinet";
import { prisma } from "@/lib/prisma";
import { visibleTo, type Viewer } from "./candidates";

/**
 * Симпатии (ТЗ 3.7, 3.9): «Мной интересуются», «Я проявил(а) интерес», «Взаимные».
 * Показываем только анкеты, которые этому человеку по-прежнему видны (не заблокированы, не скрыты).
 * Неотвеченная симпатия старше срока (expires_at) считается истёкшей.
 */

export type LikesTab = "incoming" | "sent" | "mutual";

const PERSON_SELECT = {
  id: true,
  userId: true,
  firstName: true,
  city: true,
  genderId: true,
  isVerified: true,
  privacySettings: PRIVACY_SELECT,
  user: { select: { dateOfBirth: true } },
  region: { select: { translations: { select: { languageCode: true, name: true } } } },
  photos: { where: { deletedAt: null, status: "approved" as const }, orderBy: [{ isPrimary: "desc" as const }, { sortOrder: "asc" as const }], take: 1, select: { id: true } },
};

export type LikeItem = {
  profileId: string;
  userId: string;
  firstName: string;
  age: number | null;
  place: string | null;
  isVerified: boolean;
  photoId: string | null;
  blurred: boolean;
  message: string | null;
  at: Date;
  /** Для «Я проявил(а) интерес»: ждёт ответа / не готов(а) / истекло */
  state?: "pending" | "declined" | "expired";
};

export async function getLikeCounts(userId: string) {
  const now = new Date();
  const [incoming, mutual] = await Promise.all([
    prisma.profileLike.count({ where: { receiverUserId: userId, status: "pending", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] } }),
    prisma.match.count({ where: { status: "active", OR: [{ userOneId: userId }, { userTwoId: userId }] } }),
  ]);
  return { incoming, mutual };
}

export async function listLikes(viewer: Viewer, userId: string, tab: LikesTab, lang: string): Promise<LikeItem[]> {
  const now = new Date();
  const visible = visibleTo({ id: viewer.id, userId, genderId: viewer.genderId });
  const hidden = new Set((await prisma.hiddenProfile.findMany({ where: { userId }, select: { targetUserId: true } })).map((h) => h.targetUserId));
  const matchedWith = new Set(
    (await prisma.match.findMany({ where: { status: "active", OR: [{ userOneId: userId }, { userTwoId: userId }] }, select: { userOneId: true, userTwoId: true } })).map((m) =>
      m.userOneId === userId ? m.userTwoId : m.userOneId,
    ),
  );

  let rows: { otherUserId: string; message: string | null; at: Date; state?: LikeItem["state"] }[];
  if (tab === "incoming") {
    const likes = await prisma.profileLike.findMany({
      where: { receiverUserId: userId, status: "pending", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      orderBy: { updatedAt: "desc" },
      select: { senderUserId: true, message: true, updatedAt: true },
    });
    rows = likes.map((l) => ({ otherUserId: l.senderUserId, message: l.message, at: l.updatedAt }));
  } else if (tab === "sent") {
    const likes = await prisma.profileLike.findMany({
      where: { senderUserId: userId, status: { in: ["pending", "declined", "expired"] } },
      orderBy: { updatedAt: "desc" },
      select: { receiverUserId: true, message: true, updatedAt: true, status: true, expiresAt: true },
    });
    rows = likes.map((l) => ({
      otherUserId: l.receiverUserId,
      message: l.message,
      at: l.updatedAt,
      // Отказ показываем нейтрально, без слова «отказ» (ТЗ 3.9)
      state: l.status === "declined" ? "declined" : l.status === "expired" || (l.expiresAt && l.expiresAt <= now) ? "expired" : "pending",
    }));
  } else {
    const matches = await prisma.match.findMany({
      where: { status: "active", OR: [{ userOneId: userId }, { userTwoId: userId }] },
      orderBy: { matchedAt: "desc" },
      select: { userOneId: true, userTwoId: true, matchedAt: true },
    });
    rows = matches.map((m) => ({ otherUserId: m.userOneId === userId ? m.userTwoId : m.userOneId, message: null, at: m.matchedAt }));
  }

  // Во «Мной интересуются» не показываем тех, с кем уже пара и кого человек скрыл
  if (tab === "incoming") rows = rows.filter((r) => !matchedWith.has(r.otherUserId) && !hidden.has(r.otherUserId));
  if (!rows.length) return [];

  const profiles = await prisma.profile.findMany({
    where: { AND: [visible, { userId: { in: rows.map((r) => r.otherUserId) } }] },
    select: PERSON_SELECT,
  });
  const byUser = new Map(profiles.map((p) => [p.userId, p]));

  return rows.flatMap((r) => {
    const p = byUser.get(r.otherUserId);
    if (!p) return [];
    const region = p.region?.translations.find((t) => t.languageCode === lang)?.name ?? null;
    return [
      {
        profileId: p.id,
        userId: p.userId,
        firstName: p.firstName,
        age: ageFrom(p.user.dateOfBirth),
        place: [...new Set([p.city, region].filter((v): v is string => Boolean(v)))].join(", ") || null,
        isVerified: p.isVerified,
        photoId: p.photos[0]?.id ?? null,
        // Фото девушек (и мужчин, кто так выбрал) открываются только при взаимной симпатии
        blurred: photosPrivate(p.genderId, p.privacySettings) && !matchedWith.has(p.userId),
        message: r.message,
        at: r.at,
        state: r.state,
      },
    ];
  });
}
