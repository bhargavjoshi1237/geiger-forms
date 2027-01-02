import { defineNotificationTypes } from "@geiger/notify";

// Where this app is mounted on the shared geiger.studio origin. Always present, even from local dev: every environment writes to one database.
export const APP_MOUNT = "/forms";

const isHigh = (d) => d.priority === "High";

// Every notification Forms sends, declared once; send by key via ./client.js or ./server.js (which adds the form links).
export const FORMS_NOTIFICATION_TYPES = defineNotificationTypes({
  "response.created": {
    category: "update",
    icon: "FileText",
    tone: (d) => (isHigh(d) ? "danger" : "info"),
    // Low skips the chime, so a busy form stays quiet.
    priority: (d) => (isHigh(d) ? "high" : "low"),
    title: (d) => `${d.respondent || "Someone"} submitted ${d.formTitle}`,
    body: (d) => (isHigh(d) ? "High-priority response" : undefined),
    groupKey: (d) => `form:${d.formId}:responses`,
    dedupeKey: (d) => `response:${d.responseId}`,
  },
  "response.assigned": {
    category: "assignment",
    icon: "UserPlus",
    tone: "info",
    title: (d) => `${d.actorName} assigned you ${d.count === 1 ? "a response" : `${d.count} responses`}`,
    body: (d) => [d.respondent, d.formTitle].filter(Boolean).join(" · "),
  },
  "response.mentioned": {
    category: "mention",
    icon: "AtSign",
    tone: "info",
    title: (d) => `${d.actorName} mentioned you on ${d.formTitle}`,
    body: (d) => d.excerpt,
  },
  "webhook.failed": {
    category: "alert",
    icon: "Webhook",
    tone: "danger",
    priority: "high",
    title: (d) => `Webhook failing: ${d.formTitle}`,
    body: (d) => d.reason,
  },
  "team.role_changed": {
    category: "update",
    icon: "ShieldCheck",
    tone: "info",
    title: (d) => `Your role in ${d.projectName || "a Forms workspace"} is now ${d.role}`,
    url: (d) => `${APP_MOUNT}/project/${d.projectId}`,
  },
  "team.removed": {
    category: "security",
    icon: "UserMinus",
    tone: "warning",
    title: (d) => `You were removed from ${d.projectName || "a Forms workspace"}`,
    body: "You no longer have access to its forms.",
  },
});
