import { collectWarnings, offeredMetrics } from "@/components/forms/builder/doc-checks";
import { OUTCOME_METRICS } from "@/lib/forms/logic";
import { RESPONSE_PRIORITIES, makeFieldId, normalizeEnding, normalizeSettings } from "@/lib/forms/schema";
import { diffList, same } from "./edits";
import { fieldsOf } from "./questions";
import { refuse } from "./refuse";
import { buildRules, rulesSchema, rulesText } from "./rules";
import { clip, webAddress } from "./values";

// Named outcomes: rules that sort a response, and can give it its own ending.

const PATH = ["settings", "branches"];
const MOST = 30;
// The statuses that only an approval or a payment should set are left to the person.
const STATUSES = ["Complete", "Needs review", "Pending"];
const METRICS = { score: "__score", quiz: "__quiz" };

const text = (description, more) => ({ type: "string", description, ...more });
const OUTCOME = {
  name: text("What it's called, such as Good fit.", { maxLength: 120 }),
  when: rulesSchema("When a response gets it. question can also be score, or quiz for the quiz result in percent."),
  priority: { type: "string", enum: [...RESPONSE_PRIORITIES, "none"], description: "Sets the response's priority. None leaves it to the score." },
  status: { type: "string", enum: [...STATUSES, "none"], description: "Sets the response's status." },
  ending: {
    type: "object",
    description: "Its own ending instead of form.ending. Empty texts fall back to that one.",
    properties: {
      enabled: { type: "boolean", description: "False goes back to the usual ending." },
      title: text("Title.", { maxLength: 300 }),
      text: text("Text.", { maxLength: 5000 }),
      button: text("Button text.", { maxLength: 60 }),
      button_url: text("Where the button goes, a full web address."),
      redirect_url: text("Sends people straight to this page instead."),
    },
    additionalProperties: false,
  },
};
const item = (properties, required) => ({ type: "object", properties, required, additionalProperties: false });

export const OUTCOMES_SCHEMA = {
  enabled: { type: "boolean", description: "Turns all outcomes on or off. Adding one turns them on." },
  add: { type: "array", maxItems: MOST, description: "New ones, in the order they are checked.", items: item(OUTCOME, ["name", "when"]) },
  change: { type: "array", maxItems: MOST, description: "The id plus only what changes.", items: item({ id: text("Its id."), ...OUTCOME }, ["id"]) },
  remove: { type: "array", items: { type: "string" }, maxItems: 100, description: "Ids to take away." },
  order: { type: "array", items: { type: "string" }, maxItems: 100, description: "Ids in the order to check them. The first match wins." },
};

const ENDING = { enabled: "enabled", title: "title", text: "text", button: "buttonLabel", button_url: "buttonUrl", redirect_url: "redirectUrl" };

function withEnding(branch, input) {
  const ending = normalizeEnding(branch.ending);
  for (const [key, value] of Object.entries(input)) ending[ENDING[key]] = key.endsWith("_url") ? webAddress(key, value) : typeof value === "string" ? value.trim() : value;
  if (!("enabled" in input)) ending.enabled = true;
  if (ending.enabled && Boolean(ending.buttonLabel) !== Boolean(ending.buttonUrl)) throw refuse("A button needs both button and button_url. If the person hasn't given the address, ask them.");
  return ending;
}

function merge(base, { when, name, priority, status, ending }, place) {
  const next = { ...base };
  if (name !== undefined) {
    if (!name.trim()) throw refuse("An outcome needs a name.");
    next.name = name.trim();
  }
  if (when) {
    if (!when.rules.length) throw refuse("An outcome needs at least one rule, or it never matches.");
    Object.assign(next, buildRules(when, { ...place, refs: new Map(Object.entries(METRICS)), about: `The outcome "${next.name}"` }));
  }
  if (priority) next.priority = priority === "none" ? undefined : priority;
  if (status) next.status = status === "none" ? undefined : status;
  if (ending) next.ending = withEnding(base, ending);
  return next;
}

const metricsNow = (settings) => offeredMetrics(settings).map((metric) => ({ ...metric, label: metric.title }));
export const outcomeText = (branch, fields) =>
  [
    `"${clip(branch.name, 60)}" when ${rulesText(branch.conditions, branch.conditionLogic, fields, OUTCOME_METRICS) || "nothing, so it never matches"}`,
    branch.priority && `priority ${branch.priority}`,
    branch.status && `status ${branch.status}`,
    branch.ending?.enabled && `own ending${branch.ending.redirectUrl ? ` that goes to ${clip(branch.ending.redirectUrl, 80)}` : branch.ending.title ? ` "${clip(branch.ending.title, 60)}"` : ""}`,
  ].filter(Boolean).join(", ");

// Score and quiz only mean something once their own settings are on.
const METRIC_OFF = { score: "Scoring is off, so there is no score to check. Turn it on first with update_settings, id form.scoring, and give choices points.", quiz: "The quiz is off, so there is no result to check. Turn it on first with update_settings, id form.quiz, and set right answers." };
function requireMetrics(inputs, metrics) {
  for (const { question } of inputs.flatMap((input) => input.when?.rules || [])) {
    if (Object.hasOwn(METRICS, question) && !metrics.some((metric) => metric.id === METRICS[question])) throw refuse(METRIC_OFF[question]);
  }
}

export function planOutcomes(row, { enabled, add = [], change = [], remove = [], order = [] }) {
  if (enabled === undefined && !add.length && !change.length && !remove.length && !order.length) throw refuse("Send at least one of enabled, add, change, remove or order.");
  const settings = normalizeSettings(row.settings);
  const before = settings.branches;
  const place = { fields: fieldsOf(row), metrics: metricsNow(settings) };
  requireMetrics([...add, ...change], place.metrics);
  const find = (id) => {
    const branch = before.find((other) => other.id === id);
    if (!branch) throw refuse(`There is no outcome "${clip(id, 60)}". ${before.length ? `There are: ${before.map((other) => `${other.id} (${clip(other.name, 40)})`).join(", ")}.` : "There are none yet."}`);
    return branch;
  };
  const gone = new Set(remove.map((id) => find(id).id));
  let after = before.filter((branch) => !gone.has(branch.id));
  for (const { id, ...input } of change) {
    find(id);
    if (gone.has(id)) throw refuse(`"${id}" can't be changed and removed in one call.`);
    if (!Object.keys(input).length) throw refuse(`Say what to change on "${id}".`);
    after = after.map((branch) => (branch.id === id ? merge(branch, input, place) : branch));
  }
  const added = add.map((input) => merge({ id: makeFieldId("branch"), name: "", outcome: "", conditionLogic: "all", conditions: [] }, input, place));
  after = [...after, ...added];
  if (after.length > MOST) throw refuse(`A form can have at most ${MOST} outcomes.`);
  if (order.length) {
    const first = [...new Set(order)].map((id) => find(id).id);
    after = [...first.map((id) => after.find((branch) => branch.id === id)).filter(Boolean), ...after.filter((branch) => !first.includes(branch.id))];
  }
  const on = enabled ?? (add.length ? true : settings.branchingEnabled);

  const lines = [
    ...before.filter((branch) => gone.has(branch.id)).map((branch) => ({ text: `Removed "${clip(branch.name, 60)}"` })),
    ...after.filter((branch) => before.some((old) => old.id === branch.id && !same(old, branch))).map((branch) => ({ text: outcomeText(branch, place.fields) })),
    ...added.map((branch) => ({ text: `Added ${outcomeText(branch, place.fields)}`, id: branch.id })),
    ...(on !== settings.branchingEnabled ? [{ text: `Outcomes: ${on ? "on" : "off"}` }] : []),
  ];
  if (order.length && !lines.length) lines.push({ text: `New order: ${after.map((branch) => clip(branch.name, 30)).join(", ")}` });
  const problems = (list, enabledNow) => collectWarnings({ fields: place.fields, settings: { ...settings, branches: list, branchingEnabled: enabledNow } }).map((warning) => warning.message);
  const old = problems(before, settings.branchingEnabled);
  const notes = problems(after, on).filter((message) => !old.includes(message));
  if (!on && after.length) notes.push("Outcomes are off, so none of them count now.");
  const edits = [...diffList(PATH, row.settings?.branches, after), ...(on !== settings.branchingEnabled ? [{ path: ["settings", "branchingEnabled"], value: on }] : [])];
  return { target: "outcomes", title: "Outcomes", section: "outcomes", lines, notes, edits };
}
