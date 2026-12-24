"use server";

import { redirect } from "next/navigation";
import type { FormState } from "@/components/admin/forms";
import { writeAudit } from "@/lib/audit";
import { isValidPassword } from "@/lib/auth/password";
import { getRequestMeta } from "@/lib/auth/request";
import { issueSession } from "@/lib/auth/session";
import { acceptStaffInvite } from "@/lib/auth/staff-invite";
import { parseIdentifier } from "@/lib/auth/staff-login";
import { hasLocale } from "@/lib/i18n/config";

/** Активация аккаунта сотрудника по коду приглашения: свой пароль, имя и пол. */
export async function acceptInviteAction(lang: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const locale = hasLocale(lang) ? lang : "ru";
  const identifier = parseIdentifier(String(fd.get("login") ?? ""));
  const code = String(fd.get("code") ?? "").replace(/\D/g, "");
  const displayName = String(fd.get("displayName") ?? "").trim();
  const genderId = Number(fd.get("genderId"));
  const password = String(fd.get("password") ?? "");
  const repeat = String(fd.get("password2") ?? "");

  if (!identifier) return { error: "login" };
  if (code.length !== 8) return { error: "code" };
  if (displayName.length < 2 || displayName.length > 100) return { error: "name" };
  if (genderId !== 1 && genderId !== 2) return { error: "gender" };
  // Пароль сотрудника — любой, какой он сам выберет (без требований к длине и составу)
  if (!isValidPassword(password)) return { error: "password" };
  if (password !== repeat) return { error: "mismatch" };

  const meta = await getRequestMeta();
  const result = await acceptStaffInvite({ identifier, code, password, displayName, genderId }, meta);
  if (!result.ok) return { error: result.error };

  await issueSession(result.userId, result.role, meta);
  await writeAudit({ actorUserId: result.userId, actorRole: result.role, action: "staff.invite_accepted", entityType: "user", entityId: result.userId, meta });
  redirect(`/${locale}/${result.role === "admin" ? "admin" : "moderator"}`);
}
