import { tagProblem } from "@/components/forms/builder/doc-checks";
import { defaultSettings, normalizeSettings } from "@/lib/forms/schema";
import { fieldsOf } from "./questions";
import { same } from "./edits";
import { GROUPS, findGroup, readField } from "./groups";
import { refuse } from "./refuse";
import { clip, cleanFields, longDate, show, takes, told, weekday } from "./values";

// Changes one settings group, and tells how any group reads as text.

export function groupOrRefuse(id) {
  const group = findGroup(id);
  if (!group) throw refuse(`There is no settings group "${clip(id, 60)}". The groups are: ${GROUPS.map((item) => item.id).join(", ")}.`);
  return group;
}

// Edits inside the stored settings. Only the part that changes is written, so the rest keeps what it has.
export const settingEdit = (row, at, value) => {
  const stored = row.settings?.[at[0]];
  if (at.length === 1 || (stored && typeof stored === "object")) return { path: ["settings", ...at], value };
  return { path: ["settings", at[0]], value: { ...defaultSettings()[at[0]], [at[1]]: value } };
};

// Two new values inside a group that isn't stored yet are one edit, or the second would replace the first.
export function settingEdits(row, changes) {
  const whole = new Map();
  const edits = [];
  for (const { at, value } of changes) {
    const edit = settingEdit(row, at, value);
    if (at.length === 1 || edit.path.length > 2) edits.push(edit);
    else if (whole.has(at[0])) whole.get(at[0]).value[at[1]] = value;
    else {
      whole.set(at[0], edit);
      edits.push(edit);
    }
  }
  return edits;
}

// Settings that don't work together, or would surprise the person.
function checkTogether(row, id, next, today) {
  const notes = [];
  if (id === "form.schedule") {
    if (next.openDate && next.closeDate && next.closeDate < next.openDate) throw refuse("closes must be on or after opens.");
    if (next.closeDate && next.closeDate < today) notes.push(`The closing date ${longDate(next.closeDate)} is in the past, so the form is closed. Check the year with the person.`);
  }
  if (id === "form.ending" && next.thankYouType === "redirect" && !next.thankYouUrl) throw refuse("To send people to another page, url is needed too. If the person hasn't given the address, ask them.");
  if (id === "form.ending" && next.thankYouType === "message" && next.thankYouUrl && !row.settings?.thankYouUrl) notes.push("The url only counts when type is redirect.");
  if (id === "form.ending") notes.push(...[tagProblem("The ending", [next.thankYouTitle, next.thankYouText], fieldsOf(row))].filter(Boolean));
  if (id === "form.scoring" && next.scoringEnabled) {
    if (Number(next.highThreshold) < Number(next.mediumThreshold)) throw refuse("high_from can't be below medium_from.");
    if (!fieldsOf(row).some((field) => field.optionPoints || field.type === "calculated")) notes.push("No question has points yet, so every score is 0. Set points on the choices with update_questions.");
  }
  if (id === "form.quiz" && next.quiz.enabled && !fieldsOf(row).some((field) => field.correctAnswer?.length)) notes.push("No question has a right answer yet. Set correct on them with update_questions.");
  return notes;
}

export function planSettings(row, { id, values }, { now = new Date() } = {}) {
  const group = groupOrRefuse(id);
  const given = cleanFields(group.id, group.fields, values);
  if (!Object.keys(given).length) throw refuse(`Say what to change. ${group.id} has: ${group.fields.map((field) => field.key).join(", ")}.`);
  const settings = normalizeSettings(row.settings);
  const changed = group.fields.filter((field) => field.key in given && !same(readField(settings, field) ?? "", given[field.key]));
  const about = { target: group.id, title: group.title, section: group.section };
  if (!changed.length) return { ...about, lines: [], edits: [] };
  const next = structuredClone(settings);
  for (const field of changed) {
    if (field.at.length > 1) next[field.at[0]][field.at[1]] = given[field.key];
    else next[field.at[0]] = given[field.key];
  }
  const notes = checkTogether(row, group.id, next, now.toISOString().slice(0, 10));
  for (const field of changed) if (field.type === "date" && given[field.key]) notes.push(`${longDate(given[field.key])} is a ${weekday(given[field.key])}.`);
  return { ...about, notes, lines: changed.map((field) => ({ text: `${field.label}: ${told(field, given[field.key], { max: 160 })}` })), edits: settingEdits(row, changed.map((field) => ({ at: field.at, value: given[field.key] }))) };
}

// A group with its fields, what each takes and what it is now. `whole` keeps line breaks, for text that is about to be rewritten.
export function groupText(group, row, { max = 200, whole = false } = {}) {
  const settings = normalizeSettings(row.settings);
  return [`${group.id}: ${group.title}. ${group.description}`, ...group.fields.map((field) => `  ${field.key} (${takes(field)}) ${field.label}: ${show(field, readField(settings, field), { max, whole })}${field.hint ? `. ${field.hint}` : ""}`)].join("\n");
}

// Groups that hold something other than what a new form starts with.
export function changedGroups(row) {
  const [now, start] = [normalizeSettings(row.settings), defaultSettings()];
  return GROUPS.flatMap((group) => {
    const fields = group.fields.filter((field) => !same(readField(now, field) ?? "", readField(start, field) ?? ""));
    return fields.length ? [`${group.id}: ${fields.map((field) => `${field.key} ${show(field, readField(now, field), { max: 160 })}`).join("; ")}`] : [];
  });
}
