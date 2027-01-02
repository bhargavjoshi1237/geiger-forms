import { findScreen, partLabel } from "./sections";

// What each tool call is called in the chat: while it runs, and once it has.

const quote = (value) => (typeof value === "string" && value.trim() ? value.trim() : "");
const host = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "the link";
  }
};

const GROUPS = { "form.welcome": "the welcome screen", "form.ending": "the ending", "form.schedule": "the schedule", "form.filling": "how it's filled in", "form.scoring": "scoring", "form.quiz": "the quiz", design: "the design", outcomes: "the outcomes" };
const group = (id) => GROUPS[id] || "settings";

function questions(input) {
  const counts = ["add", "change", "remove"].map((key) => (Array.isArray(input[key]) ? input[key].length : 0));
  const [only] = counts.filter(Boolean);
  const used = counts.filter(Boolean).length;
  if (!used) return input.order ? ["Reordering questions", "Reordered questions"] : ["Updating questions", "Updated questions"];
  if (used > 1) return ["Updating questions", "Updated questions"];
  const what = `${only} ${only === 1 ? "question" : "questions"}`;
  if (counts[0]) return [`Adding ${what}`, `Added ${what}`];
  return counts[1] ? [`Changing ${what}`, `Changed ${what}`] : [`Removing ${what}`, `Removed ${what}`];
}

// Where a part is known by name, and "a question" where only its id is.
const part = (name) => {
  const label = partLabel(name);
  return label ? `the ${label.charAt(0).toLowerCase()}${label.slice(1)}`.replace("the page ", "page ") : name ? "a question" : "the form";
};

const LABELS = {
  list_forms: (input) => (quote(input.search) ? [`Looking for "${quote(input.search)}" in your forms`, `Looked for "${quote(input.search)}" in your forms`] : ["Looking through your forms", "Looked through your forms"]),
  read_form: (input) => (input.formId ? ["Opening your other form", "Opened your other form"] : ["Looking over your form", "Looked over your form"]),
  find_settings: (input) => (quote(input.search) ? [`Looking for "${quote(input.search)}" in the settings`, `Looked for "${quote(input.search)}" in the settings`] : ["Finding the right setting", "Found the right setting"]),
  read_settings: (input) => {
    const names = (Array.isArray(input.ids) ? input.ids : []).slice(0, 3).map(group).join(", ") || "settings";
    return [`Checking ${names}`, `Checked ${names}`];
  },
  read_link: (input) => [`Reading ${host(input.url)}`, `Read ${host(input.url)}`],
  read_colours: (input) => {
    const where = { cover: "your cover", side: "your side picture" }[input.picture] || "your logo";
    return [`Picking colours from ${where}`, `Picked colours from ${where}`];
  },
  update_basics: (input) => {
    const names = ["title", "description"].filter((key) => key in input).join(" and ") || "title";
    return [`Setting the ${names}`, `Set the ${names}`];
  },
  update_questions: questions,
  update_outcomes: () => ["Setting up outcomes", "Set up outcomes"],
  update_settings: (input) => [`Changing ${group(input.id)}`, `Changed ${group(input.id)}`],
  update_design: () => ["Changing the design", "Changed the design"],
  place_picture: (input) => {
    const where = { cover: "as the cover", logo: "as the logo", side: "in the side panel", background: "behind the form", form: "between the questions", choice: "on a choice" }[input.place] || "on the form";
    return [`Putting your picture ${where}`, `Put your picture ${where}`];
  },
  ask_options: () => ["Asking you", "Asked you"],
  open_screen: (input) => {
    const label = findScreen(input.section)?.label || "a section";
    return [`Opening ${label}`, `Opened ${label}`];
  },
  show_section: (input) => [`Showing ${part(input.part)}`, `Showed ${part(input.part)}`],
  look_at_page: () => ["Looking at the form", "Looked at the form"],
  take_pictures: (input) => {
    const names = [input.parts ?? []].flat();
    return names.length === 1 ? [`Taking a picture of ${part(names[0])}`, `Took a picture of ${part(names[0])}`] : ["Taking pictures of the form", "Took pictures of the form"];
  },
  save_version: () => ["Saving a version", "Saved a version"],
  offer_version: () => ["Offering to save a version", "Offered to save a version"],
  offer_publish: () => ["Getting the publish checklist", "Ready for your final check"],
};

export function stepLabel(name, input, done) {
  const safe = input && typeof input === "object" ? input : {};
  const pair = LABELS[name]?.(safe) ?? ["Working on it", "Done"];
  return pair[done ? 1 : 0];
}

export const endLabel = (name, input, failed) => (failed ? `${stepLabel(name, input, false)} didn't work` : stepLabel(name, input, true));

// What a finished step found, when that says more than its name.
export function stepNote(name, content, failed) {
  if (name !== "read_colours" || failed) return undefined;
  const names = [...String(content).split("\n")[0].matchAll(/\(([^,()]+), \d+%\)/g)].map((match) => match[1]);
  const text = [...new Set(names)].slice(0, 4).join(", ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : undefined;
}

// One line for a run of steps that has ended: a single step by its name, several by how many.
export function stepsTitle(steps) {
  const text = steps.length === 1 ? steps[0].label : `${steps.length} steps`;
  if (steps.at(-1).state === "stopped") return `${text}, stopped`;
  const failed = steps.filter((step) => step.state === "failed").length;
  return failed && steps.length > 1 ? `${text}, ${failed} ${failed === 1 ? "problem" : "problems"}` : text;
}

// Under a second isn't worth a number.
export function timeText(ms) {
  const seconds = Math.floor((ms || 0) / 1000);
  if (seconds < 1) return "";
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

// Shown before the model has finished writing the call, when its input isn't known yet.
export const startingLabel = (name) => (name?.startsWith("update_") ? "Preparing a change" : stepLabel(name, {}, false));
