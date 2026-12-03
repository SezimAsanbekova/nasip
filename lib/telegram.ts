import "server-only";

/**
 * Отправка сообщения через Telegram Bot API. Бот может писать только тем,
 * кто сам начал с ним диалог (/start) — иначе Telegram вернёт 403.
 */
export async function sendTelegramMessage(botToken: string, chatId: string, html: string): Promise<boolean> {
  try {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: html, parse_mode: "HTML", disable_web_page_preview: true }),
      // Из КР (особенно через мобильную сеть) Bot API иногда отвечает 10+ секунд
      signal: AbortSignal.timeout(25_000),
      cache: "no-store",
    });
    if (!response.ok) {
      // Тело ответа может содержать chat_id, но не токен — токен только в URL
      const body = (await response.json().catch(() => null)) as { description?: string } | null;
      console.error(`[telegram] sendMessage failed: ${response.status} ${body?.description ?? ""}`);
      return false;
    }
    return true;
  } catch (error) {
    console.error("[telegram] sendMessage error", error instanceof Error ? error.message : error);
    return false;
  }
}
