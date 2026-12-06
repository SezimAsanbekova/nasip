import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AutoClaim } from "@/components/admin/moderation/auto-claim";
import { DecisionPanel } from "@/components/admin/moderation/decision-panel";
import { DiffTable, type DiffRow } from "@/components/admin/moderation/diff-table";
import { AlertIcon, CheckIcon, ShieldCheckIcon } from "@/components/landing/icons";
import { getQueueItem, getReasons, type PhotoInfo, type QueueItem } from "@/lib/admin/moderation";
import { requireAdmin } from "@/lib/auth/admin";
import { panelBase } from "@/lib/auth/permissions";
import { hasLocale, htmlLang, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { SNAPSHOT_FIELDS, type ProfileSnapshot, type SnapshotField } from "@/lib/profile/snapshot";
import { autoClaimAction, decideAction, releaseAction } from "../actions";

type Texts = Dictionary["admin"]["moderation"];
type ItemTexts = Texts["item"];
type Search = Record<string, string | string[] | undefined>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));

function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-line bg-white p-5">
      {title ? <h2 className="mb-3 font-display text-base font-semibold text-navy">{title}</h2> : null}
      {children}
    </section>
  );
}

/** Приватное изображение через route handler с проверкой прав (не next/image). */
function PrivateImage({ src, alt, className }: { src: string; alt: string; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- файл отдаётся только после проверки прав
  return <img src={src} alt={alt} className={className} />;
}

type ProfileTexts = Dictionary["profileForm"];

function formatValue(field: SnapshotField, snapshot: ProfileSnapshot, names: Record<string, string>, t: ItemTexts, pf: ProfileTexts): string | null {
  const value = snapshot[field];
  if (value === undefined || value === null || value === "") return null;
  if (Array.isArray(value)) {
    if (value.length === 0) return pf.any;
    const label = (v: string) =>
      field === "prefRegionIds" || field === "prefNationalityIds" ? (names[v] ?? v) : field === "prefMaritalStatuses" ? (pf.options.maritalStatus[v as keyof ProfileTexts["options"]["maritalStatus"]] ?? v) : ((pf.options.languages as Record<string, string>)[v] ?? v);
    return value.map(label).join(", ");
  }
  if (field === "regionId" || field === "nationalityId") return names[value as string] ?? String(value);
  if (field === "maritalStatus") return t.marital[value as keyof ItemTexts["marital"]] ?? String(value);
  if (field === "prefAcceptsChildren" || field === "childrenLiveTogether") return value ? t.yes : t.no;
  if (typeof value === "boolean") return value ? t.yes : t.no;
  const options = (pf.options as Record<string, Record<string, string> | undefined>)[field === "prefReligiosity" ? "prefReligiosity" : field];
  return options?.[value as string] ?? String(value);
}

function buildDiff(item: Extract<QueueItem, { kind: "profile" }>, t: ItemTexts, pf: ProfileTexts): DiffRow[] {
  return SNAPSHOT_FIELDS.map((field) => {
    const after = formatValue(field, item.version.snapshot, item.names, t, pf);
    const before = item.baseline ? formatValue(field, item.baseline, item.names, t, pf) : null;
    return { key: field, label: pf.labels[field], before, after: after ?? "—", changed: !item.baseline || before !== after };
  });
}

function PhotoStrip({ photos, t }: { photos: PhotoInfo[]; t: ItemTexts }) {
  if (photos.length === 0) return <p className="text-sm text-muted">{t.noPhotos}</p>;
  return (
    <ul className="grid grid-cols-3 gap-2">
      {photos.map((p) => (
        <li key={p.id} className="relative">
          <PrivateImage src={`/api/admin/photos/${p.id}`} alt="" className={`aspect-square w-full rounded-xl object-cover ${p.isPrimary ? "ring-2 ring-rose" : ""}`} />
          <span className="absolute inset-x-1 bottom-1 rounded-lg bg-navy/75 px-1.5 py-0.5 text-center text-[0.65rem] font-semibold text-white">{t.photoStatus[p.status]}</span>
        </li>
      ))}
    </ul>
  );
}

function AiResults({ results, t, locale }: { results: { source: string; verdict: string; score: number | null }[]; t: ItemTexts; locale: string }) {
  if (results.length === 0) return <p className="text-sm text-muted">{t.ai.none}</p>;
  const pct = new Intl.NumberFormat(locale, { style: "percent" });
  return (
    <ul className="space-y-2 text-sm">
      {results.map((r, i) => (
        <li key={i} className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-navy/80">{r.source}</span>
          <span className="font-semibold text-navy">
            {t.ai.verdict[r.verdict as keyof ItemTexts["ai"]["verdict"]] ?? r.verdict}
            {r.score !== null ? ` · ${fill(t.ai.score, { value: pct.format(r.score) })}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

type Reviewable = Exclude<QueueItem, { kind: "forbidden" | "unsupported" }>;

function MainContent({ item, t, ti, pf, locale, dateTime }: { item: Reviewable; t: Texts; ti: ItemTexts; pf: ProfileTexts; locale: string; dateTime: Intl.DateTimeFormat }) {
  switch (item.kind) {
    case "profile":
      return (
        <>
          <Card>
            <p className="mb-3 text-sm text-muted">{item.baseline ? ti.changedReview : ti.firstReview}</p>
            <DiffTable rows={buildDiff(item, ti, pf)} hasBaseline={Boolean(item.baseline)} t={ti.diff} />
          </Card>
          <Card title={ti.photos}>{item.photos ? <PhotoStrip photos={item.photos} t={ti} /> : <p className="text-sm text-muted">{ti.photosHidden}</p>}</Card>
        </>
      );
    case "photo":
      return (
        <>
          <Card>
            <div className="flex justify-center rounded-2xl bg-blush p-3">
              <PrivateImage src={`/api/admin/photos/${item.photo.id}`} alt={ti.photoAlt} className="max-h-[70vh] w-auto rounded-xl object-contain" />
            </div>
            <p className="mt-3 text-sm text-muted">
              {item.photo.isPrimary ? `${t.preview.primary} · ` : ""}
              {item.photo.width && item.photo.height ? `${item.photo.width}×${item.photo.height}` : null}
            </p>
          </Card>
          <Card title={ti.otherPhotos}>
            <PhotoStrip photos={item.otherPhotos} t={ti} />
          </Card>
        </>
      );
    case "verification":
      return (
        <Card title={ti.verification[item.verification.type === "document" ? "document" : "selfie"]}>
          <p className="mb-3 text-sm text-muted">{ti.verification.compare}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <figure>
              <figcaption className="mb-1.5 text-xs font-bold tracking-wide text-muted uppercase">{ti.verification.submitted}</figcaption>
              {item.verification.hasFile ? (
                <PrivateImage src={`/api/admin/verifications/${item.verification.id}`} alt={ti.verification.submitted} className="w-full rounded-2xl bg-blush object-contain" />
              ) : (
                <p className="rounded-2xl bg-blush px-4 py-10 text-center text-sm text-muted">{ti.verification.noFile}</p>
              )}
            </figure>
            <figure>
              <figcaption className="mb-1.5 text-xs font-bold tracking-wide text-muted uppercase">{ti.verification.profilePhoto}</figcaption>
              {item.primaryPhotoId ? (
                <PrivateImage src={`/api/admin/photos/${item.primaryPhotoId}`} alt={ti.verification.profilePhoto} className="w-full rounded-2xl bg-blush object-contain" />
              ) : (
                <p className="rounded-2xl bg-blush px-4 py-10 text-center text-sm text-muted">{ti.verification.noProfilePhoto}</p>
              )}
            </figure>
          </div>
          {item.verification.type === "document" ? <p className="mt-3 text-xs text-muted">{ti.verification.documentNote}</p> : null}
        </Card>
      );
    case "message":
      return (
        <>
          <Card title={ti.message.title}>
            <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm whitespace-pre-line text-navy ring-1 ring-amber-200">{item.message.body}</p>
            <p className="mt-2 text-xs text-muted">{dateTime.format(item.message.createdAt)}</p>
          </Card>
          <Card title={ti.message.context}>
            {item.context.length === 0 ? (
              <p className="text-sm text-muted">—</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {item.context.map((c, i) => (
                  <li key={i} className={`max-w-[85%] rounded-2xl px-3.5 py-2 ${c.mine ? "ml-auto bg-rose-soft text-navy" : "bg-blush text-navy"}`}>
                    <span className="block text-[0.65rem] font-bold tracking-wide text-muted uppercase">{c.mine ? ti.message.author : ti.message.other}</span>
                    {c.body}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={ti.ai.title}>
            <AiResults results={item.ai} t={ti} locale={locale} />
            {item.ai.some((r) => r.categories) ? (
              <pre className="mt-3 overflow-x-auto rounded-xl bg-blush p-3 text-xs whitespace-pre-wrap text-navy/80">
                {JSON.stringify(item.ai.find((r) => r.categories)?.categories, null, 2)}
              </pre>
            ) : null}
          </Card>
        </>
      );
  }
}

async function Review({ lang, id, searchParams, t, pf }: { lang: Locale; id: string; searchParams: Promise<Search>; t: Texts; pf: ProfileTexts }) {
  const admin = await requireAdmin(lang, "moderation");
  const panel = panelBase(lang, admin.role);
  const done = (await searchParams).done === "1";
  const item = await getQueueItem(id, { id: admin.id, genderId: admin.genderId }, lang);
  if (!item) notFound();

  const ti = t.item;
  const locale = htmlLang[lang];
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bishkek" });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "Asia/Bishkek" });
  const { base } = item;
  const tab = item.kind === "unsupported" ? item.entityType : item.kind === "forbidden" ? "photo" : item.kind;
  const isMine = base.assigneeId === admin.id && base.status !== "completed";
  const lockedByOther = base.assigneeId !== null && base.assigneeId !== admin.id && base.lockActive && base.status !== "completed";
  const subject = "subject" in item ? item.subject : null;
  const reviewable = item.kind !== "forbidden" && item.kind !== "unsupported";
  const reasons = item.kind === "profile" || item.kind === "photo" || item.kind === "verification" ? await getReasons(item.kind, lang) : [];

  return (
    <div className="space-y-5">
      <Link href={`${panel}/moderation?tab=${tab}`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">
        ← {ti.back}
      </Link>

      {done ? (
        <p role="status" className="flex items-center gap-2.5 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">
          <CheckIcon className="h-5 w-5 shrink-0" strokeWidth={2.4} />
          {ti.done}
        </p>
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-rose">{t.tabs[tab as keyof Texts["tabs"]] ?? tab}</p>
          <h1 className="font-display text-3xl font-bold text-navy">{subject?.firstName ?? t.unnamed}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-muted">
            <span>{fill(ti.submitted, { date: dateTime.format(base.createdAt) })}</span>
            <span className={base.overdue ? "inline-flex items-center gap-1 font-bold text-amber-800" : undefined}>
              {base.overdue ? <AlertIcon className="h-4 w-4" strokeWidth={2.2} /> : null}
              {fill(ti.due, { date: dateTime.format(base.dueAt) })}
            </span>
            <span className="rounded-full bg-blush px-2.5 py-0.5 text-xs font-bold text-navy/70">{t.priority[base.priority]}</span>
          </p>
        </div>

        {reviewable && base.status !== "completed" ? (
          isMine ? (
            <form action={releaseAction.bind(null, lang, id, tab)}>
              <button type="submit" className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-navy hover:border-rose/40 hover:text-rose">
                {ti.release}
              </button>
            </form>
          ) : null
        ) : null}
      </div>

      {item.kind === "forbidden" ? (
        <p className="flex items-start gap-2.5 rounded-2xl bg-amber-50 px-4 py-4 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
          <ShieldCheckIcon className="mt-px h-5 w-5 shrink-0" strokeWidth={2} />
          {ti.forbidden}
        </p>
      ) : item.kind === "unsupported" ? (
        <p className="rounded-2xl bg-blush px-4 py-4 text-sm text-navy/80">{t.later}</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-5">
            <MainContent item={item} t={t} ti={ti} pf={pf} locale={locale} dateTime={dateTime} />
          </div>

          <aside className="space-y-5">
            <Card>
              {lockedByOther ? (
                <p className="mb-3 rounded-2xl bg-blush px-4 py-3 text-sm text-navy/80">{fill(ti.claimedByOther, { name: base.assigneeName ?? "—" })}</p>
              ) : !isMine && base.status !== "completed" ? (
                <AutoClaim claim={autoClaimAction.bind(null, lang, id)} text={ti.claiming} />
              ) : isMine ? (
                <p className="mb-3 text-xs text-muted">{ti.mine}</p>
              ) : null}
              <DecisionPanel
                action={decideAction.bind(null, lang, id)}
                reasons={reasons.map((r) => ({ id: r.id, name: r.name }))}
                allowChanges={item.kind === "profile"}
                disabled={!isMine}
                t={ti}
                labels={
                  item.kind === "message"
                    ? { approve: ti.message.deliver, reject: ti.message.block, rejectTitle: ti.message.blockTitle, commentHint: ti.message.commentHint }
                    : undefined
                }
                banAuthorLabel={item.kind === "message" ? ti.message.banAuthor : undefined}
              />
            </Card>

            {subject ? (
              <Card title={ti.subject.title}>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">{ti.subject.age}</dt>
                    <dd className="font-semibold text-navy">{subject.age !== null ? fill(ti.subject.years, { n: subject.age }) : ti.subject.unknown}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">{ti.subject.registered}</dt>
                    <dd className="font-semibold text-navy">{date.format(subject.registeredAt)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">{ti.subject.verification}</dt>
                    <dd className="font-semibold text-navy">{subject.isVerified ? ti.subject.verified : ti.subject.notVerified}</dd>
                  </div>
                </dl>
                <Link href={`${panel}/users/${subject.userId}`} className="mt-3 inline-flex text-sm font-semibold text-rose hover:text-rose-dark">
                  {ti.appeal.openUser} →
                </Link>
              </Card>
            ) : null}

            {item.kind === "photo" ? (
              <Card title={ti.ai.title}>
                <AiResults results={item.ai} t={ti} locale={locale} />
                <p className={`mt-3 flex items-start gap-2 text-sm ${item.duplicates > 0 ? "font-semibold text-amber-800" : "text-muted"}`}>
                  {item.duplicates > 0 ? <AlertIcon className="mt-px h-4 w-4 shrink-0" strokeWidth={2.2} /> : null}
                  {item.duplicates > 0 ? fill(ti.duplicates, { count: item.duplicates }) : ti.noDuplicates}
                </p>
              </Card>
            ) : null}
          </aside>
        </div>
      )}
    </div>
  );
}

function ReviewSkeleton() {
  return (
    <div className="animate-pulse space-y-5" aria-hidden="true">
      <div className="h-6 w-28 rounded-xl bg-blush" />
      <div className="h-14 w-72 rounded-2xl bg-blush" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="h-96 rounded-3xl bg-blush" />
        <div className="h-72 rounded-3xl bg-blush" />
      </div>
    </div>
  );
}

type Props = PageProps<"/[lang]/admin/moderation/[id]">;

/** id из адреса — данные запроса: читаем внутри Suspense, иначе Next.js блокирует пререндер. */
async function Content({ params, searchParams }: { params: Props["params"]; searchParams: Props["searchParams"] }) {
  const { lang, id } = await params;
  if (!hasLocale(lang) || (!UUID_RE.test(id))) notFound();
  const dict = await getDictionary(lang);
  return <Review lang={lang} id={id} searchParams={searchParams} t={dict.admin.moderation} pf={dict.profileForm} />;
}

export default function ModerationItemPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<ReviewSkeleton />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
