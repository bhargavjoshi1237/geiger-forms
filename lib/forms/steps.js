import { isLayoutField } from "./field-types";

// Pages that show something; a form with nothing to show keeps its first page.
export function askedPages(pages) {
  const shown = pages.filter((page) => page.fields.some((field) => field.type !== "hidden"));
  return shown.length ? shown : [pages[0]];
}

// One-question-at-a-time screens. A statement is its own screen; other content blocks lead into the next question.
export function conversationalSteps(pages, hasExtras = false) {
  const out = [];
  let preface = [];
  for (const page of pages) {
    for (const field of page.fields) {
      if (field.type === "hidden") continue;
      if (field.type === "statement") {
        out.push({ id: field.id, field: null, statement: field, preface, pageTitle: page.title });
        preface = [];
        continue;
      }
      if (isLayoutField(field.type)) {
        preface.push(field);
        continue;
      }
      out.push({ id: field.id, field, preface, pageTitle: page.title });
      preface = [];
    }
  }
  if (preface.length) out.push({ id: "__outro", field: null, preface });
  if (hasExtras || out.length === 0) out.push({ id: "__submit", field: null, preface: [], submit: true });
  return out;
}
