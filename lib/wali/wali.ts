import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { ageFrom } from "@/lib/cabinet";
import type { WaliPermissionCode } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Вали (ТЗ 2.1, 3.7, 3.9, 3.10): родственник-махрам, которого пользователь приглашает
 * по ссылке. Видит анкету подопечного, его взаимные симпатии и переписку (только чтение);
 * в режиме «одобрение вали» чат открывается только после его согласия.
 * Своей анкеты и поиска у вали нет. Подопечный видит, что вали смотрел (журнал доступа).
 */

export const RELATIONS = ["father", "brother", "uncle", "grandfather", "son", "other"] as const;
export type Relation = (typeof RELATIONS)[number];

/** Права, которыми управляет подопечный (звонки — когда будут видеозвонки) */
export const PERMISSIONS = ["view_matches", "view_chat", "approve_chat"] as const satisfies readonly WaliPermissionCode[];
export type Permission = (typeof PERMISSIONS)[number];
const DEFAULT_GRANTED: Record<Permission, boolean> = { view_matches: true, view_chat: true, approve_chat: false };

const INVITE_DAYS = 7;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// ---------------------------------------------------------------------------
// Приглашение
// ---------------------------------------------------------------------------

export type InviteError = "email" | "name" | "self" | "limit" | "already";

/**
 * Новое приглашение: имя вали и кем приходится; e-mail — по желанию (тогда ссылка придёт и письмом).
 * Ссылку подопечный отправляет сам (WhatsApp, Telegram). Возвращает токен для ссылки.
 */
export async function createInvitation(wardUserId: string, name: string, relation: Relation, email: string | null): Promise<{ ok: true; token: string } | { ok: false; error: InviteError }> {
  if (email) {
    const ward = await prisma.user.findUnique({ where: { id: wardUserId }, select: { email: true } });
    if (ward?.email === email) return { ok: false, error: "self" };
    // Уже вали этого человека
    const existing = await prisma.waliRelationship.count({ where: { wardUserId, status: "active", wali: { email } } });
    if (existing) return { ok: false, error: "already" };
  }
  const active = await prisma.waliRelationship.count({ where: { wardUserId, status: "active" } });
  if (active >= 3) return { ok: false, error: "limit" };

  const token = randomBytes(24).toString("base64url");
  await prisma.$transaction([
    // Прежнее ожидающее приглашение тому же человеку гаснет
    prisma.waliInvitation.updateMany({ where: { wardUserId, status: "pending", OR: [{ invitedName: name }, ...(email ? [{ invitedEmail: email }] : [])] }, data: { status: "revoked" } }),
    prisma.waliInvitation.create({
      data: { wardUserId, invitedName: name, invitedEmail: email, relation, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) },
    }),
  ]);
  return { ok: true, token };
}

/** Приглашение по токену из ссылки (только действующее). */
export async function getInvitation(token: string) {
  if (!/^[\w-]{20,64}$/.test(token)) return null;
  const inv = await prisma.waliInvitation.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, wardUserId: true, invitedEmail: true, invitedName: true, invitedUserId: true, relation: true, status: true, expiresAt: true, ward: { select: { profile: { select: { firstName: true, genderId: true } } } } },
  });
  if (!inv || inv.status !== "pending" || inv.expiresAt <= new Date()) return null;
  // loginFor — ссылка для входа уже подключённого вали (новый телефон), а не приглашение
  return { id: inv.id, wardUserId: inv.wardUserId, email: inv.invitedEmail ?? "", name: inv.invitedName ?? "", loginFor: inv.invitedUserId, relation: inv.relation as Relation, wardName: inv.ward.profile?.firstName ?? "", wardGender: inv.ward.profile?.genderId ?? null };
}

/** Срок сессии вали, вошедшего по ссылке: пароля у него нет, поэтому вход держится долго. */
export const WALI_LINK_SESSION_SECONDS = 365 * 24 * 60 * 60;

/**
 * Новая ссылка для входа уже подключённого вали (сменил телефон, вышел из аккаунта).
 * Прежние неиспользованные ссылки для него гаснут; по новой войти можно один раз.
 */
export async function createLoginLink(wardUserId: string, relationshipId: string): Promise<{ ok: true; token: string; name: string } | { ok: false }> {
  const rel = await prisma.waliRelationship.findFirst({
    where: { id: relationshipId, wardUserId, status: "active" },
    select: { waliUserId: true, relation: true, wali: { select: { waliName: true } } },
  });
  if (!rel) return { ok: false };
  const token = randomBytes(24).toString("base64url");
  const name = rel.wali.waliName ?? "";
  await prisma.$transaction([
    prisma.waliInvitation.updateMany({ where: { wardUserId, invitedUserId: rel.waliUserId, status: "pending" }, data: { status: "revoked" } }),
    prisma.waliInvitation.create({
      data: { wardUserId, invitedUserId: rel.waliUserId, invitedName: name || null, relation: rel.relation, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) },
    }),
  ]);
  return { ok: true, token, name };
}

/** Использовать ссылку для входа: она гаснет, все прежние входы вали завершаются (вход — только с одного телефона). */
export async function redeemLoginLink(token: string): Promise<string | null> {
  const inv = await getInvitation(token);
  if (!inv?.loginFor) return null;
  const active = await prisma.waliRelationship.count({ where: { wardUserId: inv.wardUserId, waliUserId: inv.loginFor, status: "active" } });
  const now = new Date();
  const done = await prisma.waliInvitation.updateMany({ where: { id: inv.id, status: "pending" }, data: { status: active ? "accepted" : "revoked", respondedAt: now } });
  if (!active || done.count !== 1) return null;
  await prisma.userSession.updateMany({ where: { userId: inv.loginFor, revokedAt: null }, data: { revokedAt: now } });
  return inv.loginFor;
}

/** Принять приглашение: связь вали ↔ подопечный с правами по умолчанию. */
export async function acceptInvitation(token: string, waliUserId: string) {
  const inv = await getInvitation(token);
  if (!inv || inv.loginFor) return { ok: false as const, error: "expired" as const };
  if (inv.wardUserId === waliUserId) return { ok: false as const, error: "self" as const };
  return prisma.$transaction(async (tx) => {
    const hasPrimary = await tx.waliRelationship.count({ where: { wardUserId: inv.wardUserId, status: "active", isPrimary: true } });
    const rel = await tx.waliRelationship.create({
      data: { wardUserId: inv.wardUserId, waliUserId, invitationId: inv.id, relation: inv.relation, isPrimary: hasPrimary === 0 },
      select: { id: true },
    });
    await tx.waliPermission.createMany({ data: PERMISSIONS.map((permission) => ({ relationshipId: rel.id, permission, isGranted: DEFAULT_GRANTED[permission] })) });
    await tx.waliInvitation.update({ where: { id: inv.id }, data: { status: "accepted", invitedUserId: waliUserId, respondedAt: new Date() } });
    await tx.notification.create({
      data: { userId: inv.wardUserId, notificationType: "wali_accepted", titleKey: "notifications.wali.accepted.title", bodyKey: "notifications.wali.accepted.body", data: { relationshipId: rel.id } },
    });
    return { ok: true as const, relationshipId: rel.id };
  });
}

// ---------------------------------------------------------------------------
// Подопечный: мои вали
// ---------------------------------------------------------------------------

export async function listMyWalis(wardUserId: string) {
  const [relations, invitations] = await Promise.all([
    prisma.waliRelationship.findMany({
      where: { wardUserId, status: "active" },
      orderBy: { grantedAt: "asc" },
      select: {
        id: true,
        relation: true,
        isPrimary: true,
        grantedAt: true,
        wali: { select: { email: true, staffProfile: { select: { displayName: true } } } },
        permissions: { select: { permission: true, isGranted: true } },
        accessLogs: { orderBy: { createdAt: "desc" }, take: 8, select: { action: true, createdAt: true } },
      },
    }),
    prisma.waliInvitation.findMany({
      where: { wardUserId, status: "pending", invitedUserId: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
      select: { id: true, invitedEmail: true, invitedName: true, relation: true, expiresAt: true },
    }),
  ]);
  const names = await waliNames(relations.map((r) => r.id));
  return {
    walis: relations.map((r) => ({
      id: r.id,
      relation: r.relation as Relation,
      name: names.get(r.id) ?? r.wali.email ?? "",
      email: r.wali.email,
      isPrimary: r.isPrimary,
      since: r.grantedAt,
      permissions: Object.fromEntries(PERMISSIONS.map((p) => [p, r.permissions.find((x) => x.permission === p)?.isGranted ?? DEFAULT_GRANTED[p]])) as Record<Permission, boolean>,
      log: r.accessLogs,
    })),
    invitations: invitations.map((i) => ({ id: i.id, email: i.invitedEmail ?? "", name: i.invitedName ?? "", relation: i.relation as Relation, expiresAt: i.expiresAt })),
  };
}

/** Имя вали: аккаунт вали без анкеты — имя хранится в профиле сотрудника не всегда, поэтому в отдельной записи. */
async function waliNames(relationshipIds: string[]) {
  if (!relationshipIds.length) return new Map<string, string>();
  const rows = await prisma.waliRelationship.findMany({
    where: { id: { in: relationshipIds } },
    select: { id: true, wali: { select: { waliName: true } } },
  });
  return new Map(rows.map((r) => [r.id, r.wali.waliName ?? ""]).filter((x): x is [string, string] => Boolean(x[1])));
}

export async function setPermission(wardUserId: string, relationshipId: string, permission: Permission, granted: boolean) {
  const rel = await prisma.waliRelationship.findFirst({ where: { id: relationshipId, wardUserId, status: "active" }, select: { id: true } });
  if (!rel) return false;
  await prisma.waliPermission.upsert({
    where: { relationshipId_permission: { relationshipId, permission } },
    create: { relationshipId, permission, isGranted: granted },
    update: { isGranted: granted },
  });
  // Одобрение чата выключили — ожидающие заявки больше не нужны, чаты открываются
  if (permission === "approve_chat" && !granted) await releasePendingChats(relationshipId);
  return true;
}

/** Отозвать доступ — немедленно (ТЗ: «доступ вали можно отозвать в любой момент»). */
export async function revokeWali(wardUserId: string, relationshipId: string) {
  const now = new Date();
  const updated = await prisma.waliRelationship.updateMany({
    where: { id: relationshipId, wardUserId, status: "active" },
    data: { status: "revoked", revokedAt: now, revokedById: wardUserId, revokeReason: "ward_revoked" },
  });
  if (updated.count) await releasePendingChats(relationshipId);
  return updated.count === 1;
}

export async function cancelInvitation(wardUserId: string, invitationId: string) {
  await prisma.waliInvitation.updateMany({ where: { id: invitationId, wardUserId, status: "pending" }, data: { status: "revoked" } });
}

// ---------------------------------------------------------------------------
// Вали: подопечные, их симпатии и переписка
// ---------------------------------------------------------------------------

/** Аккаунт вали: роль «вали» и нет своей анкеты (ТЗ: «Собственной анкеты и поиска не имеет»). */
export async function isWaliAccount(userId: string) {
  const [role, profile] = await Promise.all([
    prisma.userRole.count({ where: { userId, revokedAt: null, role: { code: "wali" } } }),
    prisma.profile.count({ where: { userId } }),
  ]);
  return role > 0 && profile === 0;
}

/** Активная связь вали с подопечным и его права. null — доступа нет. */
export async function waliAccess(waliUserId: string, wardUserId: string) {
  const rel = await prisma.waliRelationship.findFirst({
    where: { waliUserId, wardUserId, status: "active" },
    select: { id: true, permissions: { select: { permission: true, isGranted: true } } },
  });
  if (!rel) return null;
  const can = (p: Permission) => rel.permissions.find((x) => x.permission === p)?.isGranted ?? DEFAULT_GRANTED[p];
  return { relationshipId: rel.id, can };
}

export async function logAccess(relationshipId: string, action: string, entityType?: string, entityId?: string) {
  await prisma.waliAccessLog.create({ data: { relationshipId, action, entityType, entityId } });
}

export async function listWards(waliUserId: string) {
  const rels = await prisma.waliRelationship.findMany({
    where: { waliUserId, status: "active" },
    select: {
      id: true,
      relation: true,
      wardUserId: true,
      ward: { select: { dateOfBirth: true, profile: { select: { id: true, firstName: true, city: true, genderId: true, moderationStatus: true } } } },
      approvalRequests: { where: { status: "pending" }, select: { id: true } },
    },
  });
  return rels.map((r) => ({
    relationshipId: r.id,
    wardUserId: r.wardUserId,
    relation: r.relation as Relation,
    firstName: r.ward.profile?.firstName ?? "",
    age: ageFrom(r.ward.dateOfBirth),
    city: r.ward.profile?.city ?? null,
    pending: r.approvalRequests.length,
  }));
}

/** Взаимные симпатии подопечного (для вали): собеседник, чат, ожидает ли одобрения. */
export async function wardMatches(wardUserId: string) {
  const matches = await prisma.match.findMany({
    where: { OR: [{ userOneId: wardUserId }, { userTwoId: wardUserId }], status: "active" },
    orderBy: { matchedAt: "desc" },
    select: { id: true, userOneId: true, userTwoId: true, matchedAt: true, chat: { select: { id: true, status: true, lastMessageAt: true } } },
  });
  const otherIds = matches.map((m) => (m.userOneId === wardUserId ? m.userTwoId : m.userOneId));
  const profiles = await prisma.profile.findMany({
    where: { userId: { in: otherIds } },
    select: { userId: true, firstName: true, city: true, genderId: true, isVerified: true, user: { select: { dateOfBirth: true } }, photos: { where: { deletedAt: null, status: "approved" }, orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1, select: { id: true } } },
  });
  const byUser = new Map(profiles.map((p) => [p.userId, p]));
  return matches.flatMap((m) => {
    const otherId = m.userOneId === wardUserId ? m.userTwoId : m.userOneId;
    const p = byUser.get(otherId);
    if (!p) return [];
    return [{ matchId: m.id, chatId: m.chat?.id ?? null, chatStatus: m.chat?.status ?? null, matchedAt: m.matchedAt, lastMessageAt: m.chat?.lastMessageAt ?? null, firstName: p.firstName, age: ageFrom(p.user.dateOfBirth), city: p.city, isVerified: p.isVerified, photoId: p.photos[0]?.id ?? null, female: p.genderId === 2 }];
  });
}

/** Заявки «открыть чат», которые ждут решения вали. */
export async function pendingApprovals(waliUserId: string) {
  const rows = await prisma.waliApprovalRequest.findMany({
    where: { status: "pending", type: "chat_open", relationship: { waliUserId, status: "active" } },
    orderBy: { createdAt: "asc" },
    select: { id: true, createdAt: true, matchId: true, relationship: { select: { wardUserId: true, ward: { select: { profile: { select: { firstName: true } } } } } } },
  });
  return rows;
}

// ---------------------------------------------------------------------------
// Одобрение чата (режим «одобрение вали», ТЗ 3.9)
// ---------------------------------------------------------------------------

/** Чей вали должен одобрить чат этой пары: активные связи с включённым approve_chat. */
export async function chatApprovers(userIds: string[]) {
  return prisma.waliRelationship.findMany({
    where: { wardUserId: { in: userIds }, status: "active", permissions: { some: { permission: "approve_chat", isGranted: true } } },
    select: { id: true, wardUserId: true, waliUserId: true },
  });
}

/** Есть ли у кого-то из пары вали, который видит переписку (для плашки «В чате присутствует вали»). */
export async function waliWatches(userIds: string[]) {
  return (await prisma.waliRelationship.count({ where: { wardUserId: { in: userIds }, status: "active", permissions: { some: { permission: "view_chat", isGranted: true } } } })) > 0;
}

/** Решение вали по заявке. Одобрено всеми, кто должен, — чат открывается; отказ — знакомство закрывается. */
export async function decideApproval(waliUserId: string, requestId: string, approve: boolean, comment?: string) {
  const req = await prisma.waliApprovalRequest.findFirst({
    where: { id: requestId, status: "pending", relationship: { waliUserId, status: "active" } },
    select: { id: true, matchId: true, relationshipId: true, relationship: { select: { wardUserId: true } } },
  });
  if (!req?.matchId) return { ok: false };
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.waliApprovalRequest.update({ where: { id: req.id }, data: { status: approve ? "approved" : "rejected", decidedById: waliUserId, decidedAt: now, comment: comment || null } });
    await tx.waliAccessLog.create({ data: { relationshipId: req.relationshipId, action: approve ? "chat_approved" : "chat_declined", entityType: "match", entityId: req.matchId } });
    const chat = await tx.chat.findUnique({ where: { matchId: req.matchId! }, select: { id: true } });
    if (!approve) {
      await tx.match.update({ where: { id: req.matchId! }, data: { status: "closed", closedAt: now, closeReason: "wali_declined" } });
      if (chat) await tx.chat.update({ where: { id: chat.id }, data: { status: "closed", closedAt: now } });
      return;
    }
    const stillPending = await tx.waliApprovalRequest.count({ where: { matchId: req.matchId, type: "chat_open", status: "pending" } });
    if (!stillPending && chat) await tx.chat.update({ where: { id: chat.id }, data: { status: "open", openedAt: now } });
  });
  return { ok: true };
}

/** Режим одобрения выключен или вали отозван — его ожидающие заявки снимаются, чаты открываются. */
async function releasePendingChats(relationshipId: string) {
  const pending = await prisma.waliApprovalRequest.findMany({ where: { relationshipId, status: "pending", type: "chat_open" }, select: { id: true, matchId: true } });
  for (const p of pending) {
    await prisma.waliApprovalRequest.update({ where: { id: p.id }, data: { status: "cancelled" } });
    if (!p.matchId) continue;
    const left = await prisma.waliApprovalRequest.count({ where: { matchId: p.matchId, type: "chat_open", status: "pending" } });
    if (!left) await prisma.chat.updateMany({ where: { matchId: p.matchId, status: "locked" }, data: { status: "open", openedAt: new Date() } });
  }
}
