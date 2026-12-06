"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/components/admin/forms";
import { writeAudit } from "@/lib/audit";
import { requireAdmin } from "@/lib/auth/admin";
import { panelBase } from "@/lib/auth/permissions";
import { getRequestMeta } from "@/lib/auth/request";
import { Prisma } from "@/lib/generated/prisma/client";
import { hasLocale } from "@/lib/i18n/config";
import { prisma } from "@/lib/prisma";

/**
 * Первый вход сотрудника: имя для журнала и пол указывает он сам.
 * Повторно изменить нельзя — только администратор в карточке сотрудника
 * (иначе можно было бы сменить пол и получить доступ к фото женщин).
 */
export async function completeStaffProfileAction(lang: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const locale = hasLocale(lang) ? lang : "ru";
  const admin = await requireAdmin(locale, "self");
  if (admin.genderId !== null) redirect(panelBase(locale, admin.role));

  const displayName = String(fd.get("displayName") ?? "").trim();
  const genderId = Number(fd.get("genderId"));
  if (displayName.length < 2 || displayName.length > 100) return { error: "name" };
  if (genderId !== 1 && genderId !== 2) return { error: "gender" };

  try {
    await prisma.staffProfile.create({ data: { userId: admin.id, displayName, genderId } });
  } catch (error) {
    // Профиль уже создан (например, параллельной отправкой) — менять его здесь нельзя
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") redirect(panelBase(locale, admin.role));
    throw error;
  }
  await writeAudit({
    actorUserId: admin.id,
    actorRole: admin.role,
    action: "staff.onboarding",
    entityType: "user",
    entityId: admin.id,
    newValues: { displayName, genderId },
    meta: await getRequestMeta(),
  });
  redirect(panelBase(locale, admin.role));
}
