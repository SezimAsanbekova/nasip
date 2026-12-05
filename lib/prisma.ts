import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/lib/generated/prisma/client";

/**
 * Отпечаток схемы: список моделей сгенерированного клиента. Если после
 * `prisma migrate` модели изменились, dev-сервер не должен держать старый клиент.
 */
const SCHEMA_FINGERPRINT = Object.keys(Prisma.ModelName).join(",");

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; prismaFingerprint?: string };

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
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
