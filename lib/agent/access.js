import "server-only";
import { sessionClient } from "@/lib/server/auth";
import { ApiError } from "@/lib/server/forms-api";
import { adminClient } from "@/lib/server/supabase-admin";

// Who is asking and what they may touch. Every read and write runs as the signed-in person, so the database's own rules decide.

export const EDIT = "forms.form.edit";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A malformed id is a plain 404 rather than a database cast failure.
export function requireId(value) {
  if (typeof value !== "string" || !UUID.test(value)) throw new ApiError("not_found", 404, "Not found.");
  return value;
}

export function must(result, label) {
  if (!result.error) return result.data;
  if (result.error.code === "42501") throw new ApiError("forbidden", 403, "You don't have permission to do that.");
  console.error(`[agent.${label}]`, result.error.message);
  throw new ApiError("service_unavailable", 503, "Couldn't reach the server. Try again.");
}

// { user, db, shared } for the signed-in person: `db` is pinned to the forms schema and `shared` to public.
export async function signedIn() {
  const sb = await sessionClient();
  const { data, error } = sb ? await sb.auth.getUser() : {};
  if (error || !data?.user) throw new ApiError("signed_out", 401, "Sign in again to keep going.");
  const { id, email, user_metadata: meta } = data.user;
  return { user: { id, name: meta?.full_name || meta?.name || email?.split("@")[0] || "User" }, db: sb.schema("forms"), shared: sb.schema("public") };
}

// A form the person can open, and whether they may edit it. `edit` refuses right away when they may not.
export async function formScope(ctx, formId, { edit = false } = {}) {
  requireId(formId);
  const [found, allowed] = await Promise.all([
    ctx.db.from("forms").select("id, project_id").eq("id", formId).is("deleted_at", null).maybeSingle(),
    ctx.db.rpc("can_form", { p_form_id: formId, p_permission: EDIT }),
  ]);
  const form = must(found, "form");
  if (!form) throw new ApiError("not_found", 404, "Form not found.");
  const canEdit = must(allowed, "can_edit") === true;
  if (edit && !canEdit) throw new ApiError("forbidden", 403, "Your role can't edit this form.");
  return { db: ctx.db, user: ctx.user, formId, projectId: form.project_id ?? null, canEdit };
}

export async function canEditIn(ctx, projectId) {
  requireId(projectId);
  return must(await ctx.db.rpc("rbac_allows", { p_permission: EDIT, p_project: projectId }), "can_edit_in") === true;
}

export const access = { forForm: formScope, admin: adminClient };
