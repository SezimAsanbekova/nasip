import { getActiveUser } from "@/lib/auth/user";
import { getViewer, visibleTo } from "@/lib/dating/candidates";
import { prisma } from "@/lib/prisma";
import { photosPrivate, PRIVACY_SELECT } from "@/lib/profile/privacy";
import { readObject, sniffImageType } from "@/lib/storage";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Фото кандидата (ТЗ 3.5, 5.1). Права — на каждый запрос: смотрит пользователь с опубликованной
 * анкетой, фото одобрено, кандидат ему виден. Фото женщин (и мужчин, включивших приватность) —
 * размытые до взаимной симпатии.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/photos/[id]">) {
  const { id } = await params;
  const user = await getActiveUser();
  if (!user) return new Response(null, { status: 401 });
  if (!UUID_RE.test(id)) return new Response(null, { status: 404 });

  const viewer = await getViewer(user.id);
  if (!viewer?.active) return new Response(null, { status: 403 });

  const photo = await prisma.profilePhoto.findFirst({
    where: { id, deletedAt: null, status: "approved", profile: visibleTo({ id: viewer.id, userId: user.id, genderId: viewer.genderId, paused: viewer.paused }) },
    select: { storageKey: true, blurredStorageKey: true, profile: { select: { userId: true, genderId: true, privacySettings: PRIVACY_SELECT } } },
  });
  if (!photo) return new Response(null, { status: 404 });

  let blurred = false;
  if (photosPrivate(photo.profile.genderId, photo.profile.privacySettings)) {
    const [userOneId, userTwoId] = [user.id, photo.profile.userId].sort();
    const match = await prisma.match.count({ where: { userOneId, userTwoId, status: "active" } });
    blurred = match === 0;
  }
  const key = blurred && photo.blurredStorageKey ? photo.blurredStorageKey : photo.storageKey;
  const data = await readObject(key);
  const type = data && sniffImageType(data);
  if (!data || !type) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": "inline",
      // Подписанной ссылки нет, поэтому не кэшируем: права проверяются на каждый показ
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
