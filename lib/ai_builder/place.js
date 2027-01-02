import { splitPages, visibleFieldIds } from "@/lib/forms/logic";
import { askedPages, conversationalSteps } from "@/lib/forms/steps";
import { pageNumber } from "./sections";

// Where a part of the form is: which screen, page and question the preview has to turn to before the part can be seen.

// Every page with the number the assistant knows it by. `reveal` shows questions and pages their rules would hide.
export function previewPages(fields, answers, reveal = []) {
  const seen = visibleFieldIds(fields, answers);
  for (const id of reveal) seen.add(id);
  const pages = splitPages(fields, "").map((page, i) => ({ ...page, number: i + 1 }))
    .filter((page) => !page.break || seen.has(page.break.id))
    .map((page) => ({ ...page, fields: page.fields.filter((field) => seen.has(field.id)) }));
  return askedPages(pages);
}

export const stepWith = (steps, id) => steps.find((step) => step.id === id || step.preface.some((field) => field.id === id)) ?? null;

const WITH_PANEL = new Set(["split", "side-image"]);
const isShown = (field) => field.type !== "hidden";

// Null when the form has no such part.
export function placeOf(part, { fields, settings }, answers = {}) {
  const name = String(part ?? "").trim();
  if (name === "welcome") return settings.welcome?.enabled ? { stage: "welcome" } : null;
  if (name === "ending") return { stage: "ending" };
  if (name === "panel" && !WITH_PANEL.has(settings.pageLayout)) return null;
  const pages = splitPages(fields, "");
  const number = name === "top" || name === "panel" ? 1 : pageNumber(name);
  const page = number ? pages[number - 1] : pages.find((item) => item.fields.some((field) => field.id === name));
  const field = number ? page?.fields.find(isShown) : page?.fields.find((item) => item.id === name);
  if (!page || (!number && !isShown(field))) return null;
  // The first page can stay empty, but any other page without questions isn't shown.
  if (number > 1 && !field) return null;
  const reveal = [page.break?.id, number ? null : name].filter(Boolean);
  const steps = settings.layout === "conversational" ? conversationalSteps(previewPages(fields, answers, reveal)) : [];
  const first = number ? previewPages(fields, answers, reveal).find((item) => item.id === page.id)?.fields.find(isShown) : field;
  return { stage: "form", page: page.id, step: first ? stepWith(steps, first.id)?.id ?? null : null, reveal };
}
