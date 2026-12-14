/** Приватность фото (ТЗ 3.5): у женщин фото всегда размыты до взаимной симпатии, у мужчин — по желанию. */

export const PRIVACY_SELECT = { select: { photoVisibility: true } } as const;

type Privacy = { photoVisibility: string } | null | undefined;

/** Фото этого человека показываются размытыми, пока нет взаимной симпатии. */
export function photosPrivate(genderId: number, privacy: Privacy) {
  return genderId === 2 || privacy?.photoVisibility === "blurred";
}
