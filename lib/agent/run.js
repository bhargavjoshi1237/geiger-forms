import { createHash } from "node:crypto";

import { ApiError } from "@/lib/server/forms-api";
import { access, must, requireId } from "./access";
import { planBasics } from "./basics";
import { changeView, findChange, keepVersion, loadRow, retrying, saveChange, undoChanges } from "./changes";
import { planDesign } from "./design";
import { findSettings, readSettings } from "./find";
import { cutText, formListText, formText, questionsText } from "./form_text";
import { readLink } from "./link";
import { planOutcomes } from "./outcomes";
import { requireOwnSession } from "./owner";
import { readColours } from "./picture";
import { planPicture } from "./place_picture";
import { planQuestions, tidyQuestions } from "./questions";
import { refuse } from "./refuse";
import { planSettings } from "./settings";
import { PAGE_TOOLS, SERVER_TOOLS } from "./tools";
import { checkInput } from "./validate";

// Runs one tool call as the person: their role decides what is allowed, and their own database access does the work.

const MOST_FORMS = 30;

const keepNamed = async ({ scope }, { name }, { sessionId }) => {
  if (!scope.canEdit) throw refuse("This person's role can't edit the form, so no version was saved.");
  const saved = await keepVersion(scope, { sessionId, changeIds: [], name: name.trim() });
  return `Saved as Version ${saved.number}.`;
};

const TOOLS = new Map(SERVER_TOOLS.map((tool) => [tool.name, tool]));

const WRITES = { update_basics: planBasics, update_questions: planQuestions, update_outcomes: planOutcomes, update_settings: planSettings, update_design: planDesign, place_picture: planPicture };

const textOf = (row, offset, options) => (offset > 0 ? questionsText(row, offset) : formText(row, options));

const READS = {
  async read_form({ ctx, scope, deps, now }, { formId, offset = 0 }) {
    if (!formId || formId === scope.formId) return textOf(await loadRow(scope.db, scope.formId), offset, { now });
    const missing = () => refuse("There is no form with that id in this project. Use list_forms to find it.");
    const other = await deps.forForm(ctx, formId).catch((error) => {
      throw error.status === 404 ? missing() : error;
    });
    if (other.projectId !== scope.projectId) throw missing();
    return textOf(await loadRow(scope.db, formId), offset, { now, other: true });
  },

  async list_forms({ scope }, { search }) {
    let query = scope.db.from("forms").select("id,title,status,response_count").eq("project_id", scope.projectId).is("deleted_at", null);
    if (search?.trim()) query = query.ilike("title", `%${search.trim().replace(/[\\%_]/g, "\\$&")}%`);
    return formListText(must(await query.order("created_at", { ascending: false }).limit(MOST_FORMS), "forms"), scope.formId);
  },

  find_settings: async ({ scope }, { search }) => findSettings(await loadRow(scope.db, scope.formId), search),
  read_settings: async ({ scope }, { ids }) => readSettings(await loadRow(scope.db, scope.formId), ids),
  read_link: ({ deps }, input) => readLink(input, deps),
  read_colours: async ({ scope, deps }, input) => readColours(await loadRow(scope.db, scope.formId), input, deps),
};

const answer = (content, more = {}) => ({ content, isError: false, row: null, change: null, ...more });

function savedText(row, plan) {
  const live = row.status === "Published" ? ["This form is published, so people can see this now."] : [];
  return ["Saved.", ...plan.lines.map((line) => `- ${line.text}${line.id ? ` [${line.id}]` : ""}`), ...(plan.notes || []), ...live].join("\n");
}

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
// The same work gives the same mark, whatever order its fields arrive in.
const sorted = (_key, value) => (isObject(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value);
// An attached picture is stored again when its call is, so its new address doesn't make it another change.
const workOf = (name, { link, ...input }) => (name === "place_picture" && input.file ? input : { link, ...input });
const markOf = (name, input) => createHash("sha256").update(JSON.stringify([name, workOf(name, input)], sorted)).digest("hex").slice(0, 32);

async function write({ scope, now }, name, input, { sessionId, turn, callId }) {
  const mark = markOf(name, input);

  return retrying(async () => {
    const row = await loadRow(scope.db, scope.formId);
    // Looked up after the form is read, so a copy of this call that finished in between is either found here or stops the save.
    const done = await findChange(scope.db, { formId: scope.formId, sessionId, callId });
    if (done && done.input_mark !== mark) throw refuse("This call's id was already used for another change, so nothing was done. Send it again as a new call.");
    if (done) return answer(done.content, { row: await loadRow(scope.db, scope.formId), change: changeView(done) });
    if (!scope.canEdit) throw refuse("This person's role can't edit the form, so nothing changed. Tell them to ask someone who runs the project.");

    const plan = WRITES[name](row, input, { now });
    const content = cutText(savedText(row, plan));
    const saved = await saveChange(scope, { row, plan, content, call: { session_id: sessionId, turn, call_id: callId, input_mark: mark } });
    if (saved.unchanged) return answer(["Nothing changed, because it's already set that way.", ...(plan.notes || [])].join("\n"));
    return saved.conflict ? saved : answer(content, { row: saved.row, change: changeView(saved.change) });
  });
}

function toolFor(name) {
  const tool = TOOLS.get(name);
  if (tool) return tool;
  if (PAGE_TOOLS.some((item) => item.name === name)) throw refuse(`${name} runs in the page, so it can't be run here.`);
  throw refuse(`There is no tool called "${String(name).slice(0, 60)}". The tools are: ${[...SERVER_TOOLS, ...PAGE_TOOLS].map((item) => item.name).join(", ")}.`);
}

export async function runCall(ctx, body, deps = access, now = new Date()) {
  const { formId, sessionId, turn, call } = body;
  requireId(turn);
  if (typeof call?.name !== "string" || typeof call.id !== "string" || !call.id || call.id.length > 200) throw new ApiError("invalid_input", 400, "Send the call with its id and name.");
  const [scope] = await Promise.all([deps.forForm(ctx, formId), requireOwnSession(ctx, sessionId, deps)]);

  // What the assistant can put right comes back as the call's answer; anything else is a failed request the page can retry.
  try {
    const input = checkInput(toolFor(call.name), call.name === "update_questions" && isObject(call.input) ? tidyQuestions(call.input) : call.input);
    const run = { ctx, scope, deps, now };
    if (call.name === "save_version") return answer(await keepNamed(run, input, { sessionId }));
    if (WRITES[call.name]) return await write(run, call.name, input, { sessionId, turn, callId: call.id });
    return answer(await READS[call.name](run, input));
  } catch (error) {
    if (!(error instanceof ApiError) || error.status === 401 || error.status >= 500) throw error;
    return answer(cutText(error.message), { isError: true });
  }
}

function readIds(changeIds, message) {
  if (!Array.isArray(changeIds) || changeIds.length > 200) throw new ApiError("invalid_input", 400, message);
  const ids = [...new Set(changeIds)];
  ids.forEach(requireId);
  return ids;
}

// Keeps the form as it was at some point in a chat, without the changes that chat made after it.
export async function versionOf(ctx, { formId, sessionId, changeIds = [], name = "" }, deps = access) {
  const ids = readIds(changeIds, "Send the changes to leave out.");
  if (typeof name !== "string" || name.length > 120) throw new ApiError("invalid_input", 400, "Use a name of 120 characters or fewer.");
  const [scope] = await Promise.all([deps.forForm(ctx, formId, { edit: true }), requireOwnSession(ctx, sessionId, deps)]);
  return keepVersion(scope, { sessionId, changeIds: ids, name: name.trim() });
}

export async function undoCalls(ctx, { formId, sessionId, changeIds }, deps = access) {
  const ids = readIds(changeIds, "Send the changes to undo.");
  if (!ids.length) throw new ApiError("invalid_input", 400, "Send the changes to undo.");
  const [scope] = await Promise.all([deps.forForm(ctx, formId, { edit: true }), requireOwnSession(ctx, sessionId, deps)]);
  return undoChanges(scope, { sessionId, changeIds: ids });
}
