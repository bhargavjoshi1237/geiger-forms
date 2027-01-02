import { changeFieldType, createField, opinionPreset } from "@/components/forms/builder/field-defaults";
import { collectWarnings } from "@/components/forms/builder/doc-checks";
import { FIELD_TYPES, REPEATER_SUBTYPES, hasOptions, isInputField, isLayoutField, isMultiChoice, opinionSteps } from "@/lib/forms/field-types";
import { JUMP_TO_END, coerceDefaultAnswer, normalizeOperator, operatorNeedsValue } from "@/lib/forms/logic";
import { makeFieldId, normalizeSettings, toCanonicalField } from "@/lib/forms/schema";
import { jsonSize } from "@/lib/server/http";
import { detailsOf, detailsText, typeName } from "./details";
import { diffList, same } from "./edits";
import { refuse } from "./refuse";
import { buildRules, nameOf, rulesSchema, rulesText } from "./rules";
import { cleanFields, cleanValue, clip, told } from "./values";

// The form's questions and everything between them: headings, texts, pictures and page breaks. Edits are merged onto the stored ones, so settings only the builder shows survive.

const PATH = ["columns", "schema", "fields"];
const MOST = 500;
const MOST_BYTES = 200_000;
const MOST_OPTIONS = 200;
const START = "start";
const PLACEHOLDERS = new Set(["text", "textarea", "email", "phone", "url", "number", "currency", "dropdown"]);
const GRADED = new Set(["text", "number", "email", "url", "dropdown", "select", "multiselect", "picture", "multipicture"]);
// Their own name is for the team; the words people read are somewhere else.
const QUIET = new Set(["content", "image", "video", "hidden", "calculated", "total"]);

export const fieldsOf = (row) => (Array.isArray(row.schema?.fields) ? row.schema.fields.filter((field) => field?.id) : []);

const text = (description, more) => ({ type: "string", description, ...more });
const texts = (description, maxItems) => ({ type: "array", items: { type: "string" }, maxItems, description });

const QUESTION = {
  label: text("The question, in the words people read. For heading and statement the headline, for page the page's title, for checkbox and consent the sentence they agree to.", { maxLength: 1000 }),
  name: text("Short name for the team, for columns, and in curly brackets to fill its answer into other texts. Follows the label if left out.", { maxLength: 200 }),
  help: text("Smaller text under the question. For content, heading and statement, their text.", { maxLength: 5000 }),
  info: text("Extra explanation behind an info icon.", { maxLength: 1000 }),
  placeholder: text("Example shown inside an empty box.", { maxLength: 200 }),
  required: { type: "boolean", description: "True when it must be answered." },
  width: { type: "string", enum: ["full", "half", "third"], description: "How much of the row it takes on computers." },
  options: texts("Choices in order, in full. For matrix, the columns.", MOST_OPTIONS),
  points: { type: "object", description: "Score for each choice, by its exact text, such as {\"Yes\": 10}." },
  correct: texts("Right answer in a quiz. More than one only where several can be picked. Empty list for none."),
  worth: { type: "number", description: "Quiz points for the right answer." },
  default: text("Answer filled in beforehand. For several choices, separated by commas."),
  formula: text("For calculated, such as {Adults} * 20 + {Children} * 10, with the names of questions."),
  url_key: text("Name in the link that fills this in, such as source for ?source=mail.", { maxLength: 60 }),
  show_when: rulesSchema("Show it only when these rules are true. For a page, they decide whether the page shows."),
  jumps: {
    type: "array",
    maxItems: 20,
    description: "Skips ahead after this question when rules are true. Replaces the ones it has.",
    items: { type: "object", properties: { when: rulesSchema("When to jump."), to: text("Id or ref of a later question, or end.") }, required: ["when", "to"], additionalProperties: false },
  },
  parts: {
    type: "array",
    maxItems: 20,
    description: "For repeater, what each entry asks. In full.",
    items: {
      type: "object",
      properties: { id: text("Id of one it has already."), label: text("What it asks.", { maxLength: 200 }), type: { type: "string", enum: REPEATER_SUBTYPES }, required: { type: "boolean" }, options: texts("For dropdown.", 100) },
      required: ["label", "type"],
      additionalProperties: false,
    },
  },
  details: { type: "object", description: "What only its type has, by the names in this tool's description." },
};

// Changing takes the same fields as adding, so they are described once.
const bare = (schema) => (Array.isArray(schema) || !schema || typeof schema !== "object" ? schema : Object.fromEntries(Object.entries(schema).filter(([key, value]) => key !== "description" || typeof value !== "string").map(([key, value]) => [key, bare(value)])));
const TYPES = Object.keys(FIELD_TYPES);
const typeSchema = { type: "string", enum: TYPES };
const item = (properties, required) => ({ type: "object", properties, required, additionalProperties: false });

export const QUESTIONS_SCHEMA = {
  add: {
    type: "array",
    maxItems: 60,
    description: "New ones, in the order they come.",
    items: item({ type: typeSchema, ref: text("Your own short name for it, so rules, jumps and after in this same call can point at it.", { maxLength: 40 }), after: text("Id or ref it comes after, or start. After the one before it if left out, and at the end for the first."), ...QUESTION }, ["type"]),
  },
  change: { type: "array", maxItems: 60, description: "Ones to change: the id plus only what changes. Takes the same fields as add, except ref and after.", items: item({ id: text("Its id."), type: typeSchema, ...bare(QUESTION) }, ["id"]) },
  remove: texts("Ids of ones to take away.", 200),
  order: texts("Ids in the order to show them. Only when the order should change. Ones left out follow in their present order.", MOST),
};

// Something only one type has, such as max_choices, can only mean the detail of that name when it's written beside the other fields.
export function tidyQuestions(input) {
  const tidy = (item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    const details = new Set((item.type ? [item.type] : TYPES).flatMap((type) => detailsOf(type).map((detail) => detail.key)));
    const loose = Object.entries(item).filter(([key]) => details.has(key) && !(key in QUESTION));
    if (!loose.length || (item.details !== undefined && (!item.details || typeof item.details !== "object"))) return item;
    const rest = Object.fromEntries(Object.entries(item).filter(([key]) => !loose.some(([name]) => name === key)));
    return { ...rest, details: { ...Object.fromEntries(loose), ...item.details } };
  };
  const out = { ...input };
  for (const key of ["add", "change"]) if (Array.isArray(out[key])) out[key] = out[key].map(tidy);
  return out;
}

export const typesText = () => TYPES.filter((type) => detailsOf(type).length).map((type) => `${type}: ${detailsText(type)}`).join(". ");

// How one reads in the list of changes.
export function calledOf(field) {
  if (field.type === "page") return `Page "${clip(field.title, 60)}"`;
  if (QUIET.has(field.type)) return field.type === "content" ? `Text "${clip(field.hint, 50)}"` : `${typeName(field.type)} "${clip(field.title, 60)}"`;
  return `"${nameOf(field)}"`;
}

const mentions = (value, title) => JSON.stringify(value ?? "").toLowerCase().includes(JSON.stringify(`{${title}}`).slice(1, -1).toLowerCase());

function uniqueName(wanted, fields, id) {
  const taken = new Set(fields.filter((field) => field.id !== id).map((field) => field.title));
  const base = clip(wanted, 200);
  for (let n = 1; ; n += 1) {
    const name = n === 1 ? base : `${base} (${n})`;
    if (!taken.has(name)) return name;
  }
}

const own = (object, keys) => {
  const out = Object.fromEntries(Object.entries(object || {}).filter(([key]) => keys.includes(key)));
  return Object.keys(out).length ? out : undefined;
};

// New choices keep the points, pictures and right answer of the old ones. One that only got new words counts as the same one.
function withOptions(field, given) {
  const options = [...new Set(given.map((option) => option.trim()).filter(Boolean))];
  if (!options.length) throw refuse(`${calledOf(field)} needs at least one choice.`);
  if (options.some((option) => option.length > 300)) throw refuse("A choice can be at most 300 characters.");
  const old = field.options || [];
  const renamed = new Map(old.length === options.length ? old.map((option, i) => [option, options[i]]).filter(([was, now]) => was !== now && !options.includes(was) && !old.includes(now)) : []);
  const moved = (object) => object && Object.fromEntries(Object.entries(object).map(([key, value]) => [renamed.get(key) ?? key, value]));
  const kept = (Array.isArray(field.correctAnswer) ? field.correctAnswer : [field.correctAnswer]).map((value) => renamed.get(value) ?? value).filter((value) => options.includes(value));
  return {
    ...field,
    options,
    optionPoints: own(moved(field.optionPoints), options),
    correctAnswer: kept.length ? (Array.isArray(field.correctAnswer) ? kept : kept[0]) : undefined,
    config: field.config?.images ? { ...field.config, images: own(moved(field.config.images), options) || {} } : field.config,
  };
}

const optionOf = (field, value) => field.options.find((option) => option.toLowerCase() === String(value).trim().toLowerCase());

function withPoints(field, points) {
  if (!hasOptions(field.type) || field.type === "matrix") throw refuse(`points only work on choices, and ${calledOf(field)} is a ${typeName(field.type)}.`);
  const next = { ...field.optionPoints };
  for (const [key, raw] of Object.entries(points)) {
    const option = optionOf(field, key);
    if (!option) throw refuse(`${calledOf(field)} has no choice "${clip(key, 60)}". It has: ${field.options.join(", ")}.`);
    next[option] = cleanValue({ key: `points for "${option}"`, type: "number", whole: false, min: -100000, max: 100000 }, raw);
  }
  return { ...field, optionPoints: Object.keys(next).length ? next : undefined };
}

function withCorrect(field, given) {
  const answers = given.map((answer) => answer.trim()).filter(Boolean);
  if (!answers.length) return { ...field, correctAnswer: undefined };
  if (!GRADED.has(field.type)) throw refuse(`A ${typeName(field.type)} can't have a right answer. These can: ${[...GRADED].join(", ")}.`);
  const many = isMultiChoice(field.type);
  if (!many && answers.length > 1) throw refuse(`${calledOf(field)} takes one answer, so it has one right answer.`);
  const right = hasOptions(field.type)
    ? answers.map((answer) => {
        const option = optionOf(field, answer);
        if (!option) throw refuse(`${calledOf(field)} has no choice "${clip(answer, 60)}". It has: ${field.options.join(", ")}.`);
        return option;
      })
    : answers;
  if (field.type === "number" && !Number.isFinite(Number(right[0]))) throw refuse(`The right answer of ${calledOf(field)} must be a number.`);
  return { ...field, correctAnswer: many ? right : right[0] };
}

function withParts(field, parts) {
  if (field.type !== "repeater") throw refuse("parts are only for a repeater.");
  if (!parts.length) throw refuse("A repeater needs at least one part.");
  const old = field.config?.subFields || [];
  const subFields = parts.map(({ id, label, type, required = false, options = [] }) => {
    const known = old.find((part) => part.id === id) ?? old.find((part) => part.label === label && part.type === type);
    if (id && !known) throw refuse(`There is no part "${clip(id, 60)}". It has: ${old.map((part) => `${part.id} (${part.label})`).join(", ")}.`);
    if (type === "dropdown" && !options.length && !known?.options?.length) throw refuse(`"${clip(label, 60)}" is a dropdown, so it needs options.`);
    return { ...known, id: known?.id ?? makeFieldId("sub"), type, label: label.trim(), required, options: type === "dropdown" ? (options.length ? options : known.options) : [] };
  });
  return { ...field, config: { ...field.config, subFields } };
}

function withDetails(field, given) {
  const clean = cleanFields(typeName(field.type), detailsOf(field.type), given);
  const out = { ...field, config: { ...field.config }, validation: { ...field.validation } };
  for (const detail of detailsOf(field.type)) {
    if (!(detail.key in clean)) continue;
    if (clean[detail.key] === "" && detail.in === "validation") delete out.validation[detail.as];
    else out[detail.in][detail.as] = clean[detail.key];
  }
  for (const [low, high, where] of [["min", "max", "validation"], ["minLength", "maxLength", "validation"], ["minSelect", "maxSelect", "validation"], ["minRows", "maxRows", "config"], ["start", "end", "config"]]) {
    const [from, to] = [out[where][low], out[where][high]];
    if (from != null && to != null && from !== "" && to !== "" && from > to) throw refuse(`In ${calledOf(field)}, the lowest or first value is above the highest or last one.`);
  }
  if (field.type === "scale" && (out.config.max <= out.config.min || out.config.max - out.config.min > 20)) throw refuse("A scale must go up, by 20 steps at most.");
  if (field.type === "opinion") {
    const steps = opinionSteps(out);
    if (!("labels" in clean) && "steps" in clean) out.config.labels = opinionPreset(steps);
    if (out.config.labels?.length !== steps) throw refuse(`This scale has ${steps} steps, so it needs ${steps} labels.`);
  }
  for (const key of ["config", "validation"]) if (!Object.keys(out[key]).length) out[key] = undefined;
  return out;
}

function withDefault(field, raw) {
  if (!raw.trim()) return { ...field, defaultValue: undefined };
  if (!isInputField(field.type)) throw refuse(`${calledOf(field)} takes no answer, so it can't have one filled in.`);
  const value = field.type === "checkbox" ? cleanValue({ key: "default", type: "switch" }, raw) : coerceDefaultAnswer(field, raw);
  if (value === undefined) throw refuse(`"${clip(raw, 60)}" can't be filled in for ${calledOf(field)}.${hasOptions(field.type) ? ` Its choices are: ${field.options.join(", ")}.` : ""}`);
  return { ...field, defaultValue: value };
}

// Everything about one question except its rules, which may point at questions that don't exist yet.
function merged(base, input, { fields, mentioned }) {
  let field = input.type && input.type !== base.type ? changeFieldType(base, input.type) : base;
  const line = (value) => value.replace(/\s+/g, " ").trim();
  if (input.label !== undefined) {
    const label = line(input.label);
    if (!label && !QUIET.has(field.type)) throw refuse(`${calledOf(field)} needs a label.`);
    const follows = field.type === "page" || (!mentioned(field.title) && (!field.label || field.label === field.title || input.fresh));
    field = { ...field, label: field.type === "page" ? "" : label, title: follows && label ? uniqueName(label, fields, field.id) : field.title };
  }
  if (input.name !== undefined) {
    const name = line(input.name);
    if (!name || /[{}]/.test(name)) throw refuse("A name needs at least one letter and no curly brackets.");
    field = { ...field, title: uniqueName(name, fields, field.id) };
  }
  if (input.help !== undefined) field = { ...field, hint: input.help.trim() };
  if (input.info !== undefined) field = { ...field, info: input.info.trim() };
  if (input.placeholder !== undefined) {
    if (!PLACEHOLDERS.has(field.type)) throw refuse(`A ${typeName(field.type)} has no placeholder. Use help instead.`);
    field = { ...field, placeholder: line(input.placeholder) };
  }
  if (input.required !== undefined) {
    if (!isInputField(field.type) || field.type === "hidden") throw refuse(`${calledOf(field)} takes no answer from people, so it can't be required.`);
    field = { ...field, required: input.required };
  }
  if (input.width !== undefined) field = { ...field, width: input.width };
  if (input.options !== undefined) {
    if (!hasOptions(field.type)) throw refuse(`A ${typeName(field.type)} has no choices. Use select, dropdown, multiselect, picture, multipicture or ranking.`);
    field = withOptions(field, input.options);
  }
  if (input.parts !== undefined) field = withParts(field, input.parts);
  if (input.details !== undefined) field = withDetails(field, input.details);
  if (input.points !== undefined) field = withPoints(field, input.points);
  if (input.correct !== undefined) field = withCorrect(field, input.correct);
  if (input.worth !== undefined) field = { ...field, config: { ...field.config, points: cleanValue({ key: "worth", type: "number", whole: false, min: 0, max: 10000 }, input.worth) } };
  if (input.default !== undefined) field = withDefault(field, input.default);
  if (input.formula !== undefined) {
    if (field.type !== "calculated") throw refuse("Only a calculated one has a formula.");
    field = { ...field, formula: input.formula.trim() };
  }
  if (input.url_key !== undefined) {
    if (input.url_key && !/^[\w-]{1,60}$/.test(input.url_key)) throw refuse("url_key can only have letters, numbers, - and _.");
    field = { ...field, prefillKey: input.url_key || undefined };
  }
  return field;
}

function withRules(field, input, fields, refs) {
  let next = field;
  const at = fields.findIndex((other) => other.id === field.id);
  if (input.show_when) next = { ...next, ...buildRules(input.show_when, { fields, refs, exclude: field.id, about: calledOf(field) }) };
  if (input.jumps) {
    if (isLayoutField(field.type) && field.type !== "statement") throw refuse(`${calledOf(field)} isn't a question, so it can't skip ahead. Put the jump on the question before it.`);
    const later = fields.slice(at + 1).filter((other) => other.type !== "hidden");
    const jumps = input.jumps.map(({ when, to }) => {
      const target = refs.get(to) ?? to;
      if (to !== "end" && !later.some((other) => other.id === target)) throw refuse(`A jump from ${calledOf(field)} goes to a later question or to end, and "${clip(to, 60)}" is neither.`);
      if (!when.rules.length) throw refuse("A jump needs at least one rule.");
      return { id: makeFieldId("jump"), ...buildRules(when, { fields: fields.slice(0, at + 1), refs, about: `A jump from ${calledOf(field)}` }), to: to === "end" ? JUMP_TO_END : target };
    });
    next = { ...next, jumps: jumps.length ? jumps : undefined };
  }
  return next;
}

const WORDS = { title: "name", label: "question", hint: "help text", info: "info text", placeholder: "placeholder", options: "choices", optionPoints: "points", correctAnswer: "right answer", formula: "formula", defaultValue: "filled in answer", prefillKey: "link name", width: "width" };

function changedText(before, after, fields) {
  const parts = [];
  const moved = (key) => !same(before[key], after[key]);
  if (moved("type")) parts.push(`now ${typeName(after.type)}`);
  if (moved("label") || (after.type === "page" && moved("title"))) parts.push(`was "${clip(before.label || before.title, 60)}"`);
  else if (moved("title")) parts.push(`name ${clip(after.title, 60)}`);
  if (moved("required")) parts.push(after.required ? "required" : "optional");
  if (moved("options") && hasOptions(after.type)) parts.push(`choices ${clip(after.options.join(", "), 160)}`);
  for (const key of ["hint", "info", "placeholder", "formula", "prefillKey"]) if (moved(key)) parts.push(`${WORDS[key]} ${after[key] ? `"${clip(after[key], 80)}"` : "removed"}`);
  for (const key of ["optionPoints", "correctAnswer", "defaultValue"]) if (moved(key) && !moved("type")) parts.push(`${WORDS[key]} ${after[key] === undefined ? "removed" : key === "optionPoints" ? Object.entries(after[key]).map(([option, points]) => `${clip(option, 30)} ${points}`).join(", ") : clip([].concat(after[key]).map((value) => (typeof value === "object" ? Object.values(value).join(" ") : value)).join(", "), 80)}`);
  if (moved("width")) parts.push(`${after.width} width`);
  for (const detail of detailsOf(after.type)) {
    const [was, now] = [before[detail.in]?.[detail.as], after[detail.in]?.[detail.as]];
    if (!same(was, now) && !(moved("type") && now === undefined)) parts.push(`${detail.label.toLowerCase()} ${told(detail, now, { max: 60 })}`);
  }
  if (!same(before.config?.subFields, after.config?.subFields)) parts.push(`asks ${(after.config?.subFields || []).map((part) => clip(part.label, 30)).join(", ")}`);
  if (!same(before.config?.points, after.config?.points)) parts.push(`worth ${after.config?.points ?? 1}`);
  if (!same(before.conditions, after.conditions) || !same(before.conditionLogic, after.conditionLogic)) parts.push(after.conditions.length ? `shows when ${rulesText(after.conditions, after.conditionLogic, fields)}` : "always shows");
  if (moved("jumps")) parts.push(after.jumps ? jumpsText(after, fields) : "no longer skips ahead");
  return parts.join(", ");
}

export const jumpsText = (field, fields) =>
  (field.jumps || []).map((jump) => `skips to ${jump.to === JUMP_TO_END ? "the end" : calledOf(fields.find((other) => other.id === jump.to) || { label: "a deleted question" })} when ${rulesText(jump.conditions, jump.conditionLogic, fields)}`).join("; ");

// Rules that look for a choice that isn't there any more never match.
function deadRules(fields, settings) {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const holders = [...fields.flatMap((field) => [[calledOf(field), field.conditions], ...(field.jumps || []).map((jump) => [`A jump from ${calledOf(field)}`, jump.conditions])]), ...(settings.branches || []).map((branch) => [`The outcome "${branch.name}"`, branch.conditions])];
  return holders.flatMap(([about, conditions]) =>
    (conditions || []).flatMap(({ fieldId, operator, value }) => {
      const source = byId.get(fieldId);
      if (!source || !hasOptions(source.type) || !operatorNeedsValue(operator) || normalizeOperator(operator).includes("contain") || source.options.includes(value)) return [];
      return [`${about} checks "${nameOf(source)}" for "${clip(value, 60)}", which isn't a choice there any more.`];
    }),
  );
}

// Problems this change brought with it, in words.
function problems(row, before, after) {
  const settings = normalizeSettings(row.settings);
  const list = (fields) => [...collectWarnings({ fields: fields.map(toCanonicalField), settings }).map((warning) => warning.message), ...deadRules(fields.map(toCanonicalField), settings)];
  const old = new Set(list(before));
  return [...new Set(list(after))].filter((message) => !old.has(message)).slice(0, 12);
}

const known = (fields) => (fields.length ? `The form has: ${fields.slice(0, 60).map((field) => `${field.id} (${clip(field.label || field.title, 40)})`).join(", ")}${fields.length > 60 ? ", and more. Use read_form to see them" : ""}.` : "The form has no questions yet.");

function arrange(list, order, find) {
  const first = [...new Set(order)].map((id) => find(id).id);
  return [...first.map((id) => list.find((field) => field.id === id)).filter(Boolean), ...list.filter((field) => !first.includes(field.id))];
}

export function planQuestions(row, { add = [], change = [], remove = [], order = [] }) {
  if (!add.length && !change.length && !remove.length && !order.length) throw refuse("Send at least one of add, change, remove or order.");
  const before = fieldsOf(row);
  const find = (id) => {
    const field = before.find((other) => other.id === id);
    if (!field) throw refuse(`There is no question "${clip(id, 60)}". ${known(before)}`);
    return field;
  };
  const gone = new Set(remove.map((id) => find(id).id));
  const secret = before.find((field) => gone.has(field.id) && field.sensitive);
  if (secret) throw refuse(`${calledOf(secret)} is marked as sensitive, so only the person can remove it. Show it to them with open_screen and section "questions".`);

  let list = before.filter((field) => !gone.has(field.id));
  const mentioned = (title) => Boolean(title) && (mentions(before, title) || mentions(row.settings, title));
  const waiting = [];
  for (const { id, ...input } of change) {
    const stored = find(id);
    if (gone.has(id)) throw refuse(`"${id}" can't be changed and removed in one call.`);
    if (!Object.keys(input).length) throw refuse(`Say what to change on "${id}".`);
    if (stored.sensitive && input.type && input.type !== stored.type) throw refuse(`${calledOf(stored)} is marked as sensitive, so only the person can change its type.`);
    const now = list.find((field) => field.id === id);
    const next = merged(toCanonicalField(now), input, { fields: list, mentioned });
    list = list.map((field) => (field.id === id ? next : field));
    waiting.push([id, input]);
  }

  const refs = new Map();
  const added = [];
  let last = null;
  for (const { type, ref, after, ...input } of add) {
    if (ref && (refs.has(ref) || before.some((field) => field.id === ref))) throw refuse(`The ref "${clip(ref, 40)}" is used twice.`);
    const start = createField(type, list);
    if (!("label" in input) && !QUIET.has(type) && type !== "total") throw refuse(`A new ${typeName(type)} needs a label.`);
    if (type === "content" && !input.help?.trim()) throw refuse("A text needs its words in help.");
    if (type === "product" && input.details?.price === undefined) throw refuse(`${clip(input.label, 60)} needs details.price. If the person hasn't said, ask them.`);
    if (type === "calculated" && !input.formula?.trim()) throw refuse("A calculated one needs a formula.");
    if (hasOptions(type) && !input.options) throw refuse(`${clip(input.label, 60)} needs options.`);
    if (type === "matrix" && !input.details?.rows) throw refuse(`${clip(input.label, 60)} needs details.rows.`);
    if (type === "repeater" && !input.parts) throw refuse(`${clip(input.label, 60)} needs parts.`);
    const base = type === "heading" || type === "statement" ? { ...start, hint: "" } : type === "booking" ? { ...start, config: { ...start.config, timezone: "UTC" } } : start;
    const field = merged({ ...base, options: [] }, { ...input, fresh: true }, { fields: list, mentioned: () => false });
    let index = last ? list.findIndex((other) => other.id === last) + 1 : list.length;
    if (after === START) index = 0;
    else if (after) {
      const id = refs.get(after) ?? find(after).id;
      index = list.findIndex((other) => other.id === id) + 1;
      if (!index) throw refuse(`"${clip(after, 60)}" is being removed, so nothing can come after it.`);
    }
    list = list.toSpliced(index, 0, field);
    if (ref) refs.set(ref, field.id);
    last = field.id;
    added.push(field.id);
    waiting.push([field.id, input]);
  }
  if (order.length) list = arrange(list, order.map((id) => refs.get(id) ?? id), (id) => list.find((field) => field.id === id) || find(id));

  for (const [id, input] of waiting) if (input.show_when || input.jumps) list = list.map((field) => (field.id === id ? withRules(field, input, list, refs) : field));
  if (list.length > MOST || jsonSize(list) > MOST_BYTES) throw refuse("That would make the form too long to save.");

  const was = new Map(before.map((field) => [field.id, toCanonicalField(field)]));
  const after = list.map((field) => (was.has(field.id) && same(was.get(field.id), toCanonicalField(field)) ? before.find((old) => old.id === field.id) : toCanonicalField(field)));
  const lines = [
    ...before.filter((field) => gone.has(field.id)).map((field) => ({ text: `Removed ${calledOf(field)}` })),
    ...after.filter((field) => was.has(field.id) && !same(was.get(field.id), toCanonicalField(field))).map((field) => ({ text: `${calledOf(field)}: ${changedText(was.get(field.id), field, after)}` })),
    ...after.filter((field) => added.includes(field.id)).map((field) => ({ text: `Added ${calledOf(field)}${QUIET.has(field.type) || field.type === "page" ? "" : `, ${typeName(field.type).toLowerCase()}${field.required ? ", required" : ""}`}${field.conditions.length ? `, shows when ${rulesText(field.conditions, field.conditionLogic, after)}` : ""}${field.jumps ? `, ${jumpsText(field, after)}` : ""}`, id: field.id })),
  ];
  if (order.length && !lines.length) lines.push({ text: `New order: ${clip(after.map((field) => clip(field.label || field.title, 30)).join(", "), 200)}` });
  const settings = normalizeSettings(row.settings);
  const sent = [...add, ...change];
  const notes = [
    ...problems(row, before, after),
    ...(sent.some((input) => input.correct?.length) && !settings.quiz.enabled ? ["Right answers only count once enabled is on in form.quiz, and it's off now."] : []),
    ...(sent.some((input) => input.points) && !settings.scoringEnabled ? ["Points only count once enabled is on in form.scoring, and it's off now."] : []),
    ...(added.some((id) => after.find((field) => field.id === id)?.type === "booking" && !add.some((input) => input.details?.timezone)) ? ["The booking times are in UTC. Ask for the time zone if you don't know it, and set details.timezone."] : []),
  ];
  return { target: "questions", title: titleFor({ add, change, remove, order }), section: "questions", lines, notes, edits: diffList(PATH, row.schema?.fields, after) };
}

function titleFor({ add, change, remove }) {
  const count = (list, word) => `${word} ${list.length} ${list.length === 1 ? "item" : "items"}`;
  const kinds = [add.length && count(add, "Added"), change.length && count(change, "changed"), remove.length && count(remove, "removed")].filter(Boolean);
  const words = kinds.join(", ");
  return words ? `Questions: ${words[0].toLowerCase()}${words.slice(1)}` : "Questions: new order";
}
