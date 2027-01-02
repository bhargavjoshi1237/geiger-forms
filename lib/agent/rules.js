import { BOOLEAN_TYPES, NUMERIC_TYPES, conditionSources, operatorsFor } from "@/lib/forms/condition-operators";
import { hasOptions } from "@/lib/forms/field-types";
import { normalizeOperator, operatorNeedsValue } from "@/lib/forms/logic";
import { makeFieldId } from "@/lib/forms/schema";
import { refuse } from "./refuse";
import { clip, realDate } from "./values";

// "Only when" rules, for questions, jumps and outcomes. The assistant writes them in words and the form stores conditions.

const WORDS = {
  is: "equals", "is not": "not_equals", contains: "contains", "does not contain": "not_contains", "starts with": "starts_with",
  "is empty": "is_empty", "is answered": "is_not_empty", above: "gt", "at least": "gte", below: "lt", "at most": "lte",
};
const wordOf = (operator) => Object.keys(WORDS).find((word) => WORDS[word] === normalizeOperator(operator)) || operator;
const SWITCH = { true: "true", yes: "true", checked: "true", ticked: "true", false: "false", no: "false", unchecked: "false" };
const MOST = 20;

export const rulesSchema = (description) => ({
  type: "object",
  description,
  properties: {
    match: { type: "string", enum: ["all", "any"], description: "Whether all rules must be true or any one. All if left out." },
    rules: {
      type: "array",
      maxItems: MOST,
      description: "An empty list takes the rules away.",
      items: {
        type: "object",
        properties: {
          question: { type: "string", description: "The id or ref of the question to check." },
          is: { type: "string", enum: Object.keys(WORDS) },
          value: { type: "string", description: "For a choice, the option's exact text. For a checkbox, true or false." },
        },
        required: ["question", "is"],
        additionalProperties: false,
      },
    },
  },
  required: ["rules"],
  additionalProperties: false,
});

export const nameOf = (field) => clip(field.label || field.title, 60);

function valueFor(source, operator, raw) {
  if (!operatorNeedsValue(operator)) return "";
  const text = String(raw ?? "").trim();
  const name = `"${nameOf(source)}"`;
  if (!text) throw refuse(`The rule about ${name} needs a value.`);
  if (BOOLEAN_TYPES.has(source.type)) {
    if (!SWITCH[text.toLowerCase()]) throw refuse(`${name} is a checkbox, so the value is true or false.`);
    return SWITCH[text.toLowerCase()];
  }
  if (hasOptions(source.type)) {
    const option = (source.options || []).find((item) => item === text) ?? (source.options || []).find((item) => item.toLowerCase() === text.toLowerCase());
    if (!option) throw refuse(`${name} has no choice "${clip(text, 60)}". It has: ${(source.options || []).join(", ")}.`);
    return option;
  }
  if (NUMERIC_TYPES.has(source.type) && !Number.isFinite(Number(text))) throw refuse(`${name} holds a number, so the value must be one.`);
  if (source.type === "date" && !realDate(text)) throw refuse(`${name} holds a date, so the value must be YYYY-MM-DD.`);
  return text;
}

// `fields` are the questions a rule may look at, and `refs` names the ones added in the same call.
export function buildRules(input, { fields, metrics = [], refs = new Map(), exclude, about }) {
  const sources = [...conditionSources(fields, exclude), ...metrics];
  const conditions = input.rules.map(({ question, is, value }) => {
    const id = refs.get(question) ?? question;
    const source = sources.find((item) => item.id === id);
    if (!source) throw refuse(`${about} can't check "${clip(question, 60)}". It can check: ${sources.slice(0, 40).map((item) => `${item.id} (${nameOf(item)})`).join(", ") || "nothing yet, because no question comes before it"}.`);
    const operator = WORDS[is];
    const allowed = operatorsFor(source).map((item) => item.value);
    if (!allowed.includes(operator)) throw refuse(`"${is}" doesn't work on "${nameOf(source)}". Use one of: ${allowed.map(wordOf).join(", ")}.`);
    return { id: makeFieldId("cond"), fieldId: source.id, operator, value: valueFor(source, operator, value) };
  });
  return { conditions, conditionLogic: input.match || "all" };
}

export function rulesText(conditions, logic, fields, metrics = []) {
  const parts = (conditions || []).map(({ fieldId, operator, value }) => {
    const source = [...fields, ...metrics].find((field) => field.id === fieldId);
    return `"${source ? nameOf(source) : "a deleted question"}" ${wordOf(operator)}${operatorNeedsValue(operator) ? ` "${clip(value, 60)}"` : ""}`;
  });
  return parts.join(logic === "all" ? " and " : " or ");
}
