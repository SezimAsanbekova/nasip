import "server-only";

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { AuthChallengeChannel, AuthChallengePurpose } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { RequestMeta } from "./request";

export const CHALLENGE_TTL_SECONDS = 5 * 60;
export const CHALLENGE_MAX_ATTEMPTS = 5;
/** Повторная отправка — не чаще раза в минуту и не больше 5 кодов за 15 минут. */
export const CHALLENGE_RESEND_COOLDOWN_SECONDS = 60;
const CHALLENGE_MAX_PER_WINDOW = 5;
const CHALLENGE_WINDOW_MINUTES = 15;

// Код привязан к конкретному challenge: одинаковые коды дают разные хеши
function hashCode(challengeId: string, code: string) {
  return createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`${challengeId}:${code}`).digest("hex");
}

export function generateCode(digits = 6) {
  return randomInt(0, 10 ** digits).toString().padStart(digits, "0");
}

export type ChallengeIssue =
  | { ok: true; challengeId: string; code: string }
  | { ok: false; reason: "cooldown"; retryAfterSeconds: number }
  | { ok: false; reason: "too_many" };

type IssueOptions = {
  /** Срок жизни кода (по умолчанию 5 минут; приглашение сотрудника — 24 часа) */
  ttlSeconds?: number;
  /** Длина кода (по умолчанию 6 цифр) */
  digits?: number;
  /** Куда уходит код (по умолчанию telegram — вход админа) */
  channel?: AuthChallengeChannel;
  /** Лимит кодов за окно (по умолчанию 5 за 15 минут; восстановление пароля — 3 в час) */
  maxPerWindow?: number;
  windowMinutes?: number;
};

/** Новый код. Предыдущие активные коды того же назначения сгорают. */
export async function issueChallenge(userId: string, purpose: AuthChallengePurpose, meta: RequestMeta, options: IssueOptions = {}): Promise<ChallengeIssue> {
  const windowStart = new Date(Date.now() - (options.windowMinutes ?? CHALLENGE_WINDOW_MINUTES) * 60_000);
  const recent = await prisma.authChallenge.findMany({
    where: { userId, purpose, createdAt: { gte: windowStart } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  if (recent.length >= (options.maxPerWindow ?? CHALLENGE_MAX_PER_WINDOW)) return { ok: false, reason: "too_many" };
  if (recent[0]) {
    const elapsed = (Date.now() - recent[0].createdAt.getTime()) / 1000;
    if (elapsed < CHALLENGE_RESEND_COOLDOWN_SECONDS) {
      return { ok: false, reason: "cooldown", retryAfterSeconds: Math.ceil(CHALLENGE_RESEND_COOLDOWN_SECONDS - elapsed) };
    }
  }

  const code = generateCode(options.digits);
  const challenge = await prisma.$transaction(async (tx) => {
    await tx.authChallenge.updateMany({
      where: { userId, purpose, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    const created = await tx.authChallenge.create({
      data: {
        userId,
        purpose,
        channel: options.channel ?? "telegram",
        codeHash: "pending",
        expiresAt: new Date(Date.now() + (options.ttlSeconds ?? CHALLENGE_TTL_SECONDS) * 1000),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      select: { id: true },
    });
    await tx.authChallenge.update({ where: { id: created.id }, data: { codeHash: hashCode(created.id, code) } });
    return created;
  });

  return { ok: true, challengeId: challenge.id, code };
}

/** Код не дошёл до получателя — удаляем, чтобы он не считался в лимитах повторной отправки. */
export async function cancelChallenge(challengeId: string) {
  await prisma.authChallenge.deleteMany({ where: { id: challengeId, consumedAt: null } });
}

export type ChallengeCheck = "ok" | "invalid" | "expired" | "exhausted";

/**
 * Проверка кода. Счётчик попыток увеличивается атомарно до сравнения,
 * поэтому параллельные запросы не дают обойти лимит.
 */
export async function verifyChallenge(challengeId: string, userId: string, code: string): Promise<ChallengeCheck> {
  const bumped = await prisma.authChallenge.updateManyAndReturn({
    where: {
      id: challengeId,
      userId,
      consumedAt: null,
      expiresAt: { gt: new Date() },
      attemptsCount: { lt: CHALLENGE_MAX_ATTEMPTS },
    },
    data: { attemptsCount: { increment: 1 } },
    select: { codeHash: true, attemptsCount: true },
  });

  const challenge = bumped[0];
  if (!challenge) {
    const existing = await prisma.authChallenge.findFirst({
      where: { id: challengeId, userId },
      select: { attemptsCount: true },
    });
    return existing && existing.attemptsCount >= CHALLENGE_MAX_ATTEMPTS ? "exhausted" : "expired";
  }

  const expected = Buffer.from(challenge.codeHash, "hex");
  const actual = Buffer.from(hashCode(challengeId, code), "hex");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return challenge.attemptsCount >= CHALLENGE_MAX_ATTEMPTS ? "exhausted" : "invalid";
  }

  // Одноразовость: погасить может только один из параллельных запросов
  const consumed = await prisma.authChallenge.updateMany({
    where: { id: challengeId, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  return consumed.count === 1 ? "ok" : "expired";
}
