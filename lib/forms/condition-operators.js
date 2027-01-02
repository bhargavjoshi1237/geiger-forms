import { hasOptions, isInputField } from "./field-types";
import { CONDITION_OPERATORS } from "./logic";

// Which conditions make sense on which question, shared by the conditions editor and the assistant.

export const NUMERIC_TYPES = new Set(["number", "currency", "rating", "scale", "nps", "opinion", "product"]);
export const BOOLEAN_TYPES = new Set(["checkbox", "consent"]);
const NUMERIC_OPS = new Set(["gt", "gte", "lt", "lte"]);
const TEXT_ONLY_OPS = new Set(["starts_with"]);

export function operatorsFor(source) {
  if (!source) return CONDITION_OPERATORS;
  if (NUMERIC_TYPES.has(source.type)) return CONDITION_OPERATORS.filter((o) => !TEXT_ONLY_OPS.has(o.value) && !o.value.includes("contains"));
  if (["date", "time", "datetime"].includes(source.type)) return CONDITION_OPERATORS.filter((o) => !o.value.includes("contains"));
  if (hasOptions(source.type) || BOOLEAN_TYPES.has(source.type)) return CONDITION_OPERATORS.filter((o) => !NUMERIC_OPS.has(o.value) && !TEXT_ONLY_OPS.has(o.value));
  return CONDITION_OPERATORS.filter((o) => !NUMERIC_OPS.has(o.value));
}

// Fields a condition can test: anything that stores a respondent answer.
export function conditionSources(fields, excludeId) {
  return fields.filter((f) => f.id !== excludeId && isInputField(f.type));
}
