import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { InviteForm } from "@/components/admin/invite-form";
import { Badge, buttonClass, Card, Field, fill, inputClass, Notice, PanelSkeleton, USER_STATUS_TONE } from "@/components/admin/ui";
import { CheckIcon } from "@/components/landing/icons";
import { Select } from "@/components/ui/select";
import { releaseExpiredBans } from "@/lib/admin/sanctions";
import { getRecentActions } from "@/lib/admin/staff-activity";
import { getUserCard } from "@/lib/admin/users";
import { getActiveInvite } from "@/lib/auth/staff-invite";
import { requireAdmin } from "@/lib/auth/admin";
import { can, panelBase } from "@/lib/auth/permissions";
import { describeDevice } from "@/lib/device";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { blockUserAction, reissueInviteAction, revokeSessionsAction, saveStaffAction, setRoleAction, unblockUserAction } from "../actions";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Search = Record<string, string | string[] | undefined>;

/** Строка «подпись — значение»: длинные e-mail переносятся внутри карточки, а не вылезают за неё. */
function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-baseline gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 font-semibold [overflow-wrap:anywhere] text-navy">{children}</dd>
    </div>
  );
}

function VerifyMark({ ok, t }: { ok: boolean; t: { verified: string; notVerified: string } }) {
  return ok ? (
    <span className="ml-2 inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap text-emerald-700">
      <CheckIcon className="h-3.5 w-3.5" strokeWidth={2.6} />
      {t.verified}
    </span>
  ) : (
    <span className="ml-2 text-xs font-medium whitespace-nowrap text-muted">{t.notVerified}</span>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-blush/60 px-4 py-3 text-sm text-muted">{children}</p>;
}

async function UserCardView({ lang, id, searchParams, dict }: { lang: Locale; id: string; searchParams: Promise<Search>; dict: Dictionary["admin"] }) {
  const admin = await requireAdmin(lang, "users");
  const base = panelBase(lang, admin.role);
  await releaseExpiredBans();
  const user = await getUserCard(id, lang);
  if (!user) notFound();
  const created = (await searchParams).created === "1";
  const isStaffTarget = user.roleCodes.some((r) => r === "admin" || r === "super_admin" || r === "moderator");
  // Что делает сотрудник — видит только администратор
  const actions = admin.role === "admin" && isStaffTarget ? await getRecentActions(user.id) : null;
  const invite = admin.role === "admin" && isStaffTarget ? await getActiveInvite(user.id) : null;

  const t = dict.users;
  const tc = t.card;
  const c = dict.common;
  const locale = htmlLang[lang];
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Asia/Bishkek" });
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bishkek" });
  const messages = { ...c.errors, ...tc.messages, ...t.invite.messages };
  const canModerate = admin.role === "admin" || !isStaffTarget;
  const age = user.dateOfBirth ? new Date().getUTCFullYear() - user.dateOfBirth.getUTCFullYear() : null;
  const name = user.profile?.firstName ?? user.staffProfile?.displayName ?? null;
  const contact = user.email ?? user.phone ?? "";
  const genderId = user.profile?.genderId ?? user.staffProfile?.genderId ?? null;
  const genderName = (g: number | null | undefined) => (g === 1 ? c.male : g === 2 ? c.female : c.none);
  const initials = (name ?? contact).replace(/[^\p{L}\d]/gu, "").slice(0, 2).toUpperCase();
  const staffPending = isStaffTarget && user.status === "pending_verification";
  const blocked = Boolean(user.activeBan) || user.status === "suspended" || user.status === "banned";
  // «Был(а) в сети» — самое свежее из отметки активности и использования сессий
  const lastSeen = [user.lastActiveAt, ...user.sessions.map((s) => s.lastUsedAt)].reduce<Date | null>((max, d) => (d && (!max || d > max) ? d : max), null);

  const sessionsCard = (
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
        <Empty>{tc.noSessions}</Empty>
      ) : (
        <ul className="divide-y divide-line text-sm">
          {user.sessions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
              <span className="font-semibold text-navy">{describeDevice(s.userAgent) ?? c.none}</span>
              <span className="text-xs text-muted">
                {s.ipAddress ? `${s.ipAddress} · ` : ""}
                {dateTime.format(s.lastUsedAt ?? s.createdAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );

  return (
    <div className="space-y-6">
      <Link href={`${base}/users`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">← {tc.back}</Link>
      {created ? <Notice tone="success">{tc.created}</Notice> : null}

      {/* Шапка: кто это и в каком он состоянии */}
      <section className="flex flex-col gap-5 rounded-3xl border border-line bg-white p-5 sm:flex-row sm:items-center sm:p-6">
        <span
          aria-hidden="true"
          className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl font-display text-xl font-bold ${
            genderId === 2 ? "bg-rose-soft text-rose-dark" : "bg-violet-50 text-violet-700"
          }`}
        >
          {initials || "?"}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl font-bold [overflow-wrap:anywhere] text-navy sm:text-3xl">{name ?? contact}</h1>
            {staffPending ? <Badge tone="warning">{tc.staffPending}</Badge> : <Badge tone={USER_STATUS_TONE[user.status]}>{t.status[user.status]}</Badge>}
            {user.roleCodes.map((r) => (
              <Badge key={r} tone="info">{t.roles[r as keyof typeof t.roles] ?? r}</Badge>
            ))}
          </div>
          <p className="mt-1 text-sm [overflow-wrap:anywhere] text-muted">
            {name ? `${contact} · ` : ""}
            {genderId ? `${genderName(genderId)} · ` : ""}
            {tc.registered}: {date.format(user.createdAt)}
          </p>
        </div>
        <dl className="grid shrink-0 grid-cols-2 gap-3 sm:w-72">
          <div className="rounded-2xl bg-blush/60 px-4 py-3">
            <dt className="text-xs font-semibold text-muted">{tc.lastLogin}</dt>
            <dd className="mt-0.5 text-sm font-bold text-navy">{user.lastLoginAt ? dateTime.format(user.lastLoginAt) : tc.never}</dd>
          </div>
          <div className="rounded-2xl bg-blush/60 px-4 py-3">
            <dt className="text-xs font-semibold text-muted">{tc.lastActive}</dt>
            <dd className="mt-0.5 text-sm font-bold text-navy">{lastSeen ? dateTime.format(lastSeen) : tc.never}</dd>
          </div>
        </dl>
      </section>

      {user.activeBan ? (
        <Notice tone="warning">
          {user.activeBan.endsAt ? fill(tc.activeBan, { date: dateTime.format(user.activeBan.endsAt) }) : tc.activeBanForever}
          {" · "}
          {fill(tc.banReason, { reason: user.activeBan.reason })}
        </Notice>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-6">
          <Card title={tc.contacts}>
            <dl className="divide-y divide-line">
              <InfoRow label={tc.phone}>
                {user.phone ?? "—"}
                {isStaffTarget || !user.phone ? null : <VerifyMark ok={Boolean(user.phoneVerifiedAt)} t={tc} />}
              </InfoRow>
              <InfoRow label={tc.email}>
                {user.email ? (
                  <>
                    {user.email}
                    {isStaffTarget ? null : <VerifyMark ok={Boolean(user.emailVerifiedAt)} t={tc} />}
                  </>
                ) : (
                  <span className="font-normal text-muted">{c.none}</span>
                )}
              </InfoRow>
              {isStaffTarget ? null : <InfoRow label={tc.age}>{age !== null ? fill(tc.years, { n: age }) : c.none}</InfoRow>}
              <InfoRow label={tc.language}>{user.preferredLanguageCode === "kg" ? "Кыргызча" : "Русский"}</InfoRow>
            </dl>
          </Card>

          {isStaffTarget ? (
            <>
              {actions ? (
                <Card
                  title={tc.activity.title}
                  actions={<Link href={`${base}/audit?actor=${user.id}`} className="text-sm font-semibold text-rose hover:text-rose-dark">{tc.activity.all} →</Link>}
                >
                  {actions.length === 0 ? (
                    <Empty>{tc.activity.empty}</Empty>
                  ) : (
                    <ul className="divide-y divide-line text-sm">
                      {actions.map((a) => (
                        <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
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
              {sessionsCard}
            </>
          ) : (
            <>
              <Card title={tc.profile}>
                {user.profile ? (
                  <dl className="grid gap-x-8 divide-y divide-line sm:grid-cols-2 sm:divide-y-0">
                    <InfoRow label={t.columns.profile}>{t.profileStatus[user.profile.moderationStatus]}</InfoRow>
                    <InfoRow label={tc.gender}>{genderName(user.profile.genderId)}</InfoRow>
                    <InfoRow label={tc.region}>{user.profile.region?.translations[0]?.name ?? c.none}</InfoRow>
                    <InfoRow label={tc.nationality}>{user.profile.nationality?.translations[0]?.name ?? c.none}</InfoRow>
                    <InfoRow label={tc.completion}>{user.profile.completionPercent}%</InfoRow>
                    <InfoRow label={tc.inSearch}>{user.profile.isSearchable ? c.yes : c.no}</InfoRow>
                    <InfoRow label={tc.verification}>{user.profile.isVerified ? c.yes : c.no}</InfoRow>
                  </dl>
                ) : (
                  <Empty>{tc.noProfile}</Empty>
                )}
              </Card>

              <div className="grid gap-6 md:grid-cols-2">
                <Card title={tc.reports}>
                  <p className="mb-3 text-sm text-muted">{fill(tc.reportsCount, { against: user._count.reportsAgainst, filed: user._count.reportsFiled })}</p>
                  {user.reportsAgainst.length === 0 ? (
                    <Empty>{tc.noReports}</Empty>
                  ) : (
                    <ul className="space-y-2 text-sm">
                      {user.reportsAgainst.map((r) => (
                        <li key={r.id} className="flex justify-between gap-3">
                          <Link href={`${base}/reports/${r.id}`} className="text-navy hover:text-rose">{dict.reports.reasons[r.reason]}</Link>
                          <span className="text-xs text-muted">{dict.reports.status[r.status]} · {date.format(r.createdAt)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
                <Card title={tc.violations}>
                  {user.violations.length === 0 ? (
                    <Empty>{tc.noViolations}</Empty>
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
              </div>
              {sessionsCard}
            </>
          )}

          {/* История санкций — только если они были */}
          {user.sanctions.length > 0 ? (
            <Card title={tc.sanctions}>
              <ul className="divide-y divide-line text-sm">
                {user.sanctions.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-start justify-between gap-2 py-3 first:pt-0 last:pb-0">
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
            </Card>
          ) : null}
        </div>

        <aside className="space-y-6">
          {can(admin.role, "users.manageStaff") && isStaffTarget && user.id !== admin.id ? (
            <Card title={t.invite.title}>
              <p className="mb-4 text-sm leading-relaxed text-navy/80">
                {staffPending ? (invite ? fill(t.invite.pendingUntil, { date: dateTime.format(invite.expiresAt) }) : t.invite.pendingExpired) : t.invite.resetHint}
              </p>
              <InviteForm action={reissueInviteAction.bind(null, lang, user.id)} messages={messages} lang={lang} t={{ ...t.invite, openCard: undefined, loginUrl: `/${lang}/login/invite` }}>
                <SubmitButton className={`${buttonClass.primary} w-full`}>{staffPending ? t.invite.reissue : t.invite.resetPassword}</SubmitButton>
              </InviteForm>
            </Card>
          ) : null}

          {can(admin.role, "users.manageStaff") && isStaffTarget ? (
            <Card title={tc.staff.title}>
              <p className="mb-4 text-xs text-muted">{tc.staff.hint}</p>
              <ActionForm action={saveStaffAction.bind(null, lang, user.id)} messages={messages} className="space-y-3">
                <Field label={tc.staff.displayName} htmlFor="staff-name">
                  <input id="staff-name" name="displayName" required minLength={2} maxLength={100} defaultValue={user.staffProfile?.displayName ?? ""} className={inputClass} />
                </Field>
                <Field label={tc.staff.gender} htmlFor="staff-gender">
                  <Select
                    id="staff-gender"
                    name="genderId"
                    required
                    defaultValue={user.staffProfile?.genderId ? String(user.staffProfile.genderId) : ""}
                    className={inputClass}
                    options={[{ value: "1", label: c.male }, { value: "2", label: c.female }]}
                  />
                </Field>
                <SubmitButton className={`${buttonClass.secondary} w-full`}>{c.save}</SubmitButton>
              </ActionForm>
            </Card>
          ) : null}

          {can(admin.role, "users.changeRole") ? (
            <Card title={tc.roles.title}>
              <ul className="divide-y divide-line">
                {(["moderator", "admin"] as const).map((role) => {
                  const has = user.roleCodes.includes(role);
                  return (
                    <li key={role} className="flex items-center justify-between gap-2 py-2.5 text-sm first:pt-0 last:pb-0">
                      <span className="flex items-center gap-2 font-semibold text-navy">
                        <span className={`h-2 w-2 rounded-full ${has ? "bg-emerald-500" : "bg-line"}`} aria-hidden="true" />
                        {t.roles[role]}
                      </span>
                      <ActionForm action={setRoleAction.bind(null, lang, user.id)} messages={messages}>
                        <input type="hidden" name="role" value={role} />
                        <input type="hidden" name="grant" value={has ? "0" : "1"} />
                        <SubmitButton className={has ? buttonClass.danger : buttonClass.secondary}>{has ? tc.roles.revoke : tc.roles.grant}</SubmitButton>
                      </ActionForm>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 text-xs text-muted">{tc.roles.hint}</p>
            </Card>
          ) : null}

          {canModerate && user.id !== admin.id ? (
            blocked ? (
              <Card title={tc.unblock.title}>
                <ActionForm action={unblockUserAction.bind(null, lang, user.id)} messages={messages} className="space-y-3">
                  <Field label={tc.unblock.reason} htmlFor="unblock-reason">
                    <textarea id="unblock-reason" name="reason" required minLength={5} maxLength={500} rows={3} className={inputClass} />
                  </Field>
                  <SubmitButton className={`${buttonClass.success} w-full`}>{tc.unblock.submit}</SubmitButton>
                </ActionForm>
              </Card>
            ) : (
              // Опасное действие свёрнуто: форма раскрывается по клику
              <details className="group rounded-3xl border border-red-100 bg-white">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 py-4 font-display font-semibold text-red-700 [&::-webkit-details-marker]:hidden">
                  {tc.dangerZone}
                  <span className="text-lg transition-transform group-open:rotate-45" aria-hidden="true">+</span>
                </summary>
                <div className="border-t border-red-100 px-5 pt-4 pb-5">
                  <p className="mb-4 text-xs text-muted">{tc.dangerHint}</p>
                  <ActionForm action={blockUserAction.bind(null, lang, user.id)} messages={messages} className="space-y-4">
                    <fieldset className="grid grid-cols-2 gap-2">
                      <legend className="mb-2 text-sm font-semibold text-navy">{tc.block.type}</legend>
                      <label className="flex cursor-pointer items-center justify-center rounded-2xl border border-line px-3 py-2.5 text-center text-sm font-semibold text-navy has-checked:border-red-300 has-checked:bg-red-50 has-checked:text-red-700">
                        <input type="radio" name="type" value="temporary_ban" defaultChecked className="sr-only" /> {tc.block.temporary}
                      </label>
                      <label className="flex cursor-pointer items-center justify-center rounded-2xl border border-line px-3 py-2.5 text-center text-sm font-semibold text-navy has-checked:border-red-300 has-checked:bg-red-50 has-checked:text-red-700">
                        <input type="radio" name="type" value="permanent_ban" className="sr-only" /> {tc.block.permanentShort}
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
                </div>
              </details>
            )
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
  if (!hasLocale(lang) || !UUID_RE.test(id)) notFound();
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
