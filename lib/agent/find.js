import { SCREENS } from "@/lib/ai_builder/sections";
import { FIELD_TYPES } from "@/lib/forms/field-types";
import { normalizeSettings } from "@/lib/forms/schema";
import { designOptions, designText } from "./design";
import { detailsText } from "./details";
import { cutText } from "./form_text";
import { GROUPS } from "./groups";
import { OUTCOMES_SCHEMA, outcomeText } from "./outcomes";
import { fieldsOf } from "./questions";
import { groupOrRefuse, groupText } from "./settings";

// Finds the settings behind plain words, so the assistant never needs the whole catalog at once.

const MOST = 3;
const DESIGN_WORDS = "design look style theme layout colour color accent font background dark light corner button progress bar palette cover logo split panel side picture image glow gradient conversational classic one question at a time branding badge";
const OUTCOME_WORDS = "outcome branch result ending segment route qualify bucket personality priority";
const TYPE_WORDS = {
  select: "single choice radio pick one", multiselect: "checkbox several tick many", dropdown: "list select", textarea: "long paragraph comment", file: "upload attachment resume cv document", signature: "sign autograph",
  booking: "appointment calendar slot meeting schedule time", product: "price sell shop order item", total: "sum order price", calculated: "formula math sum compute score", repeater: "repeat group several people members row", matrix: "grid table likert",
  nps: "recommend promoter", rating: "star", opinion: "emoji smiley satisfaction", scale: "slider linear number range", hidden: "utm url source tracking parameter", consent: "agree terms privacy gdpr policy", statement: "message screen info",
  page: "step multi break section", video: "youtube vimeo", image: "picture photo", ranking: "order sort priority", picture: "image choice", multipicture: "image choice several", daterange: "stay from to", phone: "mobile number telephone",
};
// What the person changes by hand, on the screen named by its key.
const BY_HAND = {
  access: "access password private login sign restrict captcha spam duplicate once invite who respond",
  notifications: "email notification notify alert confirmation autoresponder follow-up reminder",
  gateways: "payment stripe paypal charge pay checkout currency subscription card",
  coupons: "coupon discount promo code",
  share: "share link qr invite send signed",
  embed: "embed iframe website popup widget",
  submission: "attestation delegate duplicate edit window review offline submission rule",
  localization: "translation translate multilingual language locales",
  approvals: "approval approve reviewer",
  automations: "automation rule trigger workflow",
  documents: "pdf print document template",
  security: "security hipaa compliance retention encryption audit log sensitive",
  integrations: "webhook slack integration zapier api flow",
  "suite-records": "contact crm record events",
  details: "folder tag category",
  versions: "version history restore back",
};

const STOP = new Set(["the", "a", "an", "to", "for", "of", "and", "or", "on", "in", "my", "form", "setting", "settings", "change", "set", "add", "make", "how", "are", "is", "question", "questions"]);
const stem = (word) => (word.length > 3 ? word.replace(/(ing|es|s)$/, "") : word);
const wordsOf = (text) => String(text || "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter((word) => word && !STOP.has(word)).map(stem);

const begins = (a, b) => b.length > 3 && a.startsWith(b);
const has = (words, wanted) => words.some((word) => word === wanted || begins(word, wanted) || begins(wanted, word));

// A word in a name or its everyday words counts for more than one in a field.
const score = (wanted, strong, weak = []) => wanted.reduce((sum, word) => sum + (has(strong, word) ? 3 : has(weak, word) ? 1 : 0), 0);

export function outcomesText(row) {
  const settings = normalizeSettings(row.settings);
  const fields = fieldsOf(row);
  return [
    "Outcomes: named results a response gets by its answers or score, each with its own priority, status and ending if wanted. Changed with update_outcomes.",
    `  enabled: ${settings.branchingEnabled ? "on" : "off"}. ${OUTCOMES_SCHEMA.add.items.properties.when.description}`,
    ...(settings.branches.length ? settings.branches.map((branch) => `  [${branch.id}] ${outcomeText(branch, fields)}`) : ["  There are none yet."]),
  ].join("\n");
}

const typeText = (type) => `${type}: ${FIELD_TYPES[type].label}, a kind of question. Added with update_questions.${detailsText(type) ? ` Its details: ${detailsText(type)}.` : ""}`;

const INDEX = [
  ...GROUPS.map((group) => ({ id: group.id, strong: wordsOf(`${group.title} ${group.words}`), weak: wordsOf(`${group.description} ${group.fields.map((field) => `${field.key} ${field.label}`).join(" ")}`), text: (row) => groupText(group, row, { max: 120 }) })),
  { id: "design", strong: wordsOf(DESIGN_WORDS), text: (row) => `${designOptions()}\n  Now: ${designText(row)}` },
  { id: "outcomes", strong: wordsOf(OUTCOME_WORDS), text: outcomesText },
  ...Object.keys(FIELD_TYPES).map((type) => ({ id: type, strong: wordsOf(`${type} ${FIELD_TYPES[type].label} ${TYPE_WORDS[type] || ""}`), text: () => typeText(type) })),
];
const HAND = SCREENS.filter((screen) => BY_HAND[screen.key]).map((screen) => ({ screen, strong: wordsOf(`${screen.label} ${BY_HAND[screen.key]}`) }));

export function findSettings(row, search) {
  const wanted = [...new Set(wordsOf(search))];
  const found = INDEX.map((entry) => ({ ...entry, points: score(wanted, entry.strong, entry.weak) })).filter((entry) => entry.points).sort((a, b) => b.points - a.points);
  const best = found[0]?.points || 0;
  const shown = found.filter((entry) => entry.points >= Math.max(1, best / 2)).slice(0, MOST);
  const byHand = HAND.map((entry) => ({ ...entry, points: score(wanted, entry.strong) })).filter((entry) => entry.points >= Math.max(3, best)).sort((a, b) => b.points - a.points).slice(0, 2);
  const parts = [...shown.map((entry) => entry.text(row)), ...byHand.map(({ screen }) => `${screen.label}: only the person can change this. Use open_screen with section "${screen.key}".`)];
  const others = found.filter((entry) => !shown.includes(entry)).slice(0, 8).map((entry) => entry.id);
  if (others.length && parts.length) parts.push(`Also related: ${others.join(", ")}.`);
  if (!parts.length) parts.push(`Nothing matches "${search}". The groups are: ${GROUPS.map((group) => `${group.id} (${group.title})`).join(", ")}, design, outcomes. The kinds of question are: ${Object.keys(FIELD_TYPES).join(", ")}.`);
  return cutText(parts.join("\n\n"));
}

const WHOLE = { design: (row) => `${designOptions()}\n  Now: ${designText(row)}`, outcomes: outcomesText };

export function readSettings(row, ids) {
  const max = Math.floor(9000 / ids.length);
  return cutText([...new Set(ids)].map((id) => WHOLE[id]?.(row) ?? groupText(groupOrRefuse(id), row, { max, whole: true })).join("\n\n"), "The rest didn't fit. Ask for fewer groups.");
}
