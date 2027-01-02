import { normalizeSettings, toCanonicalField } from "@/lib/forms/schema";
import { FORM_COLUMNS } from "@/lib/server/forms";
import { ApiError } from "@/lib/server/forms-api";
import { must } from "./access";
import { applyEdits, readAt, recordEdits, same, sourceOf, touched } from "./edits";
import { present } from "./gateway";

// Saves what the assistant changed together with a record of it, and takes changes back.

const VIEW_COLUMNS = "id,turn,call_id,title,details,section,undone_at,created_at";
const TRIES = 3;
const TAKEN = "23505";

export const changeView = (row) => ({
  id: row.id,
  turn: row.turn,
  callId: row.call_id,
  title: row.title,
  details: row.details || [],
  section: row.section,
  undone: Boolean(row.undone_at),
  at: row.created_at,
});

export async function loadRow(db, formId) {
  const row = must(await db.from("forms").select(FORM_COLUMNS).eq("id", formId).is("deleted_at", null).maybeSingle(), "form");
  if (!row) throw new ApiError("not_found", 404, "Form not found.");
  return row;
}

export async function findChange(db, { formId, sessionId, callId }) {
  return present(await db.from("agent_changes").select("*").eq("form_id", formId).eq("session_id", sessionId).eq("call_id", callId).maybeSingle(), "change");
}

export async function sessionChanges(db, formId, sessionId) {
  const rows = present(await db.from("agent_changes").select(VIEW_COLUMNS).eq("session_id", sessionId).eq("form_id", formId).order("created_at", { ascending: true }), "changes");
  return rows.map(changeView);
}

// The database refuses to save over anything that moved since `row` was read, so an edit made at the same moment is never lost.
async function save(db, formId, { seen, next }, more) {
  const result = await db.rpc("agent_save", { p_form: formId, p_seen: seen, p_next: next, ...more });
  // The same call was saved a moment ago. The next try finds it.
  if (result.error?.code === TAKEN) return { conflict: true };
  const saved = present(result, "save");
  if (saved.missing) throw new ApiError("not_found", 404, "Form not found.");
  return saved;
}

// Reads the form, works out the change and saves it, starting over when someone else got there first.
export async function retrying(work) {
  for (let i = 0; i < TRIES; i += 1) {
    const done = await work();
    if (!done.conflict) return done;
  }
  throw new ApiError("busy", 409, "Someone else is editing this form right now, so nothing changed. Read it again before trying once more.");
}

export async function saveChange({ db, formId }, { row, plan, call, content }) {
  const source = sourceOf(row);
  const { edits, before, after } = recordEdits(source, plan.edits);
  if (!edits.length) return { unchanged: true };
  const values = touched(source, applyEdits(source, edits), edits.map((edit) => edit.path));
  const record = { ...call, target: plan.target, title: plan.title, section: plan.section, details: plan.lines.map((line) => line.text), before, after, content };
  return save(db, formId, values, { p_change: record });
}

const fieldsOf = (source) => (Array.isArray(source.columns.schema?.fields) ? source.columns.schema.fields : []);

function takeBack(now, change) {
  if (change.undone_at) return { reason: "It was already undone." };
  if (change.after.some((entry) => !same(readAt(now, entry.path), entry.value))) return { reason: "It was changed again after this, so it was left as it is." };
  return { next: applyEdits(now, change.before.toReversed()) };
}

const chosen = async (db, { formId, sessionId, changeIds }) => present(await db.from("agent_changes").select("*").eq("session_id", sessionId).eq("form_id", formId).in("id", changeIds), "undo");
// Newest first, so a value changed twice goes back step by step.
const newestFirst = (changes) => changes.toSorted((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

// Saved the way the builder's Save version does: the next number, with the name as its note.
async function addVersion({ db, formId, user }, source, name) {
  for (let i = 0; i < TRIES; i += 1) {
    const last = must(await db.from("versions").select("version").eq("form_id", formId).order("version", { ascending: false }).limit(1).maybeSingle(), "version");
    const number = (last?.version ?? 0) + 1;
    const saved = await db
      .from("versions")
      .insert({
        form_id: formId, version: number, label: `v${number}.0`, notes: name || "Saved from the AI chat", author: user.name,
        schema: { fields: fieldsOf(source).filter((field) => field?.id).map(toCanonicalField) },
        settings: normalizeSettings(source.settings),
      })
      .select("id")
      .single();
    if (saved.error?.code !== TAKEN) return { id: must(saved, "version").id, number };
  }
  throw new ApiError("busy", 409, "Another version was saved at the same moment. Try again.");
}

// Keeps the form as a version without these changes. The form itself stays as it is, so only what was changed again since can't be left out.
export async function keepVersion(scope, { sessionId, changeIds, name }) {
  const { db, formId } = scope;
  let now = sourceOf(await loadRow(db, formId));
  const skipped = [];
  const found = changeIds.length ? await chosen(db, { formId, sessionId, changeIds }) : [];
  for (const change of newestFirst(found)) {
    if (change.undone_at) continue;
    if (change.after.some((entry) => !same(readAt(now, entry.path), entry.value))) skipped.push(change.title);
    else now = applyEdits(now, change.before.toReversed());
  }
  return { ...(await addVersion(scope, now, name)), skipped: [...new Set(skipped)] };
}

export function undoChanges({ db, formId }, { sessionId, changeIds }) {
  return retrying(async () => {
    const row = await loadRow(db, formId);
    const found = await chosen(db, { formId, sessionId, changeIds });
    const start = sourceOf(row);
    let now = start;
    const [undone, skipped] = [[], changeIds.filter((id) => !found.some((change) => change.id === id)).map((id) => ({ id, title: "", reason: "It isn't part of this chat." }))];
    for (const change of newestFirst(found)) {
      const { next, reason } = takeBack(now, change);
      if (reason) skipped.push({ id: change.id, title: change.title, reason });
      else {
        now = next;
        undone.push(change);
      }
    }
    if (!undone.length) return { row: null, undone: [], skipped };
    const paths = undone.flatMap((change) => change.before.map((entry) => entry.path));
    const saved = await save(db, formId, touched(start, now, paths), { p_undone: undone.map((change) => change.id) });
    return saved.conflict ? saved : { row: saved.row, undone: undone.map((change) => change.id), skipped };
  });
}
