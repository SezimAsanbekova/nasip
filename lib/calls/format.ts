/** Текст служебной отметки о звонке в переписке: «call:<статус>:<секунды>» → «Видеозвонок · 3:12». */
export function callEventText(body: string, texts: Record<"completed" | "missed" | "declined" | "cancelled" | "failed", string>) {
  if (!body.startsWith("call:")) return null;
  const [, status, seconds] = body.split(":");
  const s = Number(seconds) || 0;
  const key = (status in texts ? status : "completed") as keyof typeof texts;
  // Завершённый звонок без соединения не бывает; 0 секунд — значит соединения не было
  if (key === "completed" && s === 0) return texts.failed;
  return texts[key].replace("{time}", `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
}
