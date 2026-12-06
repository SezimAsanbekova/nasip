import "server-only";

import { statSync } from "node:fs";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/lib/generated/prisma/client";

/**
 * Отпечаток схемы для dev: время генерации клиента (+ список моделей). После
 * `prisma migrate` / `generate` (новые таблицы, поля, значения enum) dev-сервер
 * не должен держать в памяти старый клиент.
 */
function schemaFingerprint() {
  const models = Object.keys(Prisma.ModelName).join(",");
  if (process.env.NODE_ENV === "production") return models;
  try {
    return `${models}@${statSync(join(process.cwd(), "lib/generated/prisma/client.ts")).mtimeMs}`;
  } catch {
    return models;
  }
}
const SCHEMA_FINGERPRINT = schemaFingerprint();

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; prismaFingerprint?: string };

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  // Сессия БД — в UTC: адаптер передаёт и читает время без смещения пояса. При поясе
  // сервера Asia/Bishkek все даты из приложения уезжали на 6 часов назад, и сравнения
  // с now() в SQL (просрочка, блокировка элемента очереди модерации) ломались.
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, options: "-c TimeZone=UTC" }) });
}

function getClient() {
  const cached = globalForPrisma.prisma;
  if (cached && globalForPrisma.prismaFingerprint === SCHEMA_FINGERPRINT) return cached;
  // Схема изменилась (hot reload после миграции) — закрываем старый пул соединений
  if (cached) void cached.$disconnect().catch(() => undefined);
  return createPrismaClient();
}

// Один экземпляр на процесс: в dev hot-reload иначе создаёт новые пулы соединений.
export const prisma = process.env.NODE_ENV === "production" ? createPrismaClient() : getClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaFingerprint = SCHEMA_FINGERPRINT;
}
