"use server";

import { refresh } from "next/cache";
import { getActiveUser } from "@/lib/auth/user";
import { declineInterest, sendInterest, withdrawInterest, type InterestResult } from "@/lib/dating/actions";
import { prisma } from "@/lib/prisma";

/** Действия на странице «Симпатии». Заблокированный пользователь ничего не может (getActiveUser). */

/** Ответить взаимностью: та же «Проявить интерес» — встречная симпатия создаёт пару. */
export async function acceptAction(profileId: string): Promise<InterestResult> {
  const user = await getActiveUser();
  if (!user) return { ok: false, error: "not_found" };
  const result = await sendInterest(user.id, profileId, "");
  if (result.ok) refresh();
  return result;
}

async function ownerOf(profileId: string) {
  return (await prisma.profile.findUnique({ where: { id: profileId }, select: { userId: true } }))?.userId ?? null;
}

export async function declineAction(profileId: string) {
  const user = await getActiveUser();
  const other = user ? await ownerOf(profileId) : null;
  if (!user || !other) return { ok: false };
  const result = await declineInterest(user.id, other);
  refresh();
  return result;
}

export async function withdrawAction(profileId: string) {
  const user = await getActiveUser();
  const other = user ? await ownerOf(profileId) : null;
  if (!user || !other) return { ok: false };
  const result = await withdrawInterest(user.id, other);
  refresh();
  return result;
}
