import "server-only";

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Приватное хранилище фото и документов (ТЗ 5.1). Файлы никогда не отдаются
 * напрямую — только через route handler после проверки прав.
 * Сейчас — локальная папка (STORAGE_DIR, по умолчанию ./storage); для продакшена
 * этот модуль заменяется S3-драйвером с тем же интерфейсом.
 */
const ROOT = path.resolve(process.env.STORAGE_DIR ?? "storage");

/** Ключ → путь внутри ROOT. Ключи с «..», абсолютные пути и т.п. отклоняются. */
function resolveKey(key: string): string | null {
  if (!/^[\w\-./]+$/.test(key) || key.includes("..")) return null;
  const full = path.resolve(ROOT, key);
  return full.startsWith(ROOT + path.sep) ? full : null;
}

export async function readObject(key: string): Promise<Buffer | null> {
  const file = resolveKey(key);
  if (!file) return null;
  try {
    return await readFile(file);
  } catch {
    return null;
  }
}

export async function writeObject(key: string, data: Buffer): Promise<void> {
  const file = resolveKey(key);
  if (!file) throw new Error(`invalid storage key: ${key}`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, data);
}

export async function deleteObject(key: string): Promise<void> {
  const file = resolveKey(key);
  if (file) await rm(file, { force: true });
}

/** Тип по сигнатуре файла: расширению в ключе не доверяем. */
export function sniffImageType(data: Buffer): string | null {
  if (data.subarray(0, 4).toString("ascii") === "RIFF" && data.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  return null;
}
