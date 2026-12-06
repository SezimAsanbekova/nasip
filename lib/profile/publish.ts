import "server-only";

import type { Prisma } from "@/lib/generated/prisma/client";
import { parseSnapshot, snapshotToPreferences, snapshotToProfileUpdate } from "./snapshot";

type Tx = Prisma.TransactionClient;

/**
 * Записать снимок анкеты в «живые» колонки profiles и требования к партнёру —
 * то, что видят кандидаты. Постмодерация: вызывается сразу при отправке анкеты
 * (если автопроверка текста пройдена) и при решении модератора.
 */
export async function applySnapshot(tx: Tx, profileId: string, raw: unknown, extra: Prisma.ProfileUncheckedUpdateInput = {}) {
  const snapshot = parseSnapshot(raw);
  await tx.profile.update({
    where: { id: profileId },
    data: { ...(snapshotToProfileUpdate(snapshot) as Prisma.ProfileUncheckedUpdateInput), ...extra },
  });

  const prefs = snapshotToPreferences(snapshot);
  if (!prefs) return;
  const { regionIds, nationalityIds, ...fields } = prefs;
  const preference = await tx.profilePreference.upsert({
    where: { profileId },
    create: { profileId, ...fields },
    update: fields,
    select: { id: true },
  });
  await tx.profilePreferenceRegion.deleteMany({ where: { preferenceId: preference.id } });
  await tx.profilePreferenceNationality.deleteMany({ where: { preferenceId: preference.id } });
  if (regionIds.length) await tx.profilePreferenceRegion.createMany({ data: regionIds.map((regionId) => ({ preferenceId: preference.id, regionId })) });
  if (nationalityIds.length) await tx.profilePreferenceNationality.createMany({ data: nationalityIds.map((nationalityId) => ({ preferenceId: preference.id, nationalityId })) });
}
