import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { Badge, buttonClass, Card, DefinitionList, Field, fill, inputClass, Notice, PanelSkeleton, USER_STATUS_TONE } from "@/components/admin/ui";
import { AlertIcon } from "@/components/landing/icons";
import { getReport, type ReportDetail } from "@/lib/admin/reports";
import { requireAdmin } from "@/lib/auth/admin";
import { panelBase } from "@/lib/auth/permissions";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { claimReportAction, resolveReportAction } from "../actions";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function PersonCard({ title, person, base, dict }: { title: string; person: ReportDetail["reported"] | ReportDetail["reporter"]; base: string; dict: Dictionary["admin"] }) {
  return (
    <Card title={title}>
      <p className="font-semibold text-navy">{person.profile?.firstName ?? person.email ?? person.phone}</p>
      <p className="mt-0.5 text-sm text-muted">{person.email ?? person.phone}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <Badge tone={USER_STATUS_TONE[person.status]}>{dict.users.status[person.status]}</Badge>
        <Link href={`${base}/users/${person.id}`} className="text-sm font-semibold text-rose hover:text-rose-dark">{dict.reports.detail.openCard} →</Link>
      </div>
    </Card>
  );
}

async function ReportView({ lang, id, dict }: { lang: Locale; id: string; dict: Dictionary["admin"] }) {
  const admin = await requireAdmin(lang, "reports");
  const base = panelBase(lang, admin.role);
  const report = await getReport(id);
  if (!report) notFound();

  const t = dict.reports;
  const td = t.detail;
  const locale = htmlLang[lang];
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bishkek" });
  const open = report.status === "open" || report.status === "in_review";
  const mine = report.assignedToId === admin.id;
  const canSeeEvidence = mine || !open;
  const messages = { ...dict.common.errors, ...td.messages };

  return (
    <div className="space-y-5">
      <Link href={`${base}/reports`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">← {td.back}</Link>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl font-bold text-navy">{t.reasons[report.reason]}</h1>
            <Badge tone={open ? "rose" : "neutral"}>{t.status[report.status]}</Badge>
            {report.isEmergency ? <Badge tone="danger">{t.emergency}</Badge> : null}
          </div>
          <p className="mt-1 text-sm text-muted">
            {dateTime.format(report.createdAt)}
            {report.contextType ? ` · ${t.context[report.contextType as keyof typeof t.context] ?? report.contextType}` : ""}
          </p>
        </div>
        {open && !report.assignedToId ? (
          <form action={claimReportAction.bind(null, lang, id)}>
            <button type="submit" className={buttonClass.primary}>{td.claim}</button>
          </form>
        ) : open && !mine && report.assignedTo ? (
          <Badge tone="warning">{fill(td.assignedTo, { name: report.assignedTo.staffProfile?.displayName ?? report.assignedTo.email ?? "—" })}</Badge>
        ) : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-5">
          <Card title={td.description}>
            <p className="text-sm whitespace-pre-line text-navy">{report.description || td.noDescription}</p>
          </Card>

          <Card title={td.evidence}>
            {!canSeeEvidence ? (
              <Notice tone="info">{td.evidenceLocked}</Notice>
            ) : report.evidence.length === 0 ? (
              <p className="text-sm text-muted">{td.noEvidence}</p>
            ) : (
              <ul className="space-y-3">
                {report.evidence.map((e) => (
                  <li key={e.id} className="rounded-2xl bg-blush px-4 py-3 text-sm">
                    <p className="text-xs font-bold tracking-wide text-muted uppercase">
                      {td.evidenceTypes[e.evidenceType as keyof typeof td.evidenceTypes] ?? e.evidenceType}
                      {e.message ? ` · ${e.message.senderUserId === report.reported.id ? td.fromReported : td.fromOther} · ${dateTime.format(e.message.createdAt)}` : ""}
                    </p>
                    {e.message ? <p className="mt-1 whitespace-pre-line text-navy">{e.message.body}</p> : null}
                    {e.snapshot ? <pre className="mt-1 overflow-x-auto text-xs whitespace-pre-wrap text-navy/80">{JSON.stringify(e.snapshot, null, 2)}</pre> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {!open ? (
            <Card title={td.resolution}>
              <p className="text-sm whitespace-pre-line text-navy">{report.resolution}</p>
              {report.resolvedAt ? <p className="mt-2 text-xs text-muted">{fill(td.resolvedAt, { date: dateTime.format(report.resolvedAt) })}</p> : null}
            </Card>
          ) : null}
        </div>

        <aside className="space-y-5">
          {open && mine ? (
            <Card title={td.decision.title}>
              <ActionForm action={resolveReportAction.bind(null, lang, id)} messages={messages} className="space-y-3">
                <fieldset className="space-y-1.5">
                  {(["dismiss", "warning", "temporary_ban", "permanent_ban"] as const).map((d) => (
                    <label key={d} className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-sm text-navy has-checked:bg-blush has-checked:font-semibold">
                      <input type="radio" name="decision" value={d} required defaultChecked={d === "dismiss"} className="accent-rose" />
                      {td.decision[d]}
                    </label>
                  ))}
                </fieldset>
                <Field label={td.decision.days} htmlFor="report-days">
                  <input id="report-days" name="days" type="number" min={1} max={365} defaultValue={3} className={inputClass} />
                </Field>
                <Field label={td.decision.text} htmlFor="report-resolution" hint={td.decision.textHint}>
                  <textarea id="report-resolution" name="resolution" required minLength={5} maxLength={1000} rows={4} className={inputClass} />
                </Field>
                <SubmitButton className={`${buttonClass.primary} w-full`}>{td.decision.submit}</SubmitButton>
              </ActionForm>
            </Card>
          ) : null}

          <Card title={td.signals}>
            {report.recentReporters >= 3 ? (
              <p className="mb-3 flex items-start gap-2 text-sm font-semibold text-amber-800">
                <AlertIcon className="mt-px h-4 w-4 shrink-0" strokeWidth={2.2} />
                {td.autoHide}
              </p>
            ) : null}
            <DefinitionList
              items={[
                { label: td.signalLabels.recent, value: report.recentReporters },
                { label: td.signalLabels.total, value: report.totalAgainst },
                { label: td.signalLabels.sanctions, value: report.previousSanctions },
                ...(report.videoCall ? [{ label: td.signalLabels.call, value: `${report.videoCall.durationSeconds ?? 0}` }] : []),
              ]}
            />
          </Card>

          <PersonCard title={td.reported} person={report.reported} base={base} dict={dict} />
          <PersonCard title={td.reporter} person={report.reporter} base={base} dict={dict} />
        </aside>
      </div>
    </div>
  );
}

type Props = PageProps<"/[lang]/admin/reports/[id]">;

/** id из адреса — данные запроса: читаем внутри Suspense, иначе Next.js блокирует пререндер. */
async function Content({ params }: { params: Props["params"] }) {
  const { lang, id } = await params;
  if (!hasLocale(lang) || (!UUID_RE.test(id))) notFound();
  const dict = await getDictionary(lang);
  return <ReportView lang={lang} id={id} dict={dict.admin} />;
}

export default function ReportPage({ params }: Props) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}
