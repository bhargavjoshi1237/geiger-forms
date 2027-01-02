import { createHash, randomBytes, randomUUID } from "node:crypto";

import { ApiError } from "@/lib/server/forms-api";
import { access, canEditIn, requireId } from "./access";
import { sessionChanges } from "./changes";
import { gatewayKeys, gatewayUrl, notSetUp, present } from "./gateway";
import { INSTRUCTIONS } from "./instructions";
import { requireOwnSession } from "./owner";
import { TOOLS, VERSION } from "./tools";

// Opens a conversation about one form, says whether AI can be used, and takes in files. Conversations and credits live with the gateway, in Geiger Dash's tables.

const MATERIAL = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "application/pdf": "pdf" };
const MAX_FILE = 10 * 1024 * 1024;
const NO_ID = "00000000-0000-0000-0000-000000000000";
// What the instructions and tools add to every chat, sized the way the gateway does it: three bytes a token.
const START_SIZE = Math.ceil((Buffer.byteLength(INSTRUCTIONS) + Buffer.byteLength(JSON.stringify(TOOLS))) / 3);

const REFUSED = {
  no_organization: [409, "This project isn't part of an organization, so it has no AI credits to use."],
  many_organizations: [409, "This project is in more than one organization, so we can't tell whose AI credits to use."],
  not_allowed: [403, "Only members of this project's organization can use AI here."],
  not_found: [404, "This chat isn't there any more."],
};

export const services = { ...access, canEditIn, keys: gatewayKeys };

function admin(deps) {
  const db = deps.admin();
  if (!db) throw notSetUp();
  return db;
}

// Something else changed the form since this chat was last used, so what the chat knows about it may be old.
async function changedSince(db, formId, usedAt) {
  if (!usedAt) return false;
  const { data } = await db.from("forms").select("updated_at").eq("id", formId).maybeSingle();
  return Date.parse(data?.updated_at) > Date.parse(usedAt);
}

// `sessionId` opens that chat, `resume` the latest one; without either, a new chat starts.
export async function openSession(ctx, { formId, sessionId, resume, modelId }, deps = services) {
  if (sessionId) requireId(sessionId);
  const scope = await deps.forForm(ctx, formId, { edit: true });
  if (!scope.projectId) throw new ApiError("no_project", 409, "This form isn't in a project, so it has no AI credits to use.");
  const keys = await deps.keys();
  if (!keys.length) throw notSetUp();

  // Only the token's hash is stored, so nobody can use a conversation by reading the database.
  const token = randomBytes(32).toString("base64url");
  const opened = present(
    await admin(deps).schema("public").rpc("ai_open_session", {
      p: {
        user_id: ctx.user.id,
        project_id: scope.projectId,
        product: "forms",
        subject_id: formId,
        session_id: sessionId || null,
        model_id: typeof modelId === "string" && modelId ? modelId : null,
        keys,
        resume: resume === true,
        version: VERSION,
        instructions: INSTRUCTIONS,
        tools: TOOLS,
        token_hash: createHash("sha256").update(token).digest("hex"),
      },
    }),
    "session",
  );
  if (opened?.error) {
    const [status, message] = REFUSED[opened.error] || [];
    throw status ? new ApiError(opened.error, status, message) : notSetUp();
  }
  const [changes, formChanged] = await Promise.all([sessionChanges(scope.db, formId, opened.sessionId), changedSince(scope.db, formId, opened.usedAt)]);
  return { ...opened, token, gatewayUrl: gatewayUrl(), startSize: START_SIZE, changes, formChanged };
}

// Whether to offer AI at all. Every entry point asks this first, so anything missing is an answer and not an error.
export async function agentStatus(ctx, projectId, deps = services) {
  // Entry points just hide, so the log is the only place that says why.
  const off = (why) => {
    console.warn(`[agent.status] AI is off: ${why}`);
    return { ready: false, credits: null };
  };
  try {
    // Editing in the project is enough here; opening a conversation checks the form itself.
    if (!(await deps.canEditIn(ctx, projectId))) return off("this person can't edit forms in the project");
    const [keys, links, changes] = await Promise.all([
      deps.keys(),
      admin(deps).schema("public").from("organization_project").select("organisition").eq("project", projectId),
      ctx.db.from("agent_changes").select("id").limit(1),
    ]);
    present(changes, "status");
    const organizations = [...new Set((links.data || []).map((link) => link.organisition))];
    const credits = await ctx.shared.rpc("ai_credits", { p_org: organizations.length === 1 ? organizations[0] : NO_ID });
    if (!keys.length) return off("the gateway has no provider key");
    if (credits.error) return off(`credits couldn't be read (${credits.error.message})`);
    return { ready: true, credits: credits.data ?? null };
  } catch (error) {
    if (!(error instanceof ApiError)) console.error("[agent.status]", error);
    return off(error.message);
  }
}

export async function materialUpload(ctx, { formId, sessionId, type, size }, deps = services) {
  await Promise.all([deps.forForm(ctx, formId, { edit: true }), requireOwnSession(ctx, sessionId, deps)]);
  const extension = Object.hasOwn(MATERIAL, String(type)) ? MATERIAL[type] : null;
  if (!extension) throw new ApiError("invalid_input", 400, "Use a JPG, PNG, WebP, GIF or PDF.");
  if (!Number.isInteger(size) || size < 1) throw new ApiError("invalid_input", 400, "That file is empty.");
  if (size > MAX_FILE) throw new ApiError("too_large", 413, "That file is over 10 MB. Use a smaller copy.");

  const { data, error } = await admin(deps).storage.from("ai-material").createSignedUploadUrl(`${sessionId}/${randomUUID()}.${extension}`);
  if (error) {
    console.error("[agent.material]", error.message);
    throw new ApiError("service_unavailable", 503, "Couldn't get ready for that file. Try again.");
  }
  return { path: data.path, uploadUrl: data.signedUrl };
}
