"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { FormFieldRenderer } from "@/components/forms/form-field-renderer";
import { ClassicView } from "@/components/forms/filler/classic-view";
import { ConversationalView } from "@/components/forms/filler/conversational-view";
import { FillerFooter, FillerShell } from "@/components/forms/filler/filler-shell";
import { buildInitialAnswers } from "@/components/forms/filler/session";
import { AttestationBlock, PolicyBlock } from "@/components/forms/filler/submit-extras";
import { ThankYou } from "@/components/forms/filler/thank-you";
import { WelcomeScreen } from "@/components/forms/filler/welcome-screen";
import { placeOf, previewPages, stepWith } from "@/lib/ai_builder/place";
import { isInputField } from "@/lib/forms/field-types";
import { isRtl, resolveLocale, translator } from "@/lib/forms/i18n";
import { computeOrder, formatMoney, interpolate, resolveEnding, scoreResponse, stripHiddenAnswers, validateAnswers } from "@/lib/forms/logic";
import { normalizeSettings, toCanonicalField } from "@/lib/forms/schema";
import { conversationalSteps } from "@/lib/forms/steps";
import { buildTheme } from "@/lib/forms/theme";

const IDLE = { status: "idle", message: "" };
const START = { stage: "form", page: null, step: null, reveal: [] };
const AUTO_ADVANCE = new Set(["select", "picture"]);
const nothing = () => {};

const prepare = (form) => ({
  ...form,
  title: form.title?.trim() || "Untitled form",
  description: form.description || "",
  fieldDefs: (form.fields || []).map(toCanonicalField),
  // Poll results come from real responses, which the preview never asks for.
  settings: { ...normalizeSettings(form.settings), showPollResults: false },
});

// What a submit with these answers would show, worked out here instead of on the server.
function resultOf(form, answers) {
  const kept = stripHiddenAnswers(form.fieldDefs, answers);
  const scored = scoreResponse(form, kept);
  const order = computeOrder(form, kept);
  const extras = { score: scored.score ?? "", outcome: scored.outcome?.outcome ?? "", total: order.total ? formatMoney(order.total, order.currency) : "" };
  return { score: scored.score, quiz: scored.quiz, outcome: scored.outcome?.outcome ?? "", thankYou: resolveEnding(form, kept, extras, scored.outcome) };
}

// The form as people fill it in, drawn with the real screens and saving nothing. `ref.goTo(part)` turns to the screen a part is on, `ref.place()` and `ref.back(place)` remember and restore it. `data-ai-part` marks each part for the assistant.
export function FormPreview({ ref, form: source }) {
  const form = useMemo(() => prepare(source), [source]);
  const { settings, fieldDefs: fields } = form;
  const welcome = settings.welcome || {};
  const conversational = settings.layout === "conversational";
  const locale = resolveLocale(settings.locale);
  const tr = useMemo(() => translator(locale), [locale]);
  const theme = useMemo(() => buildTheme(settings), [settings]);

  const [answers, setAnswers] = useState(() => buildInitialAnswers(fields, settings, null, null));
  const [errors, setErrors] = useState({});
  const [place, setPlace] = useState(() => (welcome.enabled ? { stage: "welcome" } : START));
  const [direction, setDirection] = useState(1);
  const [attested, setAttested] = useState(false);
  const [policy, setPolicy] = useState({ scrolled: false, agreed: false, typedName: "" });

  const showPolicy = Boolean(settings.policy?.enabled);
  const showAttestation = Boolean(settings.attestation?.enabled);
  const hasExtras = showPolicy || showAttestation;
  const stage = place.stage === "welcome" && !welcome.enabled ? "form" : place.stage;
  const pages = useMemo(() => previewPages(fields, answers, place.reveal), [fields, answers, place.reveal]);
  const steps = useMemo(() => (conversational ? conversationalSteps(pages, hasExtras) : []), [conversational, pages, hasExtras]);
  const step = steps.find((item) => item.id === place.step) ?? (place.step && stepWith(steps, place.step)) ?? steps[0];
  const stepIndex = Math.max(0, steps.indexOf(step));
  const holds = (page, item) => page.fields.some((field) => field.id === (item?.field ?? item?.statement ?? item?.preface[0])?.id);
  const page = (conversational ? pages.find((item) => holds(item, step)) ?? pages.at(-1) : pages.find((item) => item.id === place.page)) ?? pages[0];
  const pageIndex = pages.indexOf(page);
  const result = useMemo(() => (stage === "ending" ? resultOf(form, answers) : null), [stage, form, answers]);

  const latest = useRef({});
  useEffect(() => {
    latest.current = { place, view: { fields, settings }, answers };
  });
  useImperativeHandle(ref, () => ({
    goTo: (part) => {
      const { view, answers: given } = latest.current;
      const next = placeOf(part, view, given);
      if (next) flushSync(() => setPlace(next));
      return Boolean(next);
    },
    place: () => latest.current.place,
    back: (last) => flushSync(() => setPlace(last)),
    restart: () => {
      const { view } = latest.current;
      setAnswers(buildInitialAnswers(view.fields, view.settings, null, null));
      setErrors({});
      setPlace(view.settings.welcome?.enabled ? { stage: "welcome" } : START);
      window.scrollTo({ top: 0 });
    },
  }), []);

  const setAnswer = useCallback((id, value) => {
    setAnswers((cur) => ({ ...cur, [id]: value }));
    setErrors((cur) => (cur[id] ? { ...cur, [id]: undefined } : cur));
  }, []);

  const turn = (next, by = 1) => {
    setErrors({});
    setDirection(by);
    setPlace(next);
    window.scrollTo({ top: 0 });
  };
  const passes = (ids) => {
    const found = validateAnswers(fields, answers, ids);
    setErrors(found);
    return Object.keys(found).length === 0;
  };
  const submit = () => passes() && turn({ stage: "ending" });
  const toPage = (by) => turn({ ...START, page: pages[pageIndex + by].id }, by);
  const toStep = (by) => turn({ ...START, step: steps[stepIndex + by].id }, by);
  const nextPage = () => passes(new Set(page.fields.map((field) => field.id))) && toPage(1);
  const nextStep = () => {
    if (step.field && !passes(new Set([step.field.id]))) return;
    if (stepIndex >= steps.length - 1) submit();
    else toStep(1);
  };

  const advance = useRef({ timer: null, next: nothing });
  useEffect(() => {
    advance.current.next = nextStep;
  });
  useEffect(() => {
    const held = advance.current;
    return () => clearTimeout(held.timer);
  }, []);
  const scheduleAdvance = useCallback(() => {
    clearTimeout(advance.current.timer);
    advance.current.timer = setTimeout(() => advance.current.next(), 320);
  }, []);

  const recall = (text) => interpolate(text, form, answers);
  const renderField = (field, { large = false, autoFocus = false } = {}) => (
    <div key={field.id} data-ai-part={field.id} className="min-w-0">
      <FormFieldRenderer field={field} value={answers[field.id]} onChange={(value) => setAnswer(field.id, value)} onSetAnswer={setAnswer} error={errors[field.id]} allFields={fields} answers={answers} form={form}
        locale={locale} large={large} autoFocus={autoFocus} onAdvance={large && AUTO_ADVANCE.has(field.type) ? scheduleAdvance : undefined} onEnter={large ? nextStep : undefined} />
    </div>
  );
  const extras = hasExtras ? (
    <div className="grid gap-3">
      {showPolicy ? <PolicyBlock policy={settings.policy} value={policy} onChange={setPolicy} tr={tr} /> : null}
      {showAttestation ? <AttestationBlock statement={settings.attestation.statement || tr("attestationTitle")} checked={attested} onChange={setAttested} tr={tr} /> : null}
    </div>
  ) : null;
  const shared = {
    form, title: form.title, description: recall(form.description), tr, banners: null, extras, submitState: IDLE, reviewLeft: 0, saveResume: Boolean(settings.saveResume), onSaveLater: nothing, renderField, direction, editing: false, embed: false,
  };
  const questionCount = pages.flatMap((item) => item.fields).filter((field) => isInputField(field.type) && field.type !== "hidden").length;

  return (
    <FillerShell theme={theme} dir={isRtl(locale) ? "rtl" : "ltr"} lang={locale} footer={<FillerFooter tr={tr} branding={theme.branding} />}>
      <div data-ai-stage="" data-ai-part={stage === "form" ? `page ${page.number}` : stage}>
        {stage === "welcome" ? (
          <WelcomeScreen form={form} title={recall(welcome.title || form.title)} body={recall(welcome.body || form.description)} buttonLabel={welcome.buttonLabel || tr("start")} questionCount={questionCount} banners={null} tr={tr} onStart={() => turn(START)} />
        ) : stage === "ending" ? (
          <ThankYou result={result} form={form} answers={answers} tr={tr} redirecting={Boolean(result.thankYou.redirectUrl)} onSubmitAnother={() => turn(START)} />
        ) : conversational ? (
          <ConversationalView {...shared} step={step} steps={steps} stepIndex={stepIndex} isLastStep={stepIndex >= steps.length - 1} answers={answers} setAnswer={setAnswer} scheduleAdvance={scheduleAdvance} onNext={nextStep} onBack={() => stepIndex && toStep(-1)} />
        ) : (
          <ClassicView {...shared} pages={pages} page={page} pageIndex={pageIndex} onNext={nextPage} onBack={() => pageIndex && toPage(-1)} onSubmit={submit} />
        )}
      </div>
    </FillerShell>
  );
}
