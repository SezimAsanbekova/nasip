import { getActiveUser } from "@/lib/auth/user";
import { MAX_PHOTO_BYTES, uploadPhoto } from "@/lib/profile/photos";

/**
 * Загрузка фото анкеты (multipart, поле file). Route handler, а не Server Action:
 * у серверных действий лимит тела запроса 1 МБ, а фото — до 10 МБ.
 */
export async function POST(request: Request) {
  // Заблокированный пользователь фото не загружает
  const user = await getActiveUser();
  if (!user) return Response.json({ ok: false, error: "failed" }, { status: 401 });

  // Слишком большой запрос отклоняем, не читая его целиком
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_PHOTO_BYTES + 64 * 1024) return Response.json({ ok: false, error: "size" }, { status: 413 });

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return Response.json({ ok: false, error: "failed" }, { status: 400 });
  }
  if (!(file instanceof File)) return Response.json({ ok: false, error: "type" }, { status: 400 });
  if (file.size > MAX_PHOTO_BYTES) return Response.json({ ok: false, error: "size" }, { status: 413 });

  const result = await uploadPhoto(user.id, Buffer.from(await file.arrayBuffer()));
  return Response.json(result, { status: result.ok ? 200 : 422 });
}
