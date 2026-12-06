import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { InviteForm } from "@/components/admin/invite-form";
import { Badge, buttonClass, Card, DefinitionList, Field, fill, inputClass, Notice, PanelSkeleton, USER_STATUS_TONE } from "@/components/admin/ui";
import { releaseExpiredBans } from "@/lib/admin/sanctions";
import { getRecentActions } from "@/lib/admin/staff-activity";
import { getUserCard } from "@/lib/admin/users";
import { getActiveInvite } from "@/lib/auth/staff-invite";
import { requireAdmin } from "@/lib/auth/admin";
import { can } from "@/lib/auth/permissions";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { blockUserAction, reissueInviteAction, revokeSessionsAction, saveStaffAction, setRoleAction, unblockUserAction } from "../actions";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Search = Record<string, string | string[] | undefined>;

async function UserCardView({ lang, id, searchParams, dict }: { lang: Locale; id: string; searchParams: Promise<Search>; dict: Dictionary["admin"] }) {
  const admin = await requireAdmin(lang, "users");
  await releaseExpiredBans();
  const user = await getUserCard(id, lang);
  if (!user) notFound();
  const created = (await searchParams).created === "1";
  const isStaffUser = user.roleCodes.some((r) => r === "admin" || r === "super_admin" || r === "moderator");
  // Что делает сотрудник — видит только администратор
  const actions = admin.role === "admin" && isStaffUser ? await getRecentActions(user.id) : null;
  const invite = admin.role === "admin" && isStaffUser ? await getActiveInvite(user.id) : null;

  const t = dict.users;
  const tc = t.card;
  const c = dict.common;
  const locale = htmlLang[lang];
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Asia/Bishkek" });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bishkek" });
  const messages = { ...c.errors, ...tc.messages, ...t.invite.messages };
  const isStaffTarget = user.roleCodes.some((r) => r === "admin" || r === "super_admin" || r === "moderator");
  const canModerate = admin.role === "admin" || !isStaffTarget;
  const age = user.dateOfBirth ? new Date().getUTCFullYear() - user.dateOfBirth.getUTCFullYear() : null;
  const name = user.profile?.firstName ?? user.staffProfile?.displayName ?? user.email ?? user.phone;
  const genderName = (g: number | null | undefined) => (g === 1 ? c.male : g === 2 ? c.female : c.none);

  return (
    <div className="space-y-5">
      <Link href={`/${lang}/admin/users`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">← {tc.back}</Link>
      {created ? <Notice tone="success">{tc.created}</Notice> : null}

      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl font-bold break-all text-navy">{name}</h1>
        <Badge tone={USER_STATUS_TONE[user.status]}>{t.status[user.status]}</Badge>
        {user.roleCodes.map((r) => (
          <Badge key={r} tone="info">{t.roles[r as keyof typeof t.roles] ?? r}</Badge>
        ))}
      </div>

      {user.activeBan ? (
        <Notice tone="warning">
          {user.activeBan.endsAt ? fill(tc.activeBan, { date: dateTime.format(user.activeBan.endsAt) }) : tc.activeBanForever}
          {" · "}
          {fill(tc.banReason, { reason: user.activeBan.reason })}
        </Notice>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            <Card title={tc.account}>
              <DefinitionList
                items={[
                  { label: tc.email, value: user.email ? `${user.email} · ${user.emailVerifiedAt ? tc.verified : tc.notVerified}` : c.none },
                  { label: tc.phone, value: `${user.phone} · ${user.phoneVerifiedAt ? tc.verified : tc.notVerified}` },
                  { label: tc.age, value: age !== null ? fill(tc.years, { n: age }) : c.none },
                  { label: tc.language, value: user.preferredLanguageCode.toUpperCase() },
                  { label: tc.registered, value: date.format(user.createdAt) },
                  { label: tc.lastLogin, value: user.lastLoginAt ? dateTime.format(user.lastLoginAt) : tc.never },
                  { label: tc.lastActive, value: user.lastActiveAt ? dateTime.format(user.lastActiveAt) : tc.never },
                ]}
              />
            </Card>
            <Card title={tc.profile}>
              {user.profile ? (
                <DefinitionList
                  items={[
                    { label: t.columns.profile, value: t.profileStatus[user.profile.moderationStatus] },
                    { label: tc.gender, value: genderName(user.profile.genderId) },
                    { label: tc.region, value: user.profile.region?.translations[0]?.name ?? c.none },
                    { label: tc.nationality, value: user.profile.nationality?.translations[0]?.name ?? c.none },
                    { label: tc.completion, value: `${user.profile.completionPercent}%` },
                    { label: tc.inSearch, value: user.profile.isSearchable ? c.yes : c.no },
                    { label: tc.verification, value: user.profile.isVerified ? c.yes : c.no },
                  ]}
                />
              ) : (
                <p className="text-sm text-muted">{tc.noProfile}</p>
              )}
            </Card>
          </div>

          <Card title={tc.sanctions}>
            {user.sanctions.length === 0 ? (
              <p className="text-sm text-muted">{tc.noSanctions}</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {user.sanctions.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-navy">
                        {tc.sanctionTypes[s.type]} {s.revokedAt ? <Badge>{tc.revoked}</Badge> : null}
                      </p>
                      <p className="mt-0.5 text-navy/75">{s.reason}</p>
                    </div>
                    <p className="text-right text-xs text-muted">
                      {dateTime.format(s.startsAt)} · {s.endsAt ? fill(tc.until, { date: dateTime.format(s.endsAt) }) : tc.forever}
                      {s.issuedBy ? <><br />{fill(tc.issuedBy, { name: s.issuedBy.staffProfile?.displayName ?? s.issuedBy.email ?? "—" })}</> : null}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="grid gap-5 md:grid-cols-2">
            <Card title={tc.violations}>
              {user.violations.length === 0 ? (
                <p className="text-sm text-muted">{tc.noViolations}</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {user.violations.map((v) => (
                    <li key={v.id} className="flex justify-between gap-3">
                      <span className="text-navy">{v.violationType} · {fill(tc.severity, { n: v.severity })}</span>
                      <span className="text-xs text-muted">{date.format(v.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title={tc.reports}>
              <p className="mb-3 text-sm text-muted">{fill(tc.reportsCount, { against: user._count.reportsAgainst, filed: user._count.reportsFiled })}</p>
              {user.reportsAgainst.length === 0 ? (
                <p className="text-sm text-muted">{tc.noReports}</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {user.reportsAgainst.map((r) => (
                    <li key={r.id} className="flex justify-between gap-3">
                      <Link href={`/${lang}/admin/reports/${r.id}`} className="text-navy hover:text-rose">{dict.reports.reasons[r.reason]}</Link>
                      <span className="text-xs text-muted">{dict.reports.status[r.status]} · {date.format(r.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {actions ? (
            <Card
              title={tc.activity.title}
              actions={<Link href={`/${lang}/admin/audit?actor=${user.id}`} className="text-sm font-semibold text-rose hover:text-rose-dark">{tc.activity.all} →</Link>}
            >
              {actions.length === 0 ? (
                <p className="text-sm text-muted">{tc.activity.empty}</p>
              ) : (
                <ul className="divide-y divide-line text-sm">
                  {actions.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
                      <span className="min-w-0">
                        <span className="font-semibold text-navy">{dict.actions[a.action as keyof typeof dict.actions] ?? a.action}</span>
                        {a.reason ? <span className="block truncate text-xs text-muted">{a.reason}</span> : null}
                      </span>
                      <span className="text-xs whitespace-nowrap text-muted">{dateTime.format(a.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}

          <Card
            title={tc.sessions}
            actions={
              can(admin.role, "users.revokeSessions") && user.sessions.length > 0 ? (
                <ActionForm action={revokeSessionsAction.bind(null, lang, user.id)} messages={messages}>
                  <SubmitButton className={buttonClass.secondary} confirm={tc.revokeConfirm}>{tc.revokeSessions}</SubmitButton>
                </ActionForm>
              ) : null
            }
          >
            {user.sessions.length === 0 ? (
              <p className="text-sm text-muted">{tc.noSessions}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {user.sessions.map((s) => (
                  <li key={s.id} className="flex flex-wrap justify-between gap-2">
                    <span className="max-w-md truncate text-navy/80">{s.userAgent ?? c.none}</span>
                    <span className="text-xs text-muted">{s.ipAddress ?? ""} · {dateTime.format(s.lastUsedAt ?? s.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <aside className="space-y-5">
          {canModerate && user.id !== admin.id ? (
            user.activeBan || user.status === "suspended" || user.status === "banned" ? (
              <Card title={tc.unblock.title}>
                <ActionForm action={unblockUserAction.bind(null, lang, user.id)} messages={messages} className="space-y-3">
                  <Field label={tc.unblock.reason} htmlFor="unblock-reason">
                    <textarea id="unblock-reason" name="reason" required minLength={5} maxLength={500} rows={3} className={inputClass} />
                  </Field>
                  <SubmitButton className={`${buttonClass.success} w-full`}>{tc.unblock.submit}</SubmitButton>
                </ActionForm>
              </Card>
            ) : (
              <Card title={tc.block.title}>
                <ActionForm action={blockUserAction.bind(null, lang, user.id)} messages={messages} className="space-y-3">
                  <fieldset className="space-y-1.5">
                    <legend className="mb-1.5 text-sm font-semibold text-navy">{tc.block.type}</legend>
                    <label className="flex items-center gap-2 text-sm text-navy">
                      <input type="radio" name="type" value="temporary_ban" defaultChecked className="accent-rose" /> {tc.block.temporary}
                    </label>
                    <label className="flex items-center gap-2 text-sm text-navy">
                      <input type="radio" name="type" value="permanent_ban" className="accent-rose" /> {tc.block.permanent}
                    </label>
                  </fieldset>
                  <Field label={tc.block.days} htmlFor="ban-days">
                    <input id="ban-days" name="days" type="number" min={1} max={365} defaultValue={3} className={inputClass} />
                  </Field>
                  <Field label={tc.block.reason} htmlFor="ban-reason" hint={tc.block.reasonHint}>
                    <textarea id="ban-reason" name="reason" required minLength={5} maxLength={500} rows={3} className={inputClass} />
                  </Field>
                  <SubmitButton className={`${buttonClass.danger} w-full`} confirm={tc.block.confirm}>{tc.block.submit}</SubmitButton>
                </ActionForm>
              </Card>
            )
          ) : null}

          {can(admin.role, "users.changeRole") ? (
            <Card title={tc.roles.title}>
              <p className="mb-3 text-xs text-muted">{tc.roles.hint}</p>
              <ul className="space-y-2">
                {(["moderator", "admin"] as const).map((role) => {
                  const has = user.roleCodes.includes(role);
                  return (
                    <li key={role} className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-semibold text-navy">{t.roles[role]}</span>
                      <ActionForm action={setRoleAction.bind(null, lang, user.id)} messages={messages}>
                        <input type="hidden" name="role" value={role} />
                        <input type="hidden" name="grant" value={has ? "0" : "1"} />
                        <SubmitButton className={has ? buttonClass.danger : buttonClass.secondary}>{has ? tc.roles.revoke : tc.roles.grant}</SubmitButton>
                      </ActionForm>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ) : null}

          {can(admin.role, "users.manageStaff") && isStaffTarget && user.id !== admin.id ? (
            <Card title={t.invite.title}>
              <p className="mb-3 text-sm text-navy/80">
                {user.status === "pending_verification"
                  ? invite
                    ? fill(t.invite.pendingUntil, { date: dateTime.format(invite.expiresAt) })
                    : t.invite.pendingExpired
                  : t.invite.resetHint}
              </p>
              <InviteForm action={reissueInviteAction.bind(null, lang, user.id)} messages={messages} lang={lang} t={{ ...t.invite, openCard: undefined, loginUrl: `/${lang}/login/invite` }}>
                <SubmitButton className={`${buttonClass.secondary} w-full`}>{user.status === "pending_verification" ? t.invite.reissue : t.invite.resetPassword}</SubmitButton>
              </InviteForm>
            </Card>
          ) : null}

          {can(admin.role, "users.manageStaff") && isStaffTarget ? (
            <Card title={tc.staff.title}>
              <p className="mb-3 text-xs text-muted">{tc.staff.hint}</p>
              <ActionForm action={saveStaffAction.bind(null, lang, user.id)} messages={messages} className="space-y-3">
                <Field label={tc.staff.displayName} htmlFor="staff-name">
                  <input id="staff-name" name="displayName" required minLength={2} maxLength={100} defaultValue={user.staffProfile?.displayName ?? ""} className={inputClass} />
                </Field>
                <Field label={tc.staff.gender} htmlFor="staff-gender">
                  <select id="staff-gender" name="genderId" required defaultValue={user.staffProfile?.genderId ?? ""} className={inputClass}>
                    <option value="" disabled>—</option>
                    <option value="1">{c.male}</option>
                    <option value="2">{c.female}</option>
                  </select>
                </Field>
                <SubmitButton className={`${buttonClass.primary} w-full`}>{c.save}</SubmitButton>
              </ActionForm>
            </Card>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

type Props = PageProps<"/[lang]/admin/users/[id]">;

/** id из адреса — данные запроса: читаем внутри Suspense, иначе Next.js блокирует пререндер. */
async function Content({ params, searchParams }: { params: Props["params"]; searchParams: Props["searchParams"] }) {
  const { lang, id } = await params;
  if (!hasLocale(lang) || (!UUID_RE.test(id))) notFound();
  const dict = await getDictionary(lang);
  return <UserCardView lang={lang} id={id} searchParams={searchParams} dict={dict.admin} />;
}

export default function UserCardPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
