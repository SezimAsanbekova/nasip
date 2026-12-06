import "server-only";

import { Prisma, type ModerationEntityType, type Priority } from "@/lib/generated/prisma/client";
import type { Locale } from "@/lib/i18n/config";
import { parseSnapshot, type ProfileSnapshot } from "@/lib/profile/snapshot";
import { prisma } from "@/lib/prisma";

/**
 * Очередь модерации (ТЗ 2.1, 3.15): анкеты, фото, верификация, спорные решения AI,
 * жалобы, апелляции — с фильтром по полу и приоритету.
 * Правило ТЗ: фото и документы женщин видят только сотрудницы.
 */

export const QUEUE_TABS = ["profile", "photo", "verification", "message", "report", "appeal"] as const;
export type QueueTab = (typeof QUEUE_TABS)[number];
type QueueEntity = Exclude<QueueTab, "appeal">;

export const PRIORITIES = ["urgent", "high", "normal", "low"] as const satisfies readonly Priority[];
export const PAGE_SIZE = 25;
/** Элемент «в работе» закреплён за сотрудником; через 30 минут бездействия его может взять другой. */
export const LOCK_MINUTES = 30;
const SLA_HOURS = 24;
const FEMALE = 2;

export type Viewer = { id: string; genderId: number | null };
export type QueueFilters = { tab: QueueTab; gender: 1 | 2 | null; priority: Priority | null; page: number };

export type QueueRow = {
  id: string;
  /** ID объекта (жалобы, сообщения…) — для ссылок в профильные разделы */
  entityId: string;
  priority: Priority;
  status: "pending" | "in_progress" | "completed";
  source: string | null;
  createdAt: Date;
  overdue: boolean;
  assigneeId: string | null;
  assigneeName: string | null;
  lockActive: boolean;
  subjectName: string | null;
  subjectGender: number | null;
  preview: string | null;
};

/** Типы, где правило «только женщины» касается содержимого (фото, документы). */
const SENSITIVE: QueueEntity[] = ["photo", "verification"];

const JOINS: Record<QueueEntity, Prisma.Sql> = {
  profile: Prisma.sql`JOIN profile_versions e ON e.id = q.entity_id JOIN profiles p ON p.id = e.profile_id`,
  photo: Prisma.sql`JOIN profile_photos e ON e.id = q.entity_id JOIN profiles p ON p.id = e.profile_id`,
  verification: Prisma.sql`JOIN user_verifications e ON e.id = q.entity_id LEFT JOIN profiles p ON p.user_id = e.user_id`,
  report: Prisma.sql`JOIN user_reports e ON e.id = q.entity_id LEFT JOIN profiles p ON p.user_id = e.reported_user_id`,
  message: Prisma.sql`JOIN messages e ON e.id = q.entity_id LEFT JOIN profiles p ON p.user_id = e.sender_user_id`,
};

const PREVIEW: Record<QueueEntity, Prisma.Sql> = {
  profile: Prisma.sql`'v' || e.version_number`,
  photo: Prisma.sql`CASE WHEN e.is_primary THEN 'primary' ELSE NULL END`,
  verification: Prisma.sql`e.type::text`,
  report: Prisma.sql`e.reason::text`,
  message: Prisma.sql`left(e.body, 120)`,
};

function visibility(entity: QueueEntity, viewer: Viewer) {
  return SENSITIVE.includes(entity) && viewer.genderId !== FEMALE
    ? Prisma.sql`AND coalesce(p.gender_id, 0) <> ${FEMALE}`
    : Prisma.empty;
}

function filters(f: Pick<QueueFilters, "gender" | "priority">) {
  return Prisma.sql`
    ${f.gender ? Prisma.sql`AND p.gender_id = ${f.gender}` : Prisma.empty}
    ${f.priority ? Prisma.sql`AND q.priority::text = ${f.priority}` : Prisma.empty}`;
}

const OPEN = Prisma.sql`q.status::text <> 'completed'`;

export async function getQueueCounts(viewer: Viewer): Promise<Record<QueueTab, number>> {
  const entities = QUEUE_TABS.filter((t): t is QueueEntity => t !== "appeal");
  const [counts, appeals] = await Promise.all([
    Promise.all(
      entities.map((entity) =>
        prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
          SELECT count(*)::int AS n FROM moderation_queue q ${JOINS[entity]}
          WHERE q.entity_type::text = ${entity} AND ${OPEN} ${visibility(entity, viewer)}`),
      ),
    ),
    prisma.moderationAppeal.count({ where: { status: "pending" } }),
  ]);
  return {
    ...(Object.fromEntries(entities.map((e, i) => [e, counts[i][0]?.n ?? 0])) as Record<QueueEntity, number>),
    appeal: appeals,
  };
}

export async function listQueue(f: QueueFilters, viewer: Viewer): Promise<{ rows: QueueRow[]; total: number }> {
  const offset = (f.page - 1) * PAGE_SIZE;

  if (f.tab === "appeal") {
    const where = Prisma.sql`a.status::text = 'pending' ${f.gender ? Prisma.sql`AND p.gender_id = ${f.gender}` : Prisma.empty}`;
    const [rows, total] = await Promise.all([
      prisma.$queryRaw<QueueRow[]>(Prisma.sql`
        SELECT a.id, a.id AS "entityId", 'normal' AS priority, 'pending' AS status, NULL AS source, a.created_at AS "createdAt",
               (a.created_at < now() - make_interval(hours => ${SLA_HOURS})) AS overdue,
               NULL AS "assigneeId", NULL AS "assigneeName", false AS "lockActive",
               p.first_name AS "subjectName", p.gender_id AS "subjectGender", left(a.text, 120) AS preview
        FROM moderation_appeals a LEFT JOIN profiles p ON p.user_id = a.user_id
        WHERE ${where}
        ORDER BY a.created_at
        LIMIT ${PAGE_SIZE} OFFSET ${offset}`),
      prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
        SELECT count(*)::int AS n FROM moderation_appeals a LEFT JOIN profiles p ON p.user_id = a.user_id WHERE ${where}`),
    ]);
    return { rows, total: total[0]?.n ?? 0 };
  }

  const entity = f.tab;
  const where = Prisma.sql`q.entity_type::text = ${entity} AND ${OPEN} ${visibility(entity, viewer)} ${filters(f)}`;
  const [rows, total] = await Promise.all([
    prisma.$queryRaw<QueueRow[]>(Prisma.sql`
      SELECT q.id, q.entity_id AS "entityId", q.priority::text AS priority, q.status::text AS status, q.source, q.created_at AS "createdAt",
             coalesce(q.due_at, q.created_at + make_interval(hours => ${SLA_HOURS})) < now() AS overdue,
             q.assigned_to AS "assigneeId", coalesce(sp.display_name, au.email) AS "assigneeName",
             (q.assigned_to IS NOT NULL AND q.locked_at > now() - make_interval(mins => ${LOCK_MINUTES})) AS "lockActive",
             p.first_name AS "subjectName", p.gender_id AS "subjectGender", ${PREVIEW[entity]} AS preview
      FROM moderation_queue q ${JOINS[entity]}
      LEFT JOIN users au ON au.id = q.assigned_to
      LEFT JOIN staff_profiles sp ON sp.user_id = q.assigned_to
      WHERE ${where}
      ORDER BY CASE q.priority::text WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, q.created_at
      LIMIT ${PAGE_SIZE} OFFSET ${offset}`),
    prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
      SELECT count(*)::int AS n FROM moderation_queue q ${JOINS[entity]} WHERE ${where}`),
  ]);
  return { rows, total: total[0]?.n ?? 0 };
}

// ---------------------------------------------------------------------------
// Карточка элемента
// ---------------------------------------------------------------------------

export type ReasonOption = { id: string; code: string; name: string };

export async function getReasons(entity: ModerationEntityType, lang: Locale): Promise<ReasonOption[]> {
  const reasons = await prisma.rejectionReason.findMany({
    where: { isActive: true, entityTypes: { has: entity } },
    orderBy: { sortOrder: "asc" },
    select: { id: true, code: true, translations: { where: { languageCode: lang }, select: { name: true } } },
  });
  return reasons.map((r) => ({ id: r.id, code: r.code, name: r.translations[0]?.name ?? r.code }));
}

type Subject = {
  userId: string;
  profileId: string;
  firstName: string;
  genderId: number;
  dateOfBirth: Date | null;
  /** Полных лет на сегодня */
  age: number | null;
  registeredAt: Date;
  isVerified: boolean;
  approvedAt: Date | null;
};

export type PhotoInfo = { id: string; status: "pending" | "approved" | "rejected"; isPrimary: boolean; createdAt: Date };

export type QueueItemBase = {
  id: string;
  entityId: string;
  status: "pending" | "in_progress" | "completed";
  priority: Priority;
  source: string | null;
  createdAt: Date;
  dueAt: Date;
  assigneeId: string | null;
  assigneeName: string | null;
  lockActive: boolean;
  overdue: boolean;
};

export type QueueItem =
  | { kind: "forbidden"; base: QueueItemBase }
  | {
      kind: "profile";
      base: QueueItemBase;
      subject: Subject;
      version: { number: number; submittedAt: Date; snapshot: ProfileSnapshot };
      baseline: ProfileSnapshot | null;
      names: Record<string, string>;
      photos: PhotoInfo[] | null;
    }
  | {
      kind: "photo";
      base: QueueItemBase;
      subject: Subject;
      photo: PhotoInfo & { width: number | null; height: number | null };
      ai: { source: string; verdict: string; score: number | null; labels: unknown; createdAt: Date }[];
      duplicates: number;
      otherPhotos: PhotoInfo[];
    }
  | {
      kind: "verification";
      base: QueueItemBase;
      subject: Subject | null;
      verification: { id: string; type: "phone" | "email" | "selfie" | "document"; status: string; hasFile: boolean; createdAt: Date };
      primaryPhotoId: string | null;
    }
  | {
      kind: "message";
      base: QueueItemBase;
      subject: Subject | null;
      message: { id: string; body: string; status: string; createdAt: Date; senderUserId: string | null };
      ai: { id: string; source: string; verdict: string; score: number | null; categories: unknown; processingMs: number | null }[];
      context: { body: string; mine: boolean; createdAt: Date }[];
    }
  | { kind: "unsupported"; base: QueueItemBase; entityType: ModerationEntityType };

const subjectSelect = {
  id: true,
  userId: true,
  firstName: true,
  genderId: true,
  isVerified: true,
  approvedAt: true,
  user: { select: { dateOfBirth: true, createdAt: true } },
} as const;

function fullYears(birth: Date, now = new Date()) {
  let years = now.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday = now.getUTCMonth() < birth.getUTCMonth() || (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) years -= 1;
  return years;
}

function toSubject(p: { id: string; userId: string; firstName: string; genderId: number; isVerified: boolean; approvedAt: Date | null; user: { dateOfBirth: Date | null; createdAt: Date } }): Subject {
  return {
    userId: p.userId,
    profileId: p.id,
    firstName: p.firstName,
    genderId: p.genderId,
    dateOfBirth: p.user.dateOfBirth,
    age: p.user.dateOfBirth ? fullYears(p.user.dateOfBirth) : null,
    registeredAt: p.user.createdAt,
    isVerified: p.isVerified,
    approvedAt: p.approvedAt,
  };
}

/** Видит ли сотрудник содержимое (фото/документы) человека этого пола. */
export const canViewSensitive = (viewer: Viewer, subjectGenderId: number | null) =>
  subjectGenderId !== FEMALE || viewer.genderId === FEMALE;

export async function getQueueItem(id: string, viewer: Viewer, lang: Locale): Promise<QueueItem | null> {
  const row = await prisma.moderationQueue.findUnique({
    where: { id },
    select: {
      id: true,
      entityType: true,
      entityId: true,
      status: true,
      priority: true,
      source: true,
      createdAt: true,
      dueAt: true,
      assignedToId: true,
      lockedAt: true,
      assignedTo: { select: { email: true, staffProfile: { select: { displayName: true } } } },
    },
  });
  if (!row) return null;

  const dueAt = row.dueAt ?? new Date(row.createdAt.getTime() + SLA_HOURS * 3_600_000);
  const base: QueueItemBase = {
    id: row.id,
    entityId: row.entityId,
    status: row.status,
    priority: row.priority,
    source: row.source,
    createdAt: row.createdAt,
    dueAt,
    overdue: row.status !== "completed" && dueAt.getTime() < Date.now(),
    assigneeId: row.assignedToId,
    assigneeName: row.assignedTo ? (row.assignedTo.staffProfile?.displayName ?? row.assignedTo.email) : null,
    lockActive: Boolean(row.assignedToId && row.lockedAt && row.lockedAt.getTime() > Date.now() - LOCK_MINUTES * 60_000),
  };

  if (row.entityType === "profile") {
    const version = await prisma.profileVersion.findUnique({
      where: { id: row.entityId },
      select: { versionNumber: true, submittedAt: true, snapshot: true, profile: { select: subjectSelect } },
    });
    if (!version) return null;
    const subject = toSubject(version.profile);

    // Сравниваем с последней одобренной версией: модератор проверяет только изменения (ТЗ 3.4)
    const previous = await prisma.profileVersion.findFirst({
      where: { profileId: subject.profileId, moderationStatus: "approved", versionNumber: { lt: version.versionNumber } },
      orderBy: { versionNumber: "desc" },
      select: { snapshot: true },
    });
    const snapshot = parseSnapshot(version.snapshot);
    const baseline = previous ? parseSnapshot(previous.snapshot) : null;

    // Названия областей и национальностей — и анкеты, и требований к партнёру
    const regionIds = [snapshot.regionId, baseline?.regionId, ...(snapshot.prefRegionIds ?? []), ...(baseline?.prefRegionIds ?? [])].filter((v): v is string => Boolean(v));
    const nationalityIds = [snapshot.nationalityId, baseline?.nationalityId, ...(snapshot.prefNationalityIds ?? []), ...(baseline?.prefNationalityIds ?? [])].filter((v): v is string => Boolean(v));
    const [regions, nationalities, photos] = await Promise.all([
      prisma.regionTranslation.findMany({ where: { regionId: { in: regionIds }, languageCode: lang }, select: { regionId: true, name: true } }),
      prisma.nationalityTranslation.findMany({ where: { nationalityId: { in: nationalityIds }, languageCode: lang }, select: { nationalityId: true, name: true } }),
      canViewSensitive(viewer, subject.genderId)
        ? prisma.profilePhoto.findMany({
            where: { profileId: subject.profileId, deletedAt: null },
            orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
            select: { id: true, status: true, isPrimary: true, createdAt: true },
          })
        : Promise.resolve(null),
    ]);
    const names = Object.fromEntries([
      ...regions.map((r) => [r.regionId, r.name]),
      ...nationalities.map((n) => [n.nationalityId, n.name]),
    ]);

    return {
      kind: "profile",
      base,
      subject,
      version: { number: version.versionNumber, submittedAt: version.submittedAt, snapshot },
      baseline,
      names,
      photos,
    };
  }

  if (row.entityType === "photo") {
    const photo = await prisma.profilePhoto.findUnique({
      where: { id: row.entityId },
      select: {
        id: true,
        status: true,
        isPrimary: true,
        createdAt: true,
        width: true,
        height: true,
        contentHash: true,
        perceptualHash: true,
        profile: { select: subjectSelect },
        moderationResults: { orderBy: { createdAt: "desc" }, select: { source: true, verdict: true, score: true, labels: true, createdAt: true } },
      },
    });
    if (!photo) return null;
    const subject = toSubject(photo.profile);
    if (!canViewSensitive(viewer, subject.genderId)) return { kind: "forbidden", base };

    const [duplicates, otherPhotos] = await Promise.all([
      // ТЗ 3.5: «дубликат чужого фото» — то же или похожее фото у другой анкеты
      prisma.profilePhoto.count({
        where: {
          profileId: { not: subject.profileId },
          OR: [{ contentHash: photo.contentHash }, ...(photo.perceptualHash ? [{ perceptualHash: photo.perceptualHash }] : [])],
        },
      }),
      prisma.profilePhoto.findMany({
        where: { profileId: subject.profileId, deletedAt: null, id: { not: photo.id } },
        orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
        select: { id: true, status: true, isPrimary: true, createdAt: true },
      }),
    ]);

    return {
      kind: "photo",
      base,
      subject,
      photo: { id: photo.id, status: photo.status, isPrimary: photo.isPrimary, createdAt: photo.createdAt, width: photo.width, height: photo.height },
      ai: photo.moderationResults.map((r) => ({ ...r, score: r.score === null ? null : Number(r.score) })),
      duplicates,
      otherPhotos,
    };
  }

  if (row.entityType === "verification") {
    const v = await prisma.userVerification.findUnique({
      where: { id: row.entityId },
      select: { id: true, type: true, status: true, storageKey: true, createdAt: true, user: { select: { profile: { select: subjectSelect } } } },
    });
    if (!v) return null;
    const subject = v.user.profile ? toSubject(v.user.profile) : null;
    if (!canViewSensitive(viewer, subject?.genderId ?? null)) return { kind: "forbidden", base };
    const primary = subject
      ? await prisma.profilePhoto.findFirst({ where: { profileId: subject.profileId, isPrimary: true, deletedAt: null }, select: { id: true } })
      : null;
    return {
      kind: "verification",
      base,
      subject,
      verification: { id: v.id, type: v.type, status: v.status, hasFile: Boolean(v.storageKey), createdAt: v.createdAt },
      primaryPhotoId: primary?.id ?? null,
    };
  }

  if (row.entityType === "message") {
    const m = await prisma.message.findUnique({
      where: { id: row.entityId },
      select: {
        id: true,
        chatId: true,
        body: true,
        moderationStatus: true,
        createdAt: true,
        senderUserId: true,
        moderationResults: { orderBy: { createdAt: "desc" }, select: { id: true, source: true, verdict: true, score: true, categories: true, processingMs: true } },
      },
    });
    if (!m) return null;
    const profile = m.senderUserId ? await prisma.profile.findUnique({ where: { userId: m.senderUserId }, select: subjectSelect }) : null;
    // Только ближайший контекст спорного сообщения (по 3 до и после) — не вся переписка
    const [before, after] = await Promise.all([
      prisma.message.findMany({ where: { chatId: m.chatId, createdAt: { lt: m.createdAt }, deletedAt: null }, orderBy: { createdAt: "desc" }, take: 3, select: { body: true, senderUserId: true, createdAt: true } }),
      prisma.message.findMany({ where: { chatId: m.chatId, createdAt: { gt: m.createdAt }, deletedAt: null }, orderBy: { createdAt: "asc" }, take: 3, select: { body: true, senderUserId: true, createdAt: true } }),
    ]);
    const context = [...before.reverse(), ...after].map((c) => ({ body: c.body, mine: c.senderUserId === m.senderUserId, createdAt: c.createdAt }));
    return {
      kind: "message",
      base,
      subject: profile ? toSubject(profile) : null,
      message: { id: m.id, body: m.body, status: m.moderationStatus, createdAt: m.createdAt, senderUserId: m.senderUserId },
      ai: m.moderationResults.map((r) => ({ ...r, score: r.score === null ? null : Number(r.score) })),
      context,
    };
  }

  return { kind: "unsupported", base, entityType: row.entityType };
}

export async function getAppeal(id: string) {
  return prisma.moderationAppeal.findUnique({
    where: { id },
    select: {
      id: true,
      text: true,
      status: true,
      decision: true,
      decidedAt: true,
      createdAt: true,
      user: { select: { id: true, email: true, phone: true, status: true, profile: { select: { firstName: true } } } },
      reviewedBy: { select: { email: true, staffProfile: { select: { displayName: true } } } },
      sanction: { select: { id: true, type: true, reason: true, startsAt: true, endsAt: true, revokedAt: true, issuedById: true } },
      violation: { select: { violationType: true, severity: true, detectedBy: true, createdAt: true, sanction: { select: { issuedById: true } } } },
    },
  });
}

/**
 * Апелляцию на свою же санкцию модератор не рассматривает — её смотрит другой
 * сотрудник (администратор может всегда: у него полный доступ).
 */
export function isOwnSanction(viewer: { id: string; role: string }, appeal: { sanction: { issuedById: string | null } | null; violation: { sanction: { issuedById: string | null } | null } | null }) {
  const issuer = appeal.sanction?.issuedById ?? appeal.violation?.sanction?.issuedById ?? null;
  return viewer.role !== "admin" && issuer === viewer.id;
}

/** Следующий свободный элемент той же вкладки — чтобы модератор шёл по очереди без возврата к списку. */
export async function findNextItem(entity: QueueEntity, viewer: Viewer, excludeId: string): Promise<string | null> {
  const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT q.id FROM moderation_queue q ${JOINS[entity]}
    WHERE q.entity_type::text = ${entity} AND ${OPEN} AND q.id <> ${excludeId}::uuid ${visibility(entity, viewer)}
      AND (q.assigned_to IS NULL OR q.assigned_to = ${viewer.id}::uuid OR q.locked_at < now() - make_interval(mins => ${LOCK_MINUTES}))
    ORDER BY CASE q.priority::text WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, q.created_at
    LIMIT 1`);
  return rows[0]?.id ?? null;
}
