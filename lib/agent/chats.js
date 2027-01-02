import { ApiError } from "@/lib/server/forms-api";
import { access, requireId } from "./access";
import { notSetUp, present } from "./gateway";

// A person's chats about one form. They are kept in Geiger Dash's tables, which check that each one is this person's.

const REFUSED = {
  not_found: [404, "This chat isn't there any more."],
  busy: [409, "This chat is still working. Stop it first."],
  nothing_to_copy: [409, "There is no finished reply to copy yet."],
};

async function ask(ctx, formId, name, input, deps) {
  const scope = await deps.forForm(ctx, formId, { edit: true });
  const db = deps.admin();
  if (!db) throw notSetUp();
  const p = { user_id: ctx.user.id, project_id: scope.projectId, product: "forms", subject_id: formId, ...input };
  const answer = present(await db.schema("public").rpc(name, { p }), "chats");
  if (answer?.error) {
    const [status, message] = REFUSED[answer.error] || [400, "That didn't work. Check it and try again."];
    throw new ApiError(answer.error, status, message);
  }
  return answer;
}

export async function listChats(ctx, formId, deps = access) {
  return { chats: await ask(ctx, formId, "ai_list_sessions", {}, deps) };
}

const text = (value) => (typeof value === "string" ? value : null);
const whole = (value) => (Number.isInteger(value) ? value : null);

export async function manageChat(ctx, { formId, sessionId, action, title, pinned, position, rating }, deps = access) {
  requireId(sessionId);
  if (action === "rate" && ![-1, 0, 1].includes(rating)) throw new ApiError("invalid_input", 400, "Send a rating of 1, 0 or -1.");
  return ask(ctx, formId, "ai_manage_session", {
    session_id: sessionId, action: text(action), title: text(title), pinned: pinned === true, position: whole(position), rating: whole(rating),
  }, deps);
}
