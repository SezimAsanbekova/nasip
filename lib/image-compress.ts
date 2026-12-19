/**
 * Сжатие фото в браузере перед отправкой (клиентский модуль).
 * Хостинг (Vercel) принимает запрос не больше 4,5 МБ, а фото с телефона часто 5–10 МБ.
 * Маленькие файлы отправляются как есть; большие — уменьшаются до 2400 px по длинной стороне, JPEG.
 * Сервер всё равно пересжимает фото до 1600 px, так что качество в анкете не теряется.
 */
const LIMIT = 3.5 * 1024 * 1024;
const MAX_SIDE = 2400;

export async function shrinkImage(file: File): Promise<File> {
  if (file.size <= LIMIT || typeof createImageBitmap !== "function") return file;
  try {
    // imageOrientation: "from-image" — учитываем поворот из EXIF (телефоны снимают «боком»)
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    for (const quality of [0.88, 0.8, 0.7]) {
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
      if (blob && blob.size <= LIMIT) return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
    }
    return file;
  } catch {
    // Браузер не смог открыть файл — пусть решает сервер (вернёт понятную ошибку)
    return file;
  }
}
