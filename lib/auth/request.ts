import "server-only";

import { isIP } from "node:net";
import { headers } from "next/headers";

export type RequestMeta = { ipAddress: string | null; userAgent: string | null };

/** IP и User-Agent текущего запроса (для журнала, сессий и rate limit). */
export async function getRequestMeta(): Promise<RequestMeta> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const candidate = forwarded || h.get("x-real-ip")?.trim() || "";
  return {
    // Колонки — inet: невалидное значение уронило бы запрос
    ipAddress: isIP(candidate) ? candidate : null,
    userAgent: h.get("user-agent")?.slice(0, 500) ?? null,
  };
}
