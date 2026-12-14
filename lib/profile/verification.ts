import "server-only";

import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { getSettingNumber } from "@/lib/settings";
import { deleteObject, writeObject } from "@/lib/storage";

/**
 * Проверка личности (ТЗ 3.6): селфи с жестом (открытая ладонь у лица), снятое камерой
 * прямо на сайте. Модератор сравнивает его с главным фото анкеты (селфи женщин — только
 * сотрудницы) и при одобрении ставит значок «Проверен». Файл удаляется через 30 дней.
 */

export const MAX_SELFIE_BYTES = 10 * 1024 * 1024;
/** Не больше 3 попыток за сутки — чтобы не засыпать модераторов */
const DAILY_ATTEMPTS = 3;

export type SelfieError = "type" | "size" | "pending" | "verified" | "no_profile" | "no_photo" | "too_many" | "failed";

export type VerificationState =
  | { kind: "verified" }
  | { kind: "pending"; at: Date }
  | { kind: "needs_profile" }
  | { kind: "ready"; rejected: { reason: string | null } | null };

export async function getVerificationState(userId: string): Promise<VerificationState> {
  const [profile, last] = await Promise.all([
    prisma.profile.findUnique({
      where: { userId },
      select: { isVerified: true, currentVersion: true, _count: { select: { photos: { where: { deletedAt: null, status: { not: "rejected" } } } } } },
    }),
    prisma.userVerification.findFirst({ where: { userId, type: "selfie" }, orderBy: { createdAt: "desc" }, select: { status: true, createdAt: true, rejectionReason: true } }),
  ]);
  if (profile?.isVerified) return { kind: "verified" };
  if (last?.status === "pending") return { kind: "pending", at: last.createdAt };
  // Сравнивать не с чем, пока нет отправленной анкеты с фото
  if (!profile || profile.currentVersion === 0 || profile._count.photos === 0) return { kind: "needs_profile" };
  return { kind: "ready", rejected: last?.status === "rejected" ? { reason: last.rejectionReason } : null };
}

export async function submitSelfie(userId: string, file: Buffer): Promise<{ ok: true } | { ok: false; error: SelfieError }> {
  if (file.length > MAX_SELFIE_BYTES) return { ok: false, error: "size" };
  const state = await getVerificationState(userId);
  if (state.kind === "verified") return { ok: false, error: "verified" };
  if (state.kind === "pending") return { ok: false, error: "pending" };
  if (state.kind === "needs_profile") return { ok: false, error: "no_photo" };

  const since = new Date(Date.now() - 86_400_000);
  if ((await prisma.userVerification.count({ where: { userId, type: "selfie", createdAt: { gte: since } } })) >= DAILY_ATTEMPTS) return { ok: false, error: "too_many" };

  // Как и фото анкеты: поворот по EXIF, без метаданных, не больше 1600 px, WEBP
  let image: Buffer;
  try {
    const meta = await sharp(file).metadata();
    if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) return { ok: false, error: "type" };
    image = await sharp(file).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
  } catch {
    return { ok: false, error: "type" };
  }

  const key = `verifications/${userId}/${randomUUID()}.webp`;
  await writeObject(key, image);
  const sla = (await getSettingNumber("profile_moderation_sla_hours")) ?? 24;
  try {
    await prisma.$transaction(async (tx) => {
      const v = await tx.userVerification.create({ data: { userId, type: "selfie", storageKey: key }, select: { id: true } });
      await tx.moderationQueue.create({ data: { entityType: "verification", entityId: v.id, source: "selfie", dueAt: new Date(Date.now() + sla * 3600_000) } });
    });
  } catch (error) {
    await deleteObject(key);
    throw error;
  }
  return { ok: true };
}
