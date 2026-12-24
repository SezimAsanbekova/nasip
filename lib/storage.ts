import "server-only";

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, get, put } from "@vercel/blob";

/**
 * Приватное хранилище фото и документов (ТЗ 5.1). Файлы никогда не отдаются
 * напрямую — только через route handler после проверки прав.
 *
 * Два драйвера с одним интерфейсом:
 *  - Vercel Blob (закрытый доступ, access: "private") — если задан BLOB_READ_WRITE_TOKEN (Vercel);
 *  - локальная папка STORAGE_DIR (по умолчанию ./storage) — для разработки на компьютере.
 * Ключ (storage_key в БД) одинаковый в обоих: в Blob это путь файла.
 * turbopackIgnore у fs-вызовов: локальная папка нужна только в разработке — без пометки
 * сборщик включил бы в серверный пакет весь проект (лимиты размера на Vercel).
 */
const useBlob = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const ROOT = path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR ?? "storage");

function validKey(key: string) {
  return /^[\w\-./]+$/.test(key) && !key.includes("..") && !key.startsWith("/");
}

/** Ключ → путь внутри ROOT. Ключи с «..», абсолютные пути и т.п. отклоняются. */
function resolveKey(key: string): string | null {
  if (!validKey(key)) return null;
  const full = path.resolve(ROOT, key);
  return full.startsWith(ROOT + path.sep) ? full : null;
}

export async function readObject(key: string): Promise<Buffer | null> {
  if (useBlob) {
    if (!validKey(key)) return null;
    try {
      const res = await get(key, { access: "private" });
      if (!res || res.statusCode !== 200) return null;
      return Buffer.from(await new Response(res.stream).arrayBuffer());
    } catch (error) {
      console.error("[storage] blob read failed", key, error);
      return null;
    }
  }
  const file = resolveKey(key);
  if (!file) return null;
  try {
    return await readFile(/*turbopackIgnore: true*/ file);
  } catch {
    return null;
  }
}

export async function writeObject(key: string, data: Buffer): Promise<void> {
  if (useBlob) {
    if (!validKey(key)) throw new Error(`invalid storage key: ${key}`);
    await put(key, data, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: sniffImageType(data) ?? "application/octet-stream" });
    return;
  }
  const file = resolveKey(key);
  if (!file) throw new Error(`invalid storage key: ${key}`);
  await mkdir(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ file, data);
}

export async function deleteObject(key: string): Promise<void> {
  if (useBlob) {
    if (!validKey(key)) return;
    try {
      await del(key);
    } catch (error) {
      console.error("[storage] blob delete failed", key, error);
    }
    return;
  }
  const file = resolveKey(key);
  if (file) await rm(/*turbopackIgnore: true*/ file, { force: true });
}

/** Тип по сигнатуре файла: расширению в ключе не доверяем. */
export function sniffImageType(data: Buffer): string | null {
  if (data.subarray(0, 4).toString("ascii") === "RIFF" && data.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  return null;
}
