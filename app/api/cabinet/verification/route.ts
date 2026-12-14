import { writeAudit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/auth/request";
import { getActiveUser } from "@/lib/auth/user";
import { MAX_SELFIE_BYTES, submitSelfie } from "@/lib/profile/verification";

/**
 * Селфи для проверки личности (multipart, поле file). Route handler, а не Server Action:
 * у серверных действий лимит тела запроса 1 МБ.
 */
export async function POST(request: Request) {
  const user = await getActiveUser();
  if (!user) return Response.json({ ok: false, error: "failed" }, { status: 401 });

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_SELFIE_BYTES + 64 * 1024) return Response.json({ ok: false, error: "size" }, { status: 413 });

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return Response.json({ ok: false, error: "failed" }, { status: 400 });
  }
  if (!(file instanceof File)) return Response.json({ ok: false, error: "type" }, { status: 400 });
  if (file.size > MAX_SELFIE_BYTES) return Response.json({ ok: false, error: "size" }, { status: 413 });

  const result = await submitSelfie(user.id, Buffer.from(await file.arrayBuffer()));
  if (result.ok) await writeAudit({ actorUserId: user.id, actorRole: "user", action: "verification.selfie_submitted", entityType: "user", entityId: user.id, meta: await getRequestMeta() });
  return Response.json(result, { status: result.ok ? 200 : 422 });
}
