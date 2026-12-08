"use server";

import { refresh } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { parseEmail } from "@/lib/auth/identifier";
import { getRequestMeta } from "@/lib/auth/request";
import { getActiveUser } from "@/lib/auth/user";
import { hasLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionaries";
import { deliverMessage } from "@/lib/messaging";
import { cancelInvitation, createInvitation, createLoginLink, PERMISSIONS, RELATIONS, revokeWali, setPermission, type InviteError, type Permission, type Relation } from "@/lib/wali/wali";

export type InviteState = { ok?: boolean; link?: string; name?: string; email?: string; error?: InviteError | "delivery"; emailFailed?: boolean };

/** Пригласить вали: имя + кем приходится; e-mail по желанию. Ссылка — на экране (WhatsApp, Telegram) и письмом, если указан e-mail. */
export async function inviteAction(lang: string, _prev: InviteState, fd: FormData): Promise<InviteState> {
  const user = await getActiveUser();
  if (!user) return { error: "name" };
  const locale = hasLocale(lang) ? lang : "ru";
  const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ");
  const rawEmail = String(fd.get("email") ?? "").trim();
  const email = rawEmail ? parseEmail(rawEmail) : null;
  const relation = String(fd.get("relation") ?? "");
  if (name.length < 2 || name.length > 100) return { error: "name" };
  if (rawEmail && !email) return { error: "email" };
  if (!(RELATIONS as readonly string[]).includes(relation)) return { error: "name" };

  const result = await createInvitation(user.id, name, relation as Relation, email);
  if (!result.ok) return { error: result.error };
  const link = `${(process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}/${locale}/wali/${result.token}`;

  let emailFailed = false;
  if (email) {
    const dict = await getDictionary(locale);
    const t = dict.wali.accept;
    const title = t.title.replace("{name}", user.firstName ?? "");
    emailFailed = !(await deliverMessage({
      channel: "email",
      to: email,
      subject: `Nasip: ${title}`,
      text: `${title}\n\n${t.text}\n\n${link}`,
      email: { lang: locale, title, intro: [t.text, link], note: dict.wali.invite.validFor, footer: dict.email },
    }));
  }
  await writeAudit({ actorUserId: user.id, actorRole: "user", action: "wali.invited", entityType: "user", entityId: user.id, newValues: { relation }, meta: await getRequestMeta() });
  refresh();
  return { ok: true, link, name, email: email ?? undefined, emailFailed };
}

/** Новая ссылка для входа уже подключённого вали (сменил телефон). Старые ссылки гаснут. */
export async function loginLinkAction(lang: string, relationshipId: string): Promise<{ link?: string; name?: string }> {
  const user = await getActiveUser();
  if (!user) return {};
  const r = await createLoginLink(user.id, relationshipId);
  if (!r.ok) return {};
  await writeAudit({ actorUserId: user.id, actorRole: "user", action: "wali.login_link", entityType: "wali_relationship", entityId: relationshipId, meta: await getRequestMeta() });
  const locale = hasLocale(lang) ? lang : "ru";
  return { link: `${(process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "")}/${locale}/wali/${r.token}`, name: r.name };
}

export async function permissionAction(relationshipId: string, permission: string, granted: boolean) {
  const user = await getActiveUser();
  if (!user || !(PERMISSIONS as readonly string[]).includes(permission)) return { ok: false };
  const ok = await setPermission(user.id, relationshipId, permission as Permission, granted);
  refresh();
  return { ok };
}

export async function revokeAction(relationshipId: string) {
  const user = await getActiveUser();
  if (!user) return { ok: false };
  const ok = await revokeWali(user.id, relationshipId);
  if (ok) await writeAudit({ actorUserId: user.id, actorRole: "user", action: "wali.revoked", entityType: "wali_relationship", entityId: relationshipId, meta: await getRequestMeta() });
  refresh();
  return { ok };
}

export async function cancelInviteAction(invitationId: string) {
  const user = await getActiveUser();
  if (!user) return { ok: false };
  await cancelInvitation(user.id, invitationId);
  refresh();
  return { ok: true };
}
