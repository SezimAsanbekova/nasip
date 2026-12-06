import "server-only";

import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";

/** Запрет повторной регистрации (ТЗ 3.13): в БД только sha256 телефона / e-mail. */
export const hashIdentifier = (value: string) => createHash("sha256").update(value.trim().toLowerCase()).digest("hex");

/** Телефон или e-mail под действующим запретом. */
export async function isIdentifierBanned(phone: string | null, email: string | null) {
  const or = [
    ...(phone ? [{ identifierType: "phone" as const, valueHash: hashIdentifier(phone) }] : []),
    ...(email ? [{ identifierType: "email" as const, valueHash: hashIdentifier(email) }] : []),
  ];
  if (or.length === 0) return false;
  const hit = await prisma.bannedIdentifier.findFirst({
    where: {
      OR: or,
      AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }],
    },
    select: { id: true },
  });
  return Boolean(hit);
}
