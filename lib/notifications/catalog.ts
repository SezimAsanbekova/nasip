/**
 * Виды уведомлений (ТЗ 3.14) и их группы для настроек.
 * Каналы: в кабинете (всегда), e-mail, браузерные push. Telegram — позже.
 */
export const CATEGORIES = ["likes", "messages", "calls", "wali", "account", "wallet"] as const;
export type Category = (typeof CATEGORIES)[number];
export type Channel = "email" | "push";

export function categoryOf(type: string): Category {
  if (type === "like_received" || type === "match_created") return "likes";
  if (type === "message_received") return "messages";
  if (type.startsWith("call_")) return "calls";
  if (type.startsWith("wali_")) return "wali";
  if (type.startsWith("wallet_")) return "wallet";
  return "account";
}

/** Не показываются в списке уведомлений (для них есть свои значки: чаты, окно звонка) — только e-mail/push */
export const HIDDEN_TYPES = ["message_received", "call_incoming"];

/** Важное для безопасности — письмо приходит всегда, отключить нельзя */
export const ALWAYS_EMAIL = ["account_blocked"];

/**
 * Без письма: входящий звонок (через минуту письмо бессмысленно),
 * смена пароля (своё письмо уже отправляет форма смены/восстановления пароля).
 */
export const NO_EMAIL = ["call_incoming", "password_changed"];

/** Куда ведёт уведомление */
export function hrefOf(type: string, data: Record<string, unknown>, lang: string) {
  const base = `/${lang}/cabinet`;
  switch (type) {
    case "like_received":
      return `${base}/likes`;
    case "match_created":
      return `${base}/likes?tab=mutual`;
    case "message_received":
      return data.chatId ? `${base}/chats/${String(data.chatId)}` : `${base}/chats`;
    case "call_incoming":
      return data.callId ? `${base}/calls/${String(data.callId)}` : `${base}/chats`;
    case "call_missed":
      return data.chatId ? `${base}/chats/${String(data.chatId)}` : `${base}/chats`;
    case "wali_request":
      return `${base}/guardian`;
    case "wali_accepted":
      return `${base}/wali`;
    case "wallet_top_up":
    case "wallet_refund":
      return `${base}/wallet`;
    case "password_changed":
      return `${base}/settings`;
    case "account_blocked":
    case "account_unblocked":
    case "appeal_decided":
      return base;
    case "report_resolved":
      return base;
    default:
      // анкета, фото, проверка личности
      return type.startsWith("photo_") || type.startsWith("profile_") ? `${base}/profile` : base;
  }
}
