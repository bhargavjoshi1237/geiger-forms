"use client";

import { createNotifier } from "@geiger/notify";
import { createClient } from "@/lib/supabase/client";
import { FORMS_NOTIFICATION_TYPES } from "./types";

let notifier = null;

// Sends as the signed-in user, so notify.send's org-membership checks apply.
function sessionNotifier() {
  if (!notifier) notifier = createNotifier(createClient(), { app: "forms", types: FORMS_NOTIFICATION_TYPES });
  return notifier;
}

async function projectName(projectId) {
  const { data, error } = await createClient().from("projects").select("name").eq("id", projectId).maybeSingle();
  if (error) console.error("[notifications.project]", error.message);
  return data?.name;
}

// Fire-and-forget: failures are logged and never block the screen. Skips self-notices.
async function notifyMember(type, { userId, actorId, projectId, ...data }) {
  if (!userId || userId === actorId) return;
  try {
    await sessionNotifier().notifyUser(userId, type, {
      projectId,
      data: { projectId, projectName: await projectName(projectId), ...data },
    });
  } catch (e) {
    console.error(`[notifications.${type}]`, e);
  }
}

export function notifyTeamRoleChanged({ userId, actorId, projectId, role }) {
  notifyMember("team.role_changed", { userId, actorId, projectId, role });
}

export function notifyTeamRemoved({ userId, actorId, projectId }) {
  notifyMember("team.removed", { userId, actorId, projectId });
}
