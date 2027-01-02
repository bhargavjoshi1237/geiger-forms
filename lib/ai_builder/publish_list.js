import { collectWarnings } from "@/components/forms/builder/doc-checks";
import { isInputField } from "@/lib/forms/field-types";

// What a form needs before people can use it, and where each part is changed. Nothing here stops anyone from publishing.
const UNNAMED = /^(untitled( form)?)?$/i;

export function publishList({ title = "", fields = [], settings = {} }) {
  const questions = fields.filter((field) => field.included !== false && isInputField(field.type)).length;
  const warnings = collectWarnings({ fields, settings }).filter((warning) => warning.id !== "empty");
  return [
    { label: "Title", done: !UNNAMED.test(title.trim()), section: "basics" },
    { label: questions ? `${questions} ${questions === 1 ? "question" : "questions"}` : "Questions", done: questions > 0, section: "questions" },
    ...(warnings.length
      ? [{ label: `${warnings.length} ${warnings.length === 1 ? "thing" : "things"} to fix`, done: false, section: "questions", fieldId: warnings.find((warning) => warning.fieldId)?.fieldId, notes: warnings.map((warning) => warning.message), action: "Review" }]
      : [{ label: "Nothing left to fix", done: questions > 0, section: "questions" }]),
  ];
}
