import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, SubmitButton } from "@/components/admin/forms";
import { buttonClass, Card, Field, inputClass, PanelSkeleton } from "@/components/admin/ui";
import { ShieldCheckIcon } from "@/components/landing/icons";
import { requireAdmin } from "@/lib/auth/admin";
import { panelBase } from "@/lib/auth/permissions";
import { hasLocale, type Locale } from "@/lib/i18n/config";
import { getDictionary, type Dictionary } from "@/lib/i18n/dictionaries";
import { completeStaffProfileAction } from "./actions";

async function Welcome({ lang, dict }: { lang: Locale; dict: Dictionary["admin"] }) {
  const admin = await requireAdmin(lang, "self");
  if (admin.genderId !== null) redirect(panelBase(lang, admin.role));
  const t = dict.welcome;
  const c = dict.common;
  const messages = { ...c.errors, ...dict.users.card.messages };

  return (
    <div className="mx-auto max-w-xl space-y-5 py-4">
      <div className="text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose text-white shadow-lg shadow-rose/30">
          <ShieldCheckIcon className="h-7 w-7" strokeWidth={1.9} />
        </span>
        <h1 className="mt-4 font-display text-3xl font-bold text-navy">{t.title}</h1>
        <p className="mt-2 text-muted">{t.subtitle}</p>
      </div>
      <Card>
        <ActionForm action={completeStaffProfileAction.bind(null, lang)} messages={messages} className="space-y-5">
          <Field label={t.name} htmlFor="welcome-name" hint={t.nameHint}>
            <input id="welcome-name" name="displayName" required minLength={2} maxLength={100} autoFocus className={inputClass} />
          </Field>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-navy">{t.gender}</legend>
            <div className="grid grid-cols-2 gap-3">
              {([1, 2] as const).map((g) => (
                <label key={g} className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-line bg-white px-4 py-3.5 text-sm font-semibold text-navy transition-colors hover:border-rose/40 has-checked:border-rose has-checked:bg-rose-soft has-checked:text-rose-dark">
                  <input type="radio" name="genderId" value={g} required className="accent-rose" />
                  {g === 1 ? c.male : c.female}
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">{t.genderHint}</p>
          </fieldset>
          <SubmitButton className={`${buttonClass.primary} w-full`}>{t.submit}</SubmitButton>
        </ActionForm>
      </Card>
    </div>
  );
}

export default async function WelcomePage({ params }: PageProps<"/[lang]/admin/welcome">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Welcome lang={lang} dict={dict.admin} />
    </Suspense>
  );
}
