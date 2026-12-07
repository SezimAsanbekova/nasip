"use server";

import { refresh } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { getRequestMeta } from "@/lib/auth/request";
import { getActiveUser } from "@/lib/auth/user";
import { makePrimary, removePhoto, type PhotoResult } from "@/lib/profile/photos";
import { saveDraft, submitProfile, type SubmitResult } from "@/lib/profile/wizard";

/** Автосохранение черновика мастера (ТЗ 3.4). Во время блокировки анкету менять нельзя (getActiveUser). */
export async function saveDraftAction(data: unknown): Promise<{ ok: boolean }> {
  const user = await getActiveUser();
  if (!user) return { ok: false };
  return saveDraft(user.id, data);
}

export async function submitProfileAction(data: unknown): Promise<SubmitResult> {
  const user = await getActiveUser();
  if (!user) return { ok: false, error: "not_allowed" };
  const result = await submitProfile(user.id, data);
  if (result.ok) {
    await writeAudit({ actorUserId: user.id, actorRole: "user", action: "profile.submitted", entityType: "user", entityId: user.id, meta: await getRequestMeta() });
    refresh();
  }
  return result;
}

export async function removePhotoAction(photoId: string): Promise<PhotoResult> {
  const user = await getActiveUser();
  if (!user) return { ok: false, error: "failed" };
  return removePhoto(user.id, photoId);
}

export async function makePrimaryAction(photoId: string): Promise<PhotoResult> {
  const user = await getActiveUser();
  if (!user) return { ok: false, error: "failed" };
  return makePrimary(user.id, photoId);
}
