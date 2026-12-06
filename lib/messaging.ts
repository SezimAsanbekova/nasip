import "server-only";

/**
 * Доставка кодов и уведомлений пользователям: SMS (основной способ, ТЗ 3.2) и e-mail.
 *
 * Провайдер SMS и почтовый сервер пока не подключены. В разработке сообщение
 * печатается в консоль dev-сервера, чтобы можно было пройти регистрацию;
 * в production без провайдера доставка честно не удаётся (форма покажет ошибку).
 */

export type DeliveryChannel = "sms" | "email";

export type OutgoingMessage = { channel: DeliveryChannel; to: string; subject: string; text: string };

const isDev = process.env.NODE_ENV !== "production";

export async function deliverMessage(message: OutgoingMessage): Promise<boolean> {
  if (isDev) {
    console.info(`\n[messaging:${message.channel}] → ${message.to}\n${message.subject}\n${message.text}\n`);
    return true;
  }
  console.error(`[messaging] ${message.channel} provider is not configured — message to user not sent`);
  return false;
}

/** +996700123456 → +996 *** ** 56; name@mail.kg → n***@mail.kg */
export function maskDestination(channel: DeliveryChannel, to: string) {
  if (channel === "sms") return `${to.slice(0, 4)} *** ** ${to.slice(-2)}`;
  const [local, domain] = to.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
}
