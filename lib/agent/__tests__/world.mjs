import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

import { runCall, undoCalls, versionOf } from "@/lib/agent/run";
import { ApiError } from "@/lib/server/forms-api";

// Test-only form storage: the few queries the assistant makes, and agent_save as the migration writes it.

export const PROJECT = "11111111-1111-4111-8111-111111111111";
export const FORM = "22222222-2222-4222-8222-222222222222";
export const USER = "33333333-3333-4333-8333-333333333333";
export const SESSION = "44444444-4444-4444-8444-444444444444";
export const TURN = "55555555-5555-4555-8555-555555555555";
export const NOW = new Date("2026-12-30T12:00:00Z");
export const ctx = { user: { id: USER, name: "Jo" } };

const SETTINGS = new Set(["theme", "coverStyle", "coverUrl", "coverGradient", "showIcon", "logoUrl", "logoAlt", "branding", "pageLayout", "sidePosition", "sideImageUrl", "sideImageAlt", "sideEyebrow", "sideHeadline", "sideTags", "sideCredit", "layout", "progressBar", "locale", "welcome", "submitAnother", "openDate", "closeDate", "closedMessage", "responseLimit", "showResponseLimit", "thankYouType", "thankYouTitle", "thankYouText", "thankYouUrl", "showScore", "saveResume", "scoringEnabled", "highThreshold", "mediumThreshold", "branchingEnabled", "branches", "quiz"]);

const copy = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

const FIELDS = [
  { id: "name", type: "text", title: "Name", label: "What is your name?", required: true },
  { id: "email", type: "email", title: "Email", label: "Your email", required: true },
  { id: "size", type: "select", title: "Team size", label: "How big is your team?", options: ["1 to 10", "11 to 50", "More"], optionPoints: { More: 10 } },
  { id: "p2", type: "page", title: "Details" },
  { id: "why", type: "textarea", title: "Reason", label: "Why are you interested?" },
];

export const formRow = (patch = {}, settings = {}, fields = FIELDS) => ({
  id: FORM, project_id: PROJECT, title: "Demo request", description: "Tell us about you", status: "Draft", slug: "demo", response_count: 0,
  schema: { fields: copy(fields) }, settings: copy(settings), metadata: {}, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-30T11:00:00Z", deleted_at: null, ...patch,
});

// supabase-js style filters over rows.
export function select(rows, table = []) {
  let found = rows;
  let single = false;
  const query = {
    select: () => query,
    eq: (column, value) => ((found = found.filter((row) => row[column] === value)), query),
    is: (column, value) => ((found = found.filter((row) => (row[column] ?? null) === value)), query),
    in: (column, values) => ((found = found.filter((row) => values.includes(row[column]))), query),
    ilike: (column, pattern) => ((found = found.filter((row) => row[column].toLowerCase().includes(pattern.slice(1, -1).replace(/\\(.)/g, "$1").toLowerCase()))), query),
    order: (column, { ascending }) => ((found = found.toSorted((a, b) => (a[column] > b[column] ? 1 : a[column] < b[column] ? -1 : 0) * (ascending ? 1 : -1))), query),
    limit: (count) => ((found = found.slice(0, count)), query),
    insert: (row) => {
      const added = { id: randomUUID(), ...copy(row) };
      table.push(added);
      found = [added];
      return query;
    },
    maybeSingle: () => ((single = true), query),
    single: () => ((single = true), query),
    then: (resolve, reject) => Promise.resolve({ data: copy(single ? (found[0] ?? null) : found), error: null }).then(resolve, reject),
  };
  return query;
}

export function fakeDb(forms, { beforeSave } = {}) {
  const tables = { forms: copy(forms), agent_changes: [], versions: [] };
  const differs = (seen, now) => Object.entries(seen || {}).some(([key, value]) => !isDeepStrictEqual(value, now[key] ?? null));
  let clock = 0;

  function agentSave({ p_form, p_seen, p_next, p_change, p_undone = [] }) {
    const stray = Object.keys(p_next.columns).find((key) => !["title", "description", "schema"].includes(key)) ?? Object.keys(p_next.settings).find((key) => !SETTINGS.has(key));
    if (stray) return { data: null, error: { code: "42501", message: `The assistant can't change ${stray}` } };
    const row = tables.forms.find((item) => item.id === p_form && !item.deleted_at);
    if (!row) return { data: { missing: true } };
    if (differs(p_seen.columns, row) || differs(p_seen.settings, row.settings)) return { data: { conflict: true } };
    if (p_change && tables.agent_changes.some((item) => item.form_id === p_form && item.session_id === p_change.session_id && item.call_id === p_change.call_id)) return { data: null, error: { code: "23505" } };
    Object.assign(row, p_next.columns);
    for (const [key, value] of Object.entries(p_next.settings)) {
      if (value === null) delete row.settings[key];
      else row.settings[key] = value;
    }
    const change = p_change && { id: randomUUID(), form_id: p_form, user_id: USER, undone_at: null, created_at: new Date(1_800_000_000_000 + (clock += 1000)).toISOString(), ...p_change };
    if (change) tables.agent_changes.push(change);
    for (const item of tables.agent_changes) if (p_undone.includes(item.id)) item.undone_at = "2026-12-30T12:00:00Z";
    return { data: { row, change: change || null } };
  }

  return {
    tables,
    from: (table) => select(tables[table], tables[table]),
    async rpc(name, args) {
      if (name !== "agent_save") return { data: null, error: { code: "PGRST202", message: `no ${name}` } };
      beforeSave?.(tables);
      return copy({ error: null, ...agentSave(copy(args)) });
    },
  };
}

// Geiger Dash's answer to who a conversation belongs to: SESSION is the person's own.
const fakeAdmin = () => ({ schema: () => ({ rpc: async (_name, args) => ({ data: args.p_session === SESSION, error: null }) }) });

export function fakeAccess(db, { canEdit = true, member = true } = {}) {
  return {
    admin: fakeAdmin,
    async forForm(_ctx, formId, { edit = false } = {}) {
      const row = member && db.tables.forms.find((item) => item.id === formId && !item.deleted_at);
      if (!row) throw new ApiError("not_found", 404, "Form not found.");
      if (edit && !canEdit) throw new ApiError("forbidden", 403, "Your role can't edit this form.");
      return { db, user: ctx.user, formId, projectId: row.project_id, canEdit };
    },
    canEditIn: async () => member && canEdit,
  };
}

let calls = 0;

export function setup({ patch, settings, fields, forms = [], role, beforeSave, fetchLink } = {}) {
  const db = fakeDb([formRow(patch, settings, fields), ...forms], { beforeSave });
  const deps = { ...fakeAccess(db, role), fetchLink };
  const send = (call, more = {}) => runCall(ctx, { formId: FORM, sessionId: SESSION, turn: TURN, call, ...more }, deps, NOW);
  const row = () => db.tables.forms.find((item) => item.id === FORM);
  return {
    db,
    send,
    row,
    run: (name, input) => send({ id: `call-${(calls += 1)}`, name, input }),
    fields: () => row().schema.fields,
    undo: (ids) => undoCalls(ctx, { formId: FORM, sessionId: SESSION, changeIds: ids }, deps),
    keep: (changeIds, name = "Before") => versionOf(ctx, { formId: FORM, sessionId: SESSION, changeIds, name }, deps),
  };
}
