// The editor sections the builder can open, and the part of the form each one changes. `where` says how: in a small window over the preview, or in the workspace in a new tab.

export const SCREENS = [
  { key: "basics", label: "Title and description", part: "top", where: "window" },
  { key: "questions", label: "Questions", where: "window" },
  { key: "welcome", label: "Welcome screen", part: "welcome", where: "window" },
  { key: "ending", label: "Ending", part: "ending", where: "window" },
  { key: "outcomes", label: "Outcomes", part: "ending", where: "window" },
  { key: "scoring", label: "Scoring and quiz", where: "window" },
  { key: "schedule", label: "Schedule and limits", where: "window" },
  { key: "design", label: "Design", part: "top", where: "window" },
  { key: "versions", label: "Versions", where: "window" },
  { key: "details", label: "Folder and tags", where: "workspace" },
  { key: "access", label: "Access & Sharing", where: "workspace" },
  { key: "share", label: "Share & Send", where: "workspace" },
  { key: "embed", label: "Embed", where: "workspace" },
  { key: "notifications", label: "Notifications", where: "workspace" },
  { key: "gateways", label: "Payments", where: "workspace" },
  { key: "coupons", label: "Coupons", where: "workspace" },
  { key: "submission", label: "Submission Rules", where: "workspace" },
  { key: "localization", label: "Localization", where: "workspace" },
  { key: "approvals", label: "Approvals", where: "workspace" },
  { key: "automations", label: "Automations", where: "workspace" },
  { key: "documents", label: "Document Template", where: "workspace" },
  { key: "security", label: "Security & Compliance", where: "workspace" },
  { key: "integrations", label: "Integrations", where: "workspace" },
  { key: "suite-records", label: "Suite Records", where: "workspace" },
];

const BY_KEY = new Map(SCREENS.map((screen) => [screen.key, screen]));

export const findScreen = (key) => BY_KEY.get(key) || null;

// Parts of the form by name: top, welcome, ending, panel, page 2, or the id of a question.
const FIXED = { top: "Top of the form", welcome: "Welcome screen", ending: "Ending", panel: "Side panel" };
const EDITORS = { top: "basics", welcome: "welcome", ending: "ending", panel: "design" };
const PAGE = /^page (\d+)$/i;

export const pageNumber = (part) => Number(PAGE.exec(String(part ?? "").trim())?.[1]) || null;
export const isFixedPart = (part) => Object.hasOwn(FIXED, part);

const short = (text, most = 40) => {
  const line = String(text ?? "").replace(/\s+/g, " ").trim();
  return line.length > most ? `${line.slice(0, most - 1).trimEnd()}…` : line;
};

// What a part is called for the person. Empty when the form has no such part.
export function partLabel(part, fields = []) {
  if (isFixedPart(part)) return FIXED[part];
  if (pageNumber(part)) return `Page ${pageNumber(part)}`;
  const field = fields.find((item) => item.id === part);
  return field ? short(field.label || field.title || field.hint) || "Question" : "";
}

// Where a saved change shows on the form. A change to questions shows at the first one it names that is still there.
export function partOfChange({ section, details = [] }, fields = []) {
  const { part } = findScreen(section) || {};
  if (part || section !== "questions") return part || null;
  const named = details.flatMap((text) => /"(.+?)"/.exec(text)?.[1].replace(/…$/, "") || []);
  for (const name of named) {
    const field = fields.find((item) => [item.label, item.title, item.hint].some((words) => short(words, 200).startsWith(name)));
    if (field) return field.id;
  }
  return null;
}

// Anything that isn't one of the fixed parts holds questions.
export const editorFor = (part) => EDITORS[part] || "questions";
