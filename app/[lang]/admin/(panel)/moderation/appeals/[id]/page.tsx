import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DecisionPanel } from "@/components/admin/moderation/decision-panel";
import { Badge, Card, DefinitionList, fill, PanelSkeleton } from "@/components/admin/ui";
import { getAppeal, isOwnSanction } from "@/lib/admin/moderation";
import { requireAdmin } from "@/lib/auth/admin";
import { panelBase } from "@/lib/auth/permissions";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { decideAppealAction } from "../../actions";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function AppealView({ lang, id, dict }: { lang: Locale; id: string; dict: Dictionary["admin"] }) {
  const admin = await requireAdmin(lang, "moderation");
  const base = panelBase(lang, admin.role);
  const appeal = await getAppeal(id);
  if (!appeal) notFound();

  const ti = dict.moderation.item;
  const ta = ti.appeal;
  const tc = dict.users.card;
  const dateTime = new Intl.DateTimeFormat(htmlLang[lang], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bishkek" });
  const pending = appeal.status === "pending";
  const ownSanction = isOwnSanction(admin, appeal);

  return (
    <div className="space-y-5">
      <Link href={`${base}/moderation?tab=appeal`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">← {ti.back}</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl font-bold text-navy">{appeal.user.profile?.firstName ?? appeal.user.email ?? appeal.user.phone}</h1>
        <Badge tone={pending ? "rose" : appeal.status === "approved" ? "success" : "neutral"}>{ta.title}</Badge>
      </div>
      <p className="text-sm text-muted">{dateTime.format(appeal.createdAt)}</p>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-5">
          <Card title={ta.text}>
            <p className="text-sm whitespace-pre-line text-navy">{appeal.text}</p>
          </Card>
          {appeal.sanction ? (
            <Card title={ta.sanction}>
              <DefinitionList
                items={[
                  { label: tc.block.type, value: tc.sanctionTypes[appeal.sanction.type] },
                  { label: tc.block.reason, value: appeal.sanction.reason },
                  { label: ta.startsAt, value: dateTime.format(appeal.sanction.startsAt) },
                  { label: ta.endsAt, value: appeal.sanction.endsAt ? dateTime.format(appeal.sanction.endsAt) : tc.forever },
                ]}
              />
            </Card>
          ) : null}
          {appeal.violation ? (
            <Card title={ta.violation}>
              <p className="text-sm text-navy">{appeal.violation.violationType} · {fill(tc.severity, { n: appeal.violation.severity })} · {appeal.violation.detectedBy}</p>
            </Card>
          ) : null}
          {!pending ? (
            <Card title={ta.decision}>
              <p className="text-sm whitespace-pre-line text-navy">{appeal.decision}</p>
              {appeal.decidedAt ? <p className="mt-2 text-xs text-muted">{fill(ta.decided, { date: dateTime.format(appeal.decidedAt) })}</p> : null}
            </Card>
          ) : null}
        </div>
        <aside className="space-y-5">
          {pending && ownSanction ? (
            <Card>
              <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 ring-1 ring-amber-200">{ta.ownSanction}</p>
            </Card>
          ) : pending ? (
            <Card>
              <DecisionPanel
                action={decideAppealAction.bind(null, lang, id)}
                reasons={[]}
                allowChanges={false}
                disabled={false}
                t={ti}
                labels={{ approve: ta.approve, reject: ta.reject, rejectTitle: ta.reject, commentHint: ta.decisionHint }}
              />
            </Card>
          ) : null}
          <Card>
            <Link href={`${base}/users/${appeal.user.id}`} className="text-sm font-semibold text-rose hover:text-rose-dark">{ta.openUser} →</Link>
          </Card>
        </aside>
      </div>
    </div>
  );
}

type Props = PageProps<"/[lang]/admin/moderation/appeals/[id]">;

/** id из адреса — данные запроса: читаем внутри Suspense, иначе Next.js блокирует пререндер. */
async function Content({ params }: { params: Props["params"] }) {
  const { lang, id } = await params;
  if (!hasLocale(lang) || (!UUID_RE.test(id))) notFound();
  const dict = await getDictionary(lang);
  return <AppealView lang={lang} id={id} dict={dict.admin} />;
}

export default function AppealPage({ params }: Props) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Content params={params} />
    </Suspense>
  );
}
