import "server-only";
import { createServerNotifier } from "@geiger/notify/server";
import { adminClient, formsAdmin } from "@/lib/server/supabase-admin";
import { respondentLabel } from "@/lib/server/forms";
import { workspaceUrl } from "@/lib/server/http";
import { APP_MOUNT, FORMS_NOTIFICATION_TYPES } from "./types";

const EXCERPT = 140;

function excerpt(text) {
  const line = String(text ?? "").replace(/\s+/g, " ").trim();
  return line.length > EXCERPT ? `${line.slice(0, EXCERPT - 1).trimEnd()}…` : line;
}

// Service role: submissions, automations and API calls run without a member's session. Failures are logged and never thrown.
async function notifyAbout(form, userIds, type, { responseId, section, actor, data }) {
  const admin = adminClient();
  const recipients = [...new Set(userIds)].filter(Boolean);
  if (!admin || !recipients.length) return null;
  try {
    const notifier = createServerNotifier({ supabase: admin, app: "forms", types: FORMS_NOTIFICATION_TYPES });
    return await notifier.notifyUsers(recipients, type, {
      projectId: form.projectId ?? undefined,
      url: workspaceUrl(APP_MOUNT, form, responseId, section),
      actorId: actor?.id ?? undefined,
      actor: actor ? { name: actor.name } : undefined,
      data: { formId: form.id, formTitle: form.title, responseId, actorName: actor?.name, ...data },
    });
  } catch (e) {
    console.error(`[notifications.${type}]`, e?.message || e);
    return null;
  }
}

async function activeMemberIds(projectId) {
  if (!projectId) return [];
  const { data, error } = await formsAdmin()
    .from("role_grants")
    .select("user_id")
    .eq("project_id", projectId)
    .eq("status", "active")
    .is("deleted_at", null)
    .limit(200);
  if (error) console.error("[notifications.members]", error.message);
  return (data || []).map((g) => g.user_id);
}

// Tells the form's owner and its project's active members about a new response.
export async function notifyNewResponse({ form, row }) {
  if (!adminClient()) return null;
  return notifyAbout(form, [form.createdBy, ...(await activeMemberIds(form.projectId))], "response.created", {
    responseId: row.id,
    data: { respondent: respondentLabel(row, form, null), priority: row.priority },
  });
}

// Tells a member they were just assigned responses on one form (never for self-assignment).
export async function notifyAssignment({ form, rows, assigneeId, actor }) {
  if (!assigneeId || assigneeId === actor.id || !rows.length) return null;
  const single = rows.length === 1 ? rows[0] : null;
  return notifyAbout(form, [assigneeId], "response.assigned", {
    responseId: single?.id,
    actor,
    data: { count: rows.length, respondent: single ? respondentLabel(single, form, null) : null },
  });
}

// Tells the members @mentioned in a response comment (the author is skipped).
export async function notifyMentions({ form, row, comment, actor }) {
  return notifyAbout(form, (comment.mentions || []).filter((id) => id !== actor.id), "response.mentioned", {
    responseId: row.id,
    actor,
    data: { excerpt: excerpt(comment.body) },
  });
}

// Tells the form's owner alone that a webhook delivery failed for good.
export async function notifyWebhookFailed({ form, deliveryId, reason }) {
  return notifyAbout(form, [form.createdBy], "webhook.failed", { section: "integrations", data: { deliveryId, reason } });
}
