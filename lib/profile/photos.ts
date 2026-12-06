import "server-only";

import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { getSettingNumber } from "@/lib/settings";
import { deleteObject, writeObject } from "@/lib/storage";
import { listPhotos, wasSubmitted, type WizardPhoto } from "./wizard";

/**
 * Фото анкеты (ТЗ 3.5): 1–5 фото, JPG/PNG/WEBP до 10 МБ. Сервер поворачивает фото
 * по EXIF, удаляет все метаданные (в т.ч. геолокацию), уменьшает до 1600 px и
 * пересохраняет в WEBP. Рядом — размытая копия для показа до взаимной симпатии.
 * Проверка — модератором (фото женщин — только сотрудницы); AI-проверка пока не подключена.
 */

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_PHOTOS = 5;
const MIN_SIDE = 400;
const ACCEPTED = new Set(["jpeg", "png", "webp"]);

export type PhotoError = "type" | "size" | "limit" | "duplicate" | "too_small" | "failed";
export type PhotoResult = { ok: true; photos: WizardPhoto[] } | { ok: false; error: PhotoError };

async function ownProfile(userId: string) {
  return prisma.profile.findUnique({ where: { userId }, select: { id: true, user: { select: { status: true } } } });
}

/** Сколько у анкеты фото с учётом отклонённых (они занимают место, пока их не удалят — как и триггер БД). */
const activeCount = (profileId: string) => prisma.profilePhoto.count({ where: { profileId, deletedAt: null } });

export async function uploadPhoto(userId: string, file: Buffer): Promise<PhotoResult> {
  const profile = await ownProfile(userId);
  if (!profile || profile.user.status !== "active") return { ok: false, error: "failed" };
  if (file.length > MAX_PHOTO_BYTES) return { ok: false, error: "size" };
  if ((await activeCount(profile.id)) >= MAX_PHOTOS) return { ok: false, error: "limit" };

  // Тип — по содержимому файла, а не по расширению
  let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>>;
  try {
    meta = await sharp(file).metadata();
  } catch {
    return { ok: false, error: "type" };
  }
  if (!meta.format || !ACCEPTED.has(meta.format)) return { ok: false, error: "type" };
  // С учётом поворота по EXIF (у телефонов ширина и высота часто переставлены)
  const swap = (meta.orientation ?? 1) >= 5;
  const width = (swap ? meta.height : meta.width) ?? 0;
  const height = (swap ? meta.width : meta.height) ?? 0;
  if (Math.min(width, height) < MIN_SIDE) return { ok: false, error: "too_small" };

  // Тот же файл в другой анкете — признак чужого фото (ТЗ 3.5: «дубликат чужого фото»)
  const contentHash = createHash("sha256").update(file).digest("hex");
  const duplicate = await prisma.profilePhoto.findFirst({ where: { contentHash, deletedAt: null }, select: { id: true } });
  if (duplicate) return { ok: false, error: "duplicate" };

  let main: { data: Buffer; info: { width: number; height: number } };
  let blurred: Buffer;
  try {
    // sharp по умолчанию не переносит EXIF/GPS в результат
    main = await sharp(file).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
    blurred = await sharp(main.data).resize({ width: 480, height: 480, fit: "inside" }).blur(28).webp({ quality: 60 }).toBuffer();
  } catch {
    return { ok: false, error: "type" };
  }

  const key = `photos/${profile.id}/${randomUUID()}`;
  await writeObject(`${key}.webp`, main.data);
  await writeObject(`${key}-blur.webp`, blurred);

  try {
    const submitted = await wasSubmitted(profile.id);
    const sla = (await getSettingNumber("profile_moderation_sla_hours")) ?? 24;
    await prisma.$transaction(async (tx) => {
      const hasPrimary = await tx.profilePhoto.count({ where: { profileId: profile.id, deletedAt: null, isPrimary: true } });
      const last = await tx.profilePhoto.aggregate({ where: { profileId: profile.id, deletedAt: null }, _max: { sortOrder: true } });
      const photo = await tx.profilePhoto.create({
        data: {
          profileId: profile.id,
          storageKey: `${key}.webp`,
          blurredStorageKey: `${key}-blur.webp`,
          width: main.info.width,
          height: main.info.height,
          sortOrder: (last._max.sortOrder ?? -1) + 1,
          isPrimary: hasPrimary === 0,
          contentHash,
        },
        select: { id: true },
      });
      // До первой отправки анкеты фото ждёт её; после — сразу на проверку
      if (submitted) {
        await tx.moderationQueue.create({
          data: { entityType: "photo", entityId: photo.id, source: "new_photo", dueAt: new Date(Date.now() + sla * 3600_000) },
        });
      }
    });
  } catch (error) {
    await deleteObject(`${key}.webp`);
    await deleteObject(`${key}-blur.webp`);
    // Триггер «не больше 5 фото» при одновременных загрузках
    if (error instanceof Error && error.message.includes("5 active photos")) return { ok: false, error: "limit" };
    throw error;
  }
  return { ok: true, photos: await listPhotos(profile.id) };
}

export async function removePhoto(userId: string, photoId: string): Promise<PhotoResult> {
  const profile = await ownProfile(userId);
  if (!profile) return { ok: false, error: "failed" };
  const photo = await prisma.profilePhoto.findFirst({
    where: { id: photoId, profileId: profile.id, deletedAt: null },
    select: { id: true, isPrimary: true, storageKey: true, blurredStorageKey: true },
  });
  if (!photo) return { ok: true, photos: await listPhotos(profile.id) };

  await prisma.$transaction(async (tx) => {
    await tx.profilePhoto.update({ where: { id: photo.id }, data: { deletedAt: new Date(), isPrimary: false } });
    // Удалённое фото больше не нужно проверять
    await tx.moderationQueue.deleteMany({ where: { entityType: "photo", entityId: photo.id, status: { not: "completed" } } });
    if (photo.isPrimary) {
      // Главным становится следующее: сначала одобренные, потом по порядку
      const next = await tx.profilePhoto.findFirst({
        where: { profileId: profile.id, deletedAt: null, status: { not: "rejected" } },
        orderBy: [{ status: "asc" }, { sortOrder: "asc" }],
        select: { id: true },
      });
      if (next) await tx.profilePhoto.update({ where: { id: next.id }, data: { isPrimary: true } });
    }
    const approved = await tx.profilePhoto.count({ where: { profileId: profile.id, deletedAt: null, status: "approved" } });
    await tx.profile.update({ where: { id: profile.id }, data: { hasPhoto: approved > 0 } });
  });
  // Человек удалил фото — файл больше не храним
  await deleteObject(photo.storageKey);
  if (photo.blurredStorageKey) await deleteObject(photo.blurredStorageKey);
  return { ok: true, photos: await listPhotos(profile.id) };
}

export async function makePrimary(userId: string, photoId: string): Promise<PhotoResult> {
  const profile = await ownProfile(userId);
  if (!profile) return { ok: false, error: "failed" };
  const photo = await prisma.profilePhoto.findFirst({ where: { id: photoId, profileId: profile.id, deletedAt: null, status: { not: "rejected" } }, select: { id: true } });
  if (photo) {
    await prisma.$transaction([
      prisma.profilePhoto.updateMany({ where: { profileId: profile.id, isPrimary: true }, data: { isPrimary: false } }),
      prisma.profilePhoto.update({ where: { id: photo.id }, data: { isPrimary: true } }),
    ]);
  }
  return { ok: true, photos: await listPhotos(profile.id) };
}

/** Файл своего фото для владельца анкеты. */
export async function ownPhotoKey(userId: string, photoId: string) {
  const photo = await prisma.profilePhoto.findFirst({
    where: { id: photoId, deletedAt: null, profile: { userId } },
    select: { storageKey: true },
  });
  return photo?.storageKey ?? null;
}
