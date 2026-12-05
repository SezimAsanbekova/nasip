import "server-only";

import { Prisma, type RoleCode, type UserStatus } from "@/lib/generated/prisma/client";
import type { Locale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";

export const USER_STATUSES = ["active", "pending_verification", "suspended", "banned", "deletion_pending", "deleted"] as const satisfies readonly UserStatus[];
export const ROLE_FILTERS = ["user", "moderator", "admin"] as const;
export type RoleFilter = (typeof ROLE_FILTERS)[number];
export const USERS_PAGE_SIZE = 30;

export type UserFilters = { q: string; status: UserStatus | null; role: RoleFilter | null; gender: 1 | 2 | null; page: number };

export type UserRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string;
  status: UserStatus;
  genderId: number | null;
  profileStatus: string | null;
  roles: string[];
  createdAt: Date;
  lastActiveAt: Date | null;
};

const STAFF = Prisma.sql`('admin','super_admin','moderator')`;

/** Поиск по e-mail, телефону, имени в анкете или точному ID. */
export async function listUsers(f: UserFilters): Promise<{ rows: UserRow[]; total: number }> {
  const q = f.q.trim();
  const isUuid = /^[0-9a-f-]{36}$/i.test(q);
  const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
  const digits = q.replace(/\D/g, "");

  const where = Prisma.sql`TRUE
    ${q ? Prisma.sql`AND (${isUuid ? Prisma.sql`u.id = ${q}::uuid OR` : Prisma.empty} u.email ILIKE ${like} OR p.first_name ILIKE ${like}
      ${digits.length >= 3 ? Prisma.sql`OR u.phone LIKE ${`%${digits}%`}` : Prisma.empty})` : Prisma.empty}
    ${f.status ? Prisma.sql`AND u.status::text = ${f.status}` : Prisma.empty}
    ${f.gender ? Prisma.sql`AND p.gender_id = ${f.gender}` : Prisma.empty}
    ${
      f.role === "admin"
        ? Prisma.sql`AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND ur.revoked_at IS NULL AND r.code::text IN ('admin','super_admin'))`
        : f.role === "moderator"
          ? Prisma.sql`AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND ur.revoked_at IS NULL AND r.code::text = 'moderator')`
          : f.role === "user"
            ? Prisma.sql`AND NOT EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND ur.revoked_at IS NULL AND r.code::text IN ${STAFF})`
            : Prisma.empty
    }`;

  const [rows, total] = await Promise.all([
    prisma.$queryRaw<UserRow[]>(Prisma.sql`
      SELECT u.id, coalesce(p.first_name, sp.display_name) AS name, u.email, u.phone, u.status::text AS status,
             coalesce(p.gender_id, sp.gender_id) AS "genderId", p.moderation_status::text AS "profileStatus",
             coalesce((SELECT array_agg(r.code::text ORDER BY r.id) FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                       WHERE ur.user_id = u.id AND ur.revoked_at IS NULL), '{}') AS roles,
             u.created_at AS "createdAt", u.last_active_at AS "lastActiveAt"
      FROM users u
      LEFT JOIN profiles p ON p.user_id = u.id
      LEFT JOIN staff_profiles sp ON sp.user_id = u.id
      WHERE ${where}
      ORDER BY u.created_at DESC
      LIMIT ${USERS_PAGE_SIZE} OFFSET ${(f.page - 1) * USERS_PAGE_SIZE}`),
    prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
      SELECT count(*)::int AS n FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE ${where}`),
  ]);
  return { rows, total: total[0]?.n ?? 0 };
}

export async function getUserCard(id: string, lang: Locale) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      phone: true,
      status: true,
      dateOfBirth: true,
      preferredLanguageCode: true,
      createdAt: true,
      lastLoginAt: true,
      lastActiveAt: true,
      phoneVerifiedAt: true,
      emailVerifiedAt: true,
      staffProfile: { select: { displayName: true, genderId: true } },
      telegramAccount: { select: { telegramUserId: true, isActive: true } },
      roles: { where: { revokedAt: null }, select: { grantedAt: true, role: { select: { code: true } } } },
      profile: {
        select: {
          id: true,
          firstName: true,
          genderId: true,
          moderationStatus: true,
          isSearchable: true,
          isVerified: true,
          completionPercent: true,
          approvedAt: true,
          region: { select: { translations: { where: { languageCode: lang }, select: { name: true } } } },
          nationality: { select: { translations: { where: { languageCode: lang }, select: { name: true } } } },
        },
      },
      sanctions: {
        orderBy: { startsAt: "desc" },
        take: 30,
        select: {
          id: true,
          type: true,
          reason: true,
          startsAt: true,
          endsAt: true,
          revokedAt: true,
          issuedBy: { select: { email: true, staffProfile: { select: { displayName: true } } } },
        },
      },
      violations: { orderBy: { createdAt: "desc" }, take: 30, select: { id: true, violationType: true, severity: true, detectedBy: true, createdAt: true } },
      reportsAgainst: { orderBy: { createdAt: "desc" }, take: 20, select: { id: true, reason: true, status: true, createdAt: true } },
      _count: { select: { reportsFiled: true, reportsAgainst: true } },
      sessions: {
        where: { revokedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { lastUsedAt: "desc" },
        select: { id: true, userAgent: true, ipAddress: true, lastUsedAt: true, createdAt: true },
      },
    },
  });
  if (!user) return null;

  const now = Date.now();
  const activeBan = user.sanctions.find(
    (s) => (s.type === "temporary_ban" || s.type === "permanent_ban") && !s.revokedAt && (!s.endsAt || s.endsAt.getTime() > now),
  );
  return { ...user, roleCodes: user.roles.map((r) => r.role.code as RoleCode), activeBan: activeBan ?? null };
}

export type UserCard = NonNullable<Awaited<ReturnType<typeof getUserCard>>>;
