import "server-only";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";

/**
 * Видеосервер LiveKit (ТЗ 6): API выдаёт токен комнаты, сервер видеосвязи
 * закрывает комнату по истечении срока — обрезки на клиенте недостаточно.
 */
function config() {
  const url = process.env.LIVEKIT_URL?.trim();
  const key = process.env.LIVEKIT_API_KEY?.trim();
  const secret = process.env.LIVEKIT_API_SECRET?.trim();
  return url && key && secret ? { url, key, secret } : null;
}

export function livekitConfigured() {
  return config() !== null;
}

/** Адрес для браузера (wss://…) */
export function livekitUrl() {
  return config()?.url ?? "";
}

function rooms() {
  const c = config();
  if (!c) return null;
  return new RoomServiceClient(c.url.replace(/^ws/, "http"), c.key, c.secret);
}

/** Токен входа в комнату: только эта комната, срок — длительность звонка + окно переподключения. */
export async function joinToken(room: string, identity: string, name: string, ttlSeconds: number) {
  const c = config();
  if (!c) throw new Error("LiveKit is not configured");
  const token = new AccessToken(c.key, c.secret, { identity, name, ttl: ttlSeconds });
  // Запись (egress) не выдаётся: звонки не записываются (ТЗ 3.12)
  token.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false });
  return token.toJwt();
}

/** Создать комнату заранее: не больше 3 участников (двое + вали), пустая закрывается сама. */
export async function createRoom(room: string) {
  await rooms()?.createRoom({ name: room, maxParticipants: 3, emptyTimeout: 90, departureTimeout: 60 });
}

/** Закрыть комнату — все участники сразу отключаются. */
export async function closeRoom(room: string) {
  try {
    await rooms()?.deleteRoom(room);
  } catch {
    // комнаты уже нет — это нормально
  }
}

/** Кто сейчас в комнате (identity = id пользователя). null — видеосервер недоступен. */
export async function roomIdentities(room: string): Promise<string[] | null> {
  const svc = rooms();
  if (!svc) return null;
  try {
    return (await svc.listParticipants(room)).map((p) => p.identity);
  } catch (e) {
    // «комната не найдена» — значит в ней никого
    return String((e as Error)?.message ?? "").toLowerCase().includes("not found") || (e as { status?: number })?.status === 404 ? [] : null;
  }
}
