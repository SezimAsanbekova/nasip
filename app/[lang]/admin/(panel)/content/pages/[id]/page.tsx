import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { buttonClass, Card, Field, inputClass, Notice, PageHeader, PanelSkeleton } from "@/components/admin/ui";
import { getPage } from "@/lib/admin/content";
import { requireAdmin } from "@/lib/auth/admin";
import { hasLocale, locales, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { savePageAction } from "../../actions";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Search = Record<string, string | string[] | undefined>;

async function PageEditor({ lang, id, searchParams, dict }: { lang: Locale; id: string; searchParams: Promise<Search>; dict: Dictionary["admin"] }) {
  await requireAdmin(lang, "content");
  const isNew = id === "new";
  const page = isNew ? null : await getPage(id);
  if (!isNew && !page) notFound();
  const saved = (await searchParams).saved === "1";
  const t = dict.content;
  const tp = t.pages;
  const messages = { ...dict.common.errors, ...t.messages };

  return (
    <div className="space-y-5">
      <Link href={`/${lang}/admin/content?tab=pages`} className="inline-flex text-sm font-semibold text-rose hover:text-rose-dark">← {tp.back}</Link>
      <PageHeader title={page ? (page.text[lang]?.title ?? page.slug) : tp.newPage} />
      {saved ? <Notice tone="success">{t.messages.saved}</Notice> : null}

      <ActionForm action={savePageAction.bind(null, lang, page?.id ?? null)} messages={messages} className="space-y-5">
        <Card>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={tp.slug} htmlFor="page-slug" hint={tp.slugHint}>
              <input id="page-slug" name="slug" required maxLength={150} pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={page?.slug ?? ""} className={inputClass} />
            </Field>
            <Field label={tp.pageType} htmlFor="page-type" hint={tp.pageTypeHint}>
              <input id="page-type" name="pageType" required maxLength={50} defaultValue={page?.pageType ?? ""} className={inputClass} />
            </Field>
            <label className="flex items-center gap-2 self-center text-sm font-semibold text-navy">
              <input type="checkbox" name="isPublished" defaultChecked={page?.isPublished ?? false} className="accent-rose" /> {tp.published}
            </label>
          </div>
        </Card>
        <div className="grid gap-5 xl:grid-cols-2">
          {locales.map((l) => (
            <Card key={l} title={t.langs[l]}>
              <div className="space-y-3">
                <Field label={tp.pageTitle} htmlFor={`title-${l}`}>
                  <input id={`title-${l}`} name={`title_${l}`} required maxLength={255} defaultValue={page?.text[l]?.title ?? ""} className={inputClass} />
                </Field>
                <Field label={tp.body} htmlFor={`content-${l}`}>
                  <textarea id={`content-${l}`} name={`content_${l}`} required rows={14} defaultValue={page?.text[l]?.content ?? ""} className={`${inputClass} font-mono text-[13px] leading-relaxed`} />
                </Field>
                <Field label={tp.metaTitle} htmlFor={`meta-title-${l}`}>
                  <input id={`meta-title-${l}`} name={`metaTitle_${l}`} maxLength={255} defaultValue={page?.text[l]?.metaTitle ?? ""} className={inputClass} />
                </Field>
                <Field label={tp.metaDescription} htmlFor={`meta-desc-${l}`}>
                  <textarea id={`meta-desc-${l}`} name={`metaDescription_${l}`} rows={2} defaultValue={page?.text[l]?.metaDescription ?? ""} className={inputClass} />
                </Field>
              </div>
            </Card>
          ))}
        </div>
        <SubmitButton className={buttonClass.primary}>{dict.common.save}</SubmitButton>
      </ActionForm>
    </div>
  );
}

type Props = PageProps<"/[lang]/admin/content/pages/[id]">;

/** id из адреса — данные запроса: читаем внутри Suspense, иначе Next.js блокирует пререндер. */
async function Content({ params, searchParams }: { params: Props["params"]; searchParams: Props["searchParams"] }) {
  const { lang, id } = await params;
  if (!hasLocale(lang) || (id !== "new" && !UUID_RE.test(id))) notFound();
  const dict = await getDictionary(lang);
  return <PageEditor lang={lang} id={id} searchParams={searchParams} dict={dict.admin} />;
}

export default function ContentPageEditor({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}
