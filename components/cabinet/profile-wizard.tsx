"use client";

import { COUNTRIES, HOME_COUNTRY, OTHER_COUNTRY } from "@/lib/profile/countries";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { makePrimaryAction, removePhotoAction, saveDraftAction, submitProfileAction } from "@/app/[lang]/cabinet/profile/actions";
import { authButtonClass, authInputClass, fillText, FormAlert, Spinner } from "@/components/auth/form-kit";
import { AlertIcon, ArrowRightIcon, CheckIcon, PlusIcon } from "@/components/landing/icons";
import { Select } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CameraCapture } from "./camera-capture";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { NumberStepper } from "@/components/ui/number-stepper";
import { TagInput } from "@/components/ui/tag-input";
import type { Dictionary } from "@/lib/i18n/dictionaries/ru";
import { shrinkImage } from "@/lib/image-compress";
import { firstStepWithError, LIMITS, nameVariants, OPTIONS, splitKnownOptions, STEPS, hasContacts, type FieldErrors, type ProfileData, type StepKey } from "@/lib/profile/fields";

/** Мастер анкеты (ТЗ 3.4): 5 шагов анкеты + фото, автосохранение черновика, отправка на модерацию. */

type Texts = Dictionary["profileForm"];
type Option = { id: string; name: string; code?: string };
type Photo = { id: string; status: "pending" | "approved" | "rejected"; isPrimary: boolean };

export type WizardProps = {
  lang: string;
  t: Texts;
  genderId: number;
  status: "draft" | "pending" | "approved" | "rejected" | "changes_requested";
  approved: boolean;
  pending: boolean;
  /** Анкету видят кандидаты */
  visible: boolean;
  rejectionReason: string | null;
  initialData: ProfileData;
  initialPhotos: Photo[];
  regions: Option[];
  nationalities: Option[];
  slaHours: number;
  /** Открыть сразу на шаге (например, «Фото» из профиля) */
  initialStep?: StepKey;
};

const MAX_PHOTOS = 5;
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Адреса /api не проходят через proxy, который продлевает вход: если access-токен
 * истёк (15 минут), продлеваем его сами и повторяем запрос один раз.
 */
async function fetchWithRefresh(input: string, init?: RequestInit) {
  const response = await fetch(input, init);
  if (response.status !== 401) return response;
  const refreshed = await fetch("/api/auth/refresh", { method: "POST" });
  return refreshed.ok ? fetch(input, init) : response;
}

const chip =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold transition-colors has-focus-visible:ring-4 has-focus-visible:ring-rose/15";
const chipOff = "border-line bg-white text-navy/80 hover:border-rose/40 hover:text-rose";
const chipOn = "border-rose bg-rose-soft text-rose-dark";

// ---------------------------------------------------------------------------
// Поля
// ---------------------------------------------------------------------------

function Field({ label, required, hint, error, htmlFor, extra, children, t }: { label: string; required?: boolean; hint?: string; error?: string; htmlFor?: string; extra?: ReactNode; children: ReactNode; t: Texts }) {
  const Tag = htmlFor ? "label" : "p";
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <Tag {...(htmlFor ? { htmlFor } : {})} className="text-sm font-semibold text-navy">
          {label}
          {required ? <span className="ml-1 text-rose" aria-label={t.required}>*</span> : null}
        </Tag>
        {extra}
      </div>
      {children}
      {error ? (
        <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-rose-dark" role="alert">
          <AlertIcon className="h-3.5 w-3.5" strokeWidth={2.2} />
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

/** Один вариант из нескольких — «таблетки» (радиокнопки). */
function Chips<V extends string>({ name, options, value, onChange, labels }: { name: string; options: readonly V[]; value: V | null | undefined; onChange: (v: V) => void; labels: Record<string, string> }) {
  return (
    <div role="radiogroup" className="flex flex-wrap gap-2">
      {options.map((o) => (
        <label key={o} className={`${chip} ${value === o ? chipOn : chipOff}`}>
          <input type="radio" name={name} value={o} checked={value === o} onChange={() => onChange(o)} className="sr-only" />
          {value === o ? <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} /> : null}
          {labels[o] ?? o}
        </label>
      ))}
    </div>
  );
}

/** Несколько вариантов — «таблетки» с галочкой. */
function MultiChips({ options, value, onChange }: { options: Option[]; value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <label key={o.id} className={`${chip} ${on ? chipOn : chipOff}`}>
            <input type="checkbox" checked={on} onChange={() => toggle(o.id)} className="sr-only" />
            {on ? <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} /> : null}
            {o.name}
          </label>
        );
      })}
    </div>
  );
}

/** Поле «свой вариант», когда выбрано «Другое» */
function OtherInput({ id, value, onChange, onBlur, notice, label, placeholder, error }: { id: string; value: string | null | undefined; onChange: (v: string) => void; onBlur?: () => void; notice?: string | null; label: string; placeholder: string; error?: string }) {
  return (
    <div className="mt-3">
      <input
        id={id}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        maxLength={LIMITS.other}
        placeholder={placeholder}
        aria-label={label}
        aria-invalid={Boolean(error) || undefined}
        autoFocus={!value}
        className={authInputClass}
      />
      {error ? <p className="mt-1.5 text-xs font-semibold text-rose-dark" role="alert">{error}</p> : null}
      {notice && !error ? (
        <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-emerald-700" role="status">
          <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} />
          {notice}
        </p>
      ) : null}
    </div>
  );
}

const toInt = (v: string) => (v.trim() === "" ? null : Number.isFinite(Number(v)) ? Math.round(Number(v)) : null);
const optionList = (field: keyof typeof OPTIONS, labels: Record<string, string>): Option[] => OPTIONS[field].map((id) => ({ id, name: labels[id] ?? id }));

// ---------------------------------------------------------------------------
// Мастер
// ---------------------------------------------------------------------------

export function ProfileWizard(props: WizardProps) {
  const { t, genderId, lang } = props;
  const [data, setData] = useState<ProfileData>(() => ({ prefMinAge: 18, prefMaxAge: 45, languages: [], prefRegionIds: [], prefNationalityIds: [], prefMaritalStatuses: [], ...props.initialData }));
  const [step, setStep] = useState(() => Math.max(0, STEPS.findIndex((s) => s.key === props.initialStep)));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [photos, setPhotos] = useState<Photo[]>(props.initialPhotos);
  const [save, setSave] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ contactsRemoved: boolean; published: boolean } | null>(null);
  const [submitting, startSubmit] = useTransition();
  const firstRender = useRef(true);
  const topRef = useRef<HTMLDivElement>(null);

  const set = <K extends keyof ProfileData>(key: K, value: ProfileData[K]) => {
    setData((d) => ({ ...d, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  // Автосохранение черновика: через секунду после последнего изменения
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    setSave("saving");
    const timer = setTimeout(() => {
      saveDraftAction(data)
        .then((r) => setSave(r.ok ? "saved" : "error"))
        .catch(() => setSave("error"));
    }, 1000);
    return () => clearTimeout(timer);
  }, [data]);

  const err = (field: keyof ProfileData) => {
    const code = errors[field];
    return code ? fillText(t.errors[code], { min: LIMITS.aboutMe[0] }) : undefined;
  };

  const goTo = (index: number) => {
    setStep(index);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const submit = () => {
    setSubmitError(null);
    startSubmit(async () => {
      const result = await submitProfileAction(data);
      if (result.ok) {
        setData(result.data);
        setSent({ contactsRemoved: result.contactsRemoved, published: result.published });
        topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if (result.error === "invalid") {
        setErrors(result.fields);
        const target = firstStepWithError(result.fields);
        if (target) goTo(STEPS.findIndex((s) => s.key === target));
      } else if (result.error === "no_photo") {
        goTo(STEPS.length - 1);
      }
      setSubmitError(t.submitErrors[result.error]);
    });
  };

  if (sent) {
    return (
      <div ref={topRef} className="rounded-3xl border border-line bg-white p-6 text-center sm:p-10">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <CheckIcon className="h-7 w-7" strokeWidth={2.6} />
        </span>
        <h2 className="mt-4 font-display text-2xl font-bold text-navy">{sent.published ? t.publishedTitle : t.sentTitle}</h2>
        <p className="mx-auto mt-2 max-w-md text-muted">{fillText(sent.published ? t.publishedText : t.sentText, { hours: props.slaHours })}</p>
        {sent.contactsRemoved ? <p className="mx-auto mt-4 max-w-md rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{t.contactsRemoved}</p> : null}
        <Link href={`/${lang}/cabinet`} className={`${authButtonClass} mt-6 max-w-xs`}>
          {t.toCabinet}
        </Link>
      </div>
    );
  }

  const current = STEPS[step].key;
  const last = step === STEPS.length - 1;
  const stepHasError = (key: StepKey) => STEPS.find((s) => s.key === key)?.fields.some((f) => errors[f as keyof ProfileData]);
  const statusInfo = props.pending ? (props.visible ? t.status.pending : t.status.pendingHidden) : t.status[props.status];

  return (
    <div ref={topRef} className="scroll-mt-24 space-y-5">
      {/* Статус анкеты */}
      {props.status !== "draft" || props.pending ? (
        <div className={`rounded-3xl px-5 py-4 ring-1 ${props.status === "rejected" && !props.pending ? "bg-red-50 ring-red-200" : props.status === "changes_requested" || (props.pending && !props.visible) ? "bg-amber-50 ring-amber-200" : "bg-emerald-50 ring-emerald-200"}`}>
          <p className="font-semibold text-navy">{statusInfo.title}</p>
          <p className="mt-0.5 text-sm text-navy/75">{fillText(statusInfo.text, { hours: props.slaHours })}</p>
          {props.rejectionReason && !props.pending ? <p className="mt-1 text-sm font-medium text-red-700">{fillText(t.reason, { reason: props.rejectionReason })}</p> : null}
        </div>
      ) : null}

      {/* Шаги */}
      <nav aria-label={t.title} className="rounded-3xl border border-line bg-white p-3 sm:p-4">
        <div className="flex items-center justify-between gap-3 px-1">
          <p className="text-xs font-bold tracking-[0.12em] text-rose uppercase">{fillText(t.stepOf, { n: step + 1, total: STEPS.length })}</p>
          <SaveState state={save} t={t} />
        </div>
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-blush">
          <div className="h-full rounded-full bg-rose-btn transition-[width] duration-500" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
        </div>
        <ol className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
          {STEPS.map((s, i) => (
            <li key={s.key} className="shrink-0">
              <button
                type="button"
                onClick={() => goTo(i)}
                aria-current={i === step ? "step" : undefined}
                className={`flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition-colors ${
                  i === step ? "bg-rose-btn text-white shadow-md shadow-rose-btn/25" : stepHasError(s.key) ? "bg-red-50 text-red-700" : "text-navy/70 hover:bg-blush hover:text-rose"
                }`}
              >
                <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[0.7rem] ${i === step ? "bg-white/25" : "bg-blush"}`}>{i + 1}</span>
                {t.steps[s.key]}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {/* Содержимое шага */}
      <section className="rounded-3xl border border-line bg-white p-5 sm:p-7" aria-labelledby="step-title">
        <h2 id="step-title" className="font-display text-xl font-bold text-navy">{t.steps[current]}</h2>
        <div className="mt-5 space-y-6">
          {current === "basic" ? <BasicStep data={data} set={set} err={err} t={t} regions={props.regions} nationalities={props.nationalities} /> : null}
          {current === "family" ? <FamilyStep data={data} set={set} err={err} t={t} /> : null}
          {current === "religion" ? <ReligionStep data={data} set={set} err={err} t={t} genderId={genderId} /> : null}
          {current === "work" ? <WorkStep data={data} set={set} err={err} t={t} /> : null}
          {current === "about" ? <AboutStep data={data} set={set} err={err} t={t} regions={props.regions} nationalities={props.nationalities} /> : null}
          {current === "photos" ? <PhotosStep photos={photos} setPhotos={setPhotos} t={t} female={genderId === 2} /> : null}
        </div>
      </section>

      {submitError ? <FormAlert id="profile-submit-error">{submitError}</FormAlert> : null}

      {/* Навигация */}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={() => goTo(step - 1)}
          disabled={step === 0}
          className="rounded-full px-5 py-3 text-sm font-semibold text-muted transition-colors hover:text-navy disabled:invisible"
        >
          ← {t.back}
        </button>
        {last ? (
          <button type="button" onClick={submit} disabled={submitting || props.pending} className={`${authButtonClass} sm:w-auto sm:px-8`}>
            {submitting ? <Spinner /> : null}
            {props.approved ? t.resubmit : t.submit}
          </button>
        ) : (
          <button type="button" onClick={() => goTo(step + 1)} className={`${authButtonClass} sm:w-auto sm:px-8`}>
            {t.next}
            <ArrowRightIcon className="h-5 w-5 transition-transform duration-300 group-hover:translate-x-1" strokeWidth={2.2} />
          </button>
        )}
      </div>
    </div>
  );
}

function SaveState({ state, t }: { state: "idle" | "saving" | "saved" | "error"; t: Texts }) {
  if (state === "idle") return null;
  const text = state === "saving" ? t.saving : state === "saved" ? t.saved : t.saveError;
  return (
    <p role="status" className={`flex items-center gap-1.5 text-xs font-semibold ${state === "error" ? "text-rose-dark" : "text-muted"}`}>
      {state === "saved" ? <CheckIcon className="h-3.5 w-3.5 text-emerald-600" strokeWidth={3} /> : null}
      {text}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Шаги анкеты
// ---------------------------------------------------------------------------

type StepProps = {
  data: ProfileData;
  set: <K extends keyof ProfileData>(key: K, value: ProfileData[K]) => void;
  err: (field: keyof ProfileData) => string | undefined;
  t: Texts;
};

function BasicStep({ data, set, err, t, regions, nationalities }: StepProps & { regions: Option[]; nationalities: Option[] }) {
  const L = t.labels;
  const home = !data.countryCode || data.countryCode === HOME_COUNTRY;
  const [notice, setNotice] = useState<string | null>(null);
  // Вписали национальность, которая есть в списке, — выбираем её
  const checkNationality = () => {
    const typed = nameVariants(data.nationalityOther ?? "")[0];
    const match = typed ? nationalities.find((n) => n.code !== "other" && nameVariants(n.name).includes(typed)) : undefined;
    if (!match) return;
    setNotice(fillText(t.hints.knownOption, { name: match.name }));
    set("nationalityOther", null);
    set("nationalityId", match.id);
  };
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={L.firstName} required htmlFor="pf-name" hint={t.hints.firstName} error={err("firstName")} t={t}>
          <input id="pf-name" value={data.firstName ?? ""} onChange={(e) => set("firstName", e.target.value)} maxLength={50} autoComplete="given-name" aria-invalid={Boolean(err("firstName")) || undefined} className={authInputClass} />
        </Field>
        <Field label={L.nationalityId} htmlFor="pf-nat" t={t}>
          <Select key={data.nationalityId ?? ""} id="pf-nat" placeholder={t.choose} defaultValue={data.nationalityId ?? ""} onChange={(v) => set("nationalityId", v || null)} className={`${authInputClass} py-3`} options={nationalities.map((n) => ({ value: n.id, label: n.name }))} />
          {nationalities.find((n) => n.id === data.nationalityId)?.code === "other" ? (
            <OtherInput id="pf-nat-other" value={data.nationalityOther} onChange={(v) => set("nationalityOther", v)} onBlur={checkNationality} label={L.nationalityOther} placeholder={t.hints.otherPlaceholder} error={err("nationalityOther")} />
          ) : notice ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-emerald-700" role="status">
              <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} />
              {notice}
            </p>
          ) : null}
        </Field>
      </div>
      {/* Страна: в Кыргызстане — область, город и район; за границей — только город */}
      <Field label={L.countryCode} required htmlFor="pf-country" error={err("countryCode")} t={t}>
        <SearchableSelect
          id="pf-country"
          value={home ? HOME_COUNTRY : data.countryCode || HOME_COUNTRY}
          onChange={(v) => {
            set("countryCode", v || HOME_COUNTRY);
            if (v !== HOME_COUNTRY) {
              set("regionId", null);
              set("district", null);
            }
          }}
          placeholder={t.choose || "Выберите или найдите..."}
          options={COUNTRIES.map((c) => ({ value: c, label: t.options.countryCode[c] }))}
        />
      </Field>
      <div className={`grid gap-5 ${home ? "sm:grid-cols-2" : ""}`}>
        {home ? (
          <Field label={L.regionId} required htmlFor="pf-region" error={err("regionId")} t={t}>
            <Select id="pf-region" placeholder={t.choose} defaultValue={data.regionId ?? ""} onChange={(v) => set("regionId", v || null)} className={`${authInputClass} py-3`} options={regions.map((r) => ({ value: r.id, label: r.name }))} />
          </Field>
        ) : null}
        <Field label={L.city} required htmlFor="pf-city" hint={home ? t.hints.city : data.countryCode === OTHER_COUNTRY ? t.hints.cityOtherCountry : t.hints.cityAbroad} error={err("city")} t={t}>
          <input id="pf-city" value={data.city ?? ""} onChange={(e) => set("city", e.target.value)} maxLength={LIMITS.city} aria-invalid={Boolean(err("city")) || undefined} className={authInputClass} />
        </Field>
      </div>
      {home ? (
        <Field label={L.district} htmlFor="pf-district" hint={t.hints.district} error={err("district")} t={t}>
          <input id="pf-district" value={data.district ?? ""} onChange={(e) => set("district", e.target.value)} maxLength={LIMITS.other} className={authInputClass} />
        </Field>
      ) : null}
      <div className="grid grid-cols-2 gap-5">
        <Field label={L.heightCm} htmlFor="pf-height" error={err("heightCm")} t={t}>
          <input id="pf-height" type="number" inputMode="numeric" min={LIMITS.heightCm[0]} max={LIMITS.heightCm[1]} value={data.heightCm ?? ""} onChange={(e) => set("heightCm", toInt(e.target.value))} className={authInputClass} />
        </Field>
        <Field label={L.weightKg} htmlFor="pf-weight" error={err("weightKg")} t={t}>
          <input id="pf-weight" type="number" inputMode="numeric" min={LIMITS.weightKg[0]} max={LIMITS.weightKg[1]} value={data.weightKg ?? ""} onChange={(e) => set("weightKg", toInt(e.target.value))} className={authInputClass} />
        </Field>
      </div>
      <Field label={L.readyToRelocate} t={t}>
        <Chips name="relocate" options={["yes", "no"] as const} value={data.readyToRelocate === undefined ? null : data.readyToRelocate ? "yes" : "no"} onChange={(v) => set("readyToRelocate", v === "yes")} labels={t.options.yesNo} />
      </Field>
    </>
  );
}

function FamilyStep({ data, set, err, t }: StepProps) {
  const L = t.labels;
  const hasChildren = data.childrenCount === undefined ? null : data.childrenCount > 0 ? "yes" : "no";
  return (
    <>
      <Field label={L.maritalStatus} required error={err("maritalStatus")} t={t}>
        <Chips name="marital" options={OPTIONS.maritalStatus} value={data.maritalStatus as never} onChange={(v) => set("maritalStatus", v)} labels={t.options.maritalStatus} />
      </Field>
      <Field label={t.hints.hasChildren} required error={err("childrenCount")} t={t}>
        <Chips name="children" options={["no", "yes"] as const} value={hasChildren} onChange={(v) => set("childrenCount", v === "yes" ? Math.max(data.childrenCount ?? 0, 1) : 0)} labels={t.options.yesNo} />
      </Field>
      {hasChildren === "yes" ? (
        <div className="grid gap-5 rounded-2xl bg-blush/50 p-4 sm:grid-cols-2">
          <Field label={t.hints.childrenCount} htmlFor="pf-kids" t={t}>
            <NumberStepper
              id="pf-kids"
              value={data.childrenCount ?? 1}
              onChange={(v) => set("childrenCount", v)}
              min={1}
              max={LIMITS.childrenCount[1]}
              label={t.hints.childrenCount}
            />
          </Field>
          <Field label={L.childrenLiveTogether} t={t}>
            <Chips name="kids-live" options={["yes", "no"] as const} value={data.childrenLiveTogether === undefined || data.childrenLiveTogether === null ? null : data.childrenLiveTogether ? "yes" : "no"} onChange={(v) => set("childrenLiveTogether", v === "yes")} labels={t.options.yesNo} />
          </Field>
        </div>
      ) : null}
      <Field label={L.desiredChildren} t={t}>
        <Chips name="desired" options={OPTIONS.desiredChildren} value={data.desiredChildren as never} onChange={(v) => set("desiredChildren", v)} labels={t.options.desiredChildren} />
      </Field>
    </>
  );
}

function ReligionStep({ data, set, err, t, genderId }: StepProps & { genderId: number }) {
  const L = t.labels;
  const [notice, setNotice] = useState<string | null>(null);
  const checkMadhab = () => {
    const { codes, rest } = splitKnownOptions("madhab", data.madhabOther ?? "");
    if (codes.length !== 1 || rest) return;
    setNotice(fillText(t.hints.knownOption, { name: t.options.madhab[codes[0] as keyof Texts["options"]["madhab"]] }));
    set("madhabOther", null);
    set("madhab", codes[0]);
  };
  return (
    <>
      <Field label={L.religiousPractice} required error={err("religiousPractice")} t={t}>
        <Chips name="prayer" options={OPTIONS.religiousPractice} value={data.religiousPractice as never} onChange={(v) => set("religiousPractice", v)} labels={t.options.religiousPractice} />
      </Field>
      <Field label={L.madhab} t={t}>
        <Chips name="madhab" options={OPTIONS.madhab} value={data.madhab as never} onChange={(v) => set("madhab", v)} labels={t.options.madhab} />
        {data.madhab === "other" ? <OtherInput id="pf-madhab-other" value={data.madhabOther} onChange={(v) => set("madhabOther", v)} onBlur={checkMadhab} label={L.madhabOther} placeholder={t.hints.otherPlaceholder} error={err("madhabOther")} /> : null}
        {notice && data.madhab !== "other" ? (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700" role="status">
            <CheckIcon className="h-3.5 w-3.5" strokeWidth={3} />
            {notice}
          </p>
        ) : null}
      </Field>
      <Field label={L.quranReading} t={t}>
        <Chips name="quran" options={OPTIONS.quranReading} value={data.quranReading as never} onChange={(v) => set("quranReading", v)} labels={t.options.quranReading} />
      </Field>
      {genderId === 2 ? (
        <Field label={L.hijab} t={t}>
          <Chips name="hijab" options={OPTIONS.hijab} value={data.hijab as never} onChange={(v) => set("hijab", v)} labels={t.options.hijab} />
        </Field>
      ) : (
        <Field label={L.beard} t={t}>
          <Chips name="beard" options={OPTIONS.beard} value={data.beard as never} onChange={(v) => set("beard", v)} labels={t.options.beard} />
        </Field>
      )}
      <Field label={genderId === 2 ? t.hints.wifeWorkFemale : t.hints.wifeWorkMale} t={t}>
        <Chips name="wife-work" options={OPTIONS.wifeWork} value={data.wifeWork as never} onChange={(v) => set("wifeWork", v)} labels={t.options.wifeWork} />
      </Field>
    </>
  );
}

function WorkStep({ data, set, err, t }: StepProps) {
  const L = t.labels;
  const [notice, setNotice] = useState<string | null>(null);
  // «Турецкий» в поле «Другой» — отмечаем «Турецкий» в списке, а из поля убираем
  const checkLanguages = () => {
    const { codes, rest } = splitKnownOptions("languages", data.languagesOther ?? "");
    if (!codes.length) return setNotice(null);
    const names = codes.map((c) => t.options.languages[c as keyof Texts["options"]["languages"]]).join(", ");
    setNotice(fillText(t.hints.knownOption, { name: names }));
    const merged = [...new Set([...(data.languages ?? []), ...codes])];
    set("languages", rest ? merged : merged.filter((l) => l !== "other"));
    set("languagesOther", rest || null);
  };
  return (
    <>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={L.education} required htmlFor="pf-edu" error={err("education")} t={t}>
          <Select id="pf-edu" placeholder={t.choose} defaultValue={data.education ?? ""} onChange={(v) => set("education", v || null)} className={`${authInputClass} py-3`} options={optionList("education", t.options.education).map((o) => ({ value: o.id, label: o.name }))} />
        </Field>
        <Field label={L.occupation} htmlFor="pf-job" t={t}>
          <input id="pf-job" value={data.occupation ?? ""} onChange={(e) => set("occupation", e.target.value)} maxLength={LIMITS.occupation} className={authInputClass} />
        </Field>
      </div>
      <Field label={L.employment} t={t}>
        <Chips name="employment" options={OPTIONS.employment} value={data.employment as never} onChange={(v) => set("employment", v)} labels={t.options.employment} />
      </Field>
      <Field label={L.languages} t={t}>
        <TagInput
          options={optionList("languages", t.options.languages)}
          value={data.languages ?? []}
          onChange={(v) => set("languages", v)}
          placeholder="Найдите язык или добавьте свой..."
          allowCustom={false}
          otherId="other"
          otherValue={data.languagesOther}
          onOtherChange={(v) => {
            set("languagesOther", v);
            // Автопроверка при изменении
            setTimeout(() => checkLanguages(), 500);
          }}
          addButtonText="Добавить другой язык"
        />
      </Field>
      <Field label={L.housing} t={t}>
        <Chips name="housing" options={OPTIONS.housing} value={data.housing as never} onChange={(v) => set("housing", v)} labels={t.options.housing} />
      </Field>
    </>
  );
}

function AboutStep({ data, set, err, t, regions, nationalities }: StepProps & { regions: Option[]; nationalities: Option[] }) {
  const L = t.labels;
  const about = data.aboutMe ?? "";
  const [min, max] = LIMITS.aboutMe;
  const left = Math.max(min - about.trim().length, 0);
  const contacts = hasContacts(about) || hasContacts(data.interests ?? "");
  const accepts = data.prefAcceptsChildren === undefined || data.prefAcceptsChildren === null ? "any" : data.prefAcceptsChildren ? "yes" : "no";

  return (
    <>
      <Field
        label={L.aboutMe}
        required
        htmlFor="pf-about"
        hint={t.hints.aboutMe}
        error={err("aboutMe")}
        t={t}
        extra={<span className={`text-xs font-semibold tabular-nums ${left > 0 ? "text-muted" : "text-emerald-600"}`}>{left > 0 ? fillText(t.aboutLeft, { n: left }) : fillText(t.aboutCounter, { n: about.length, max })}</span>}
      >
        <textarea id="pf-about" rows={6} maxLength={max} value={about} onChange={(e) => set("aboutMe", e.target.value)} aria-invalid={Boolean(err("aboutMe")) || undefined} className={`${authInputClass} resize-y leading-relaxed`} />
      </Field>
      <Field label={L.interests} htmlFor="pf-interests" hint={t.hints.interests} error={err("interests")} t={t}>
        <input id="pf-interests" value={data.interests ?? ""} onChange={(e) => set("interests", e.target.value)} maxLength={LIMITS.interests} className={authInputClass} />
      </Field>
      {contacts ? <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{t.contactsWarning}</p> : null}

      <div className="space-y-6 border-t border-line pt-6">
        <p className="text-sm text-muted">{t.hints.partner}</p>
        <Field label={t.hints.ageRange} required error={err("prefMinAge")} t={t}>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted">{t.hints.from}</span>
            <input type="number" inputMode="numeric" aria-label={L.prefMinAge} min={18} max={99} value={data.prefMinAge ?? ""} onChange={(e) => set("prefMinAge", toInt(e.target.value) ?? undefined)} className={`${authInputClass} w-24`} />
            <span className="text-sm text-muted">{t.hints.to}</span>
            <input type="number" inputMode="numeric" aria-label={L.prefMaxAge} min={18} max={99} value={data.prefMaxAge ?? ""} onChange={(e) => set("prefMaxAge", toInt(e.target.value) ?? undefined)} className={`${authInputClass} w-24`} />
          </div>
        </Field>
        <Field label={L.prefRegionIds} t={t}>
          <MultiChips options={regions} value={data.prefRegionIds ?? []} onChange={(v) => set("prefRegionIds", v)} />
        </Field>
        <Field label={L.prefNationalityIds} t={t}>
          <MultiChips options={nationalities} value={data.prefNationalityIds ?? []} onChange={(v) => set("prefNationalityIds", v)} />
        </Field>
        <Field label={L.prefMaritalStatuses} t={t}>
          <MultiChips options={optionList("maritalStatus", t.options.maritalStatus)} value={data.prefMaritalStatuses ?? []} onChange={(v) => set("prefMaritalStatuses", v)} />
        </Field>
        <Field label={L.prefAcceptsChildren} t={t}>
          <Chips name="pref-children" options={["any", "yes", "no"] as const} value={accepts} onChange={(v) => set("prefAcceptsChildren", v === "any" ? null : v === "yes")} labels={t.options.prefAcceptsChildren} />
        </Field>
        <Field label={L.prefReligiosity} t={t}>
          <Chips name="pref-religion" options={OPTIONS.prefReligiosity} value={(data.prefReligiosity ?? "any") as never} onChange={(v) => set("prefReligiosity", v)} labels={t.options.prefReligiosity} />
        </Field>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Фото
// ---------------------------------------------------------------------------

function CameraIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

const PHOTO_STATUS = {
  pending: "bg-amber-50/95 text-amber-800",
  approved: "bg-emerald-50/95 text-emerald-700",
  rejected: "bg-red-50/95 text-red-700",
} as const;

function PhotosStep({ photos, setPhotos, t, female }: { photos: Photo[]; setPhotos: (p: Photo[]) => void; t: Texts; female: boolean }) {
  const tp = t.photos;
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  /** Фото, удаление которого нужно подтвердить */
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, startBusy] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  // Фото не загрузилось (например, истёк вход) — продлеваем вход и перезагружаем картинки один раз
  const [imageVersion, setImageVersion] = useState(0);
  const retried = useRef(false);
  const onImageError = () => {
    if (retried.current) return;
    retried.current = true;
    void fetch("/api/auth/refresh", { method: "POST" }).then((r) => r.ok && setImageVersion((v) => v + 1));
  };

  const upload = async (original: File) => {
    setError(null);
    if (original.size > MAX_BYTES * 3) return setError(tp.errors.size);
    setUploading(true);
    try {
      // Большое фото с телефона — уменьшаем в браузере (хостинг не принимает запросы больше 4,5 МБ)
      const file = await shrinkImage(original);
      if (file.size > MAX_BYTES) return setError(tp.errors.size);
      const body = new FormData();
      body.append("file", file);
      const response = await fetchWithRefresh("/api/cabinet/photos", { method: "POST", body });
      const result = (await response.json()) as { ok: true; photos: Photo[] } | { ok: false; error: keyof typeof tp.errors };
      if (result.ok) setPhotos(result.photos);
      else setError(tp.errors[result.error] ?? tp.errors.failed);
    } catch {
      setError(tp.errors.failed);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const act = (fn: () => Promise<{ ok: true; photos: Photo[] } | { ok: false; error: string }>) =>
    startBusy(async () => {
      const result = await fn();
      if (result.ok) setPhotos(result.photos);
      else setError(tp.errors.failed);
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-navy/80">{tp.intro}</p>
        <p className="text-sm font-semibold text-muted tabular-nums">{fillText(tp.count, { n: photos.length, max: MAX_PHOTOS })}</p>
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {photos.map((p) => (
          <li key={p.id} className={`group relative overflow-hidden rounded-2xl bg-blush ${p.isPrimary ? "ring-2 ring-rose" : "ring-1 ring-line"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- приватный файл через route handler с проверкой владельца */}
            <img src={`/api/cabinet/photos/${p.id}${imageVersion ? `?v=${imageVersion}` : ""}`} onError={onImageError} alt="" className={`aspect-[4/5] w-full object-cover ${p.status === "rejected" ? "opacity-50 grayscale" : ""}`} draggable={false} onContextMenu={(e) => e.preventDefault()} />
            <div className="absolute inset-x-2 top-2 flex flex-wrap gap-1.5">
              {p.isPrimary ? <span className="rounded-full bg-rose-btn px-2.5 py-1 text-[0.7rem] font-bold text-white shadow">{tp.primary}</span> : null}
              <span className={`rounded-full px-2.5 py-1 text-[0.7rem] font-bold shadow-sm ${PHOTO_STATUS[p.status]}`}>{tp.status[p.status]}</span>
            </div>
            <div className="absolute inset-x-2 bottom-2 flex gap-1.5">
              {!p.isPrimary && p.status !== "rejected" ? (
                <button type="button" disabled={busy} onClick={() => act(() => makePrimaryAction(p.id))} className="flex-1 rounded-full bg-white/95 px-2 py-1.5 text-xs font-semibold text-navy shadow transition-colors hover:text-rose disabled:opacity-60">
                  {tp.makePrimary}
                </button>
              ) : null}
              <button
                type="button"
                disabled={busy}
                onClick={() => setRemoving(p.id)}
                className="rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-rose-dark shadow transition-colors hover:bg-rose-soft disabled:opacity-60"
              >
                {tp.remove}
              </button>
            </div>
          </li>
        ))}

        {photos.length < MAX_PHOTOS ? (
          <li className="flex aspect-[4/5] flex-col gap-2">
            {/* Камера — снимок прямо сейчас */}
            <button
              type="button"
              onClick={() => {
                setError(null);
                setCameraOpen(true);
              }}
              disabled={uploading}
              className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-2xl bg-rose-btn p-3 text-center text-white shadow-md shadow-rose-btn/25 transition-colors hover:bg-rose-btn-hover disabled:opacity-70"
            >
              {uploading ? <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <CameraIcon />}
              <span className="text-sm font-semibold">{uploading ? tp.uploading : tp.camera}</span>
            </button>
            {/* Галерея / файл */}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="flex flex-1 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-rose/30 bg-blush/40 p-3 text-center text-rose transition-colors hover:border-rose hover:bg-rose-soft/60 disabled:opacity-70"
            >
              <PlusIcon className="h-6 w-6" strokeWidth={2} />
              <span className="text-sm font-semibold">{tp.add}</span>
              <span className="text-[0.7rem] text-muted">{tp.formats}</span>
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void upload(file);
              }}
            />
          </li>
        ) : null}
      </ul>

      {error ? <FormAlert id="photo-error">{error}</FormAlert> : null}
      {removing ? (
        <ConfirmDialog
          title={tp.confirmRemove}
          text={tp.confirmRemoveText}
          confirmLabel={tp.remove}
          cancelLabel={tp.cancel}
          danger
          preview={`/api/cabinet/photos/${removing}`}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const id = removing;
            setRemoving(null);
            act(() => removePhotoAction(id));
          }}
        />
      ) : null}
      {cameraOpen ? (
        <CameraCapture
          t={tp}
          onClose={() => setCameraOpen(false)}
          onCapture={(file) => {
            setCameraOpen(false);
            void upload(file);
          }}
        />
      ) : null}

      <div className="rounded-2xl bg-blush/60 p-4 text-sm">
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {tp.rules.map((rule) => (
            <li key={rule} className="flex items-center gap-2 text-navy/80">
              <CheckIcon className="h-4 w-4 shrink-0 text-emerald-600" strokeWidth={2.6} />
              {rule}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-muted">{female ? tp.privacy : tp.privacyMale}</p>
      </div>
    </div>
  );
}
