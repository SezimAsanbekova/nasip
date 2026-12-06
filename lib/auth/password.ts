import "server-only";

import { hash, verify } from "@node-rs/argon2";

// Argon2id (по умолчанию в @node-rs/argon2), параметры OWASP: 19 МиБ, 2 прохода.
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string) {
  return hash(password, OPTIONS);
}

// Хеш-пустышка: если пользователя нет, всё равно тратим время на проверку,
// чтобы по времени ответа нельзя было узнать, существует ли e-mail.
let dummyHash: Promise<string> | null = null;

export async function verifyPassword(passwordHash: string | null, password: string): Promise<boolean> {
  if (!passwordHash) {
    dummyHash ??= hashPassword("nasip-timing-equalizer");
    await verify(await dummyHash, password).catch(() => false);
    return false;
  }
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/**
 * Решение заказчика: требований к паролю нет (ТЗ 3.2 предлагало «8 символов, буквы
 * и цифры»). Только не пустой и не длиннее 256 символов — предел для хеширования.
 */
export const isValidPassword = (password: string) => password.length >= 1 && password.length <= 256;
