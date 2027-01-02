import { LOCALES } from "@/lib/forms/i18n";

// The form's settings the assistant can change, in groups. `at` is where a field lives in the stored settings.

const field = (key, at, label, type = "text", more = {}) => ({ key, at: at.split("."), label, type, ...more });

const FILLED_IN = "A question's exact name in curly brackets, such as {City}, is filled in with its answer. So are {first name} and {last name} from a full name question, {score} and {outcome}";

export const GROUPS = [
  {
    id: "form.welcome", title: "Welcome screen", section: "welcome", words: "start intro introduction opening first screen landing",
    description: "A screen before the first question.",
    fields: [
      field("enabled", "welcome.enabled", "Welcome screen", "switch"),
      field("title", "welcome.title", "Title", "text", { hint: "The form's title if empty" }),
      field("body", "welcome.body", "Text", "textarea"),
      field("button", "welcome.buttonLabel", "Button text", "text", { most: 60 }),
    ],
  },
  {
    id: "form.ending", title: "Ending", section: "ending", words: "thank you thanks end finish done confirmation message redirect after submit submitted last screen",
    description: "What people see after they submit. An outcome can have its own ending, see update_outcomes.",
    fields: [
      field("type", "thankYouType", "After submitting", "select", { options: [{ value: "message", label: "Show a message" }, { value: "redirect", label: "Go to another page" }] }),
      field("title", "thankYouTitle", "Title", "text", { hint: FILLED_IN }),
      field("text", "thankYouText", "Text", "textarea", { hint: FILLED_IN }),
      field("url", "thankYouUrl", "Page to go to", "url", { hint: "Only used when type is redirect" }),
      field("show_score", "showScore", "Show their score", "switch"),
      field("submit_another", "submitAnother", "Offer to fill it in again", "switch"),
    ],
  },
  {
    id: "form.schedule", title: "Schedule and limit", section: "schedule", words: "open close closing opening deadline date until limit cap maximum responses closed end",
    description: "When the form takes responses, and how many.",
    fields: [
      field("opens", "openDate", "Opens", "date"),
      field("closes", "closeDate", "Closes", "date"),
      field("limit", "responseLimit", "Most responses", "number", { min: 1, max: 1000000, empty: "", none: "no limit" }),
      field("show_limit", "showResponseLimit", "Show how many are left", "switch"),
      field("closed_message", "closedMessage", "Message once it's closed", "textarea", { most: 1000 }),
    ],
  },
  {
    id: "form.filling", title: "Filling it in", section: "schedule", words: "save resume continue later draft progress language translate locale",
    description: "How filling in the form works.",
    fields: [
      field("language", "locale", "Language of buttons and messages", "select", { options: LOCALES.map(({ value, label }) => ({ value, label })), hint: "The questions themselves stay in the words you give them" }),
      field("save_resume", "saveResume", "Let people save and finish later", "switch"),
    ],
  },
  {
    id: "form.scoring", title: "Scoring", section: "scoring", words: "score points lead priority qualify rank high medium low",
    description: "Adds up the points of the chosen options and the calculated fields, and sets a response's priority.",
    fields: [
      field("enabled", "scoringEnabled", "Scoring", "switch"),
      field("high_from", "highThreshold", "High priority from", "number", { whole: false, min: 0, max: 1000000 }),
      field("medium_from", "mediumThreshold", "Medium priority from", "number", { whole: false, min: 0, max: 1000000 }),
    ],
  },
  {
    id: "form.quiz", title: "Quiz", section: "scoring", words: "quiz test exam grade graded correct right answer pass mark",
    description: "Grades answers against the right ones set on the questions.",
    fields: [field("enabled", "quiz.enabled", "Quiz", "switch"), field("pass_mark", "quiz.passMark", "Pass mark in percent", "number", { min: 0, max: 100 })],
  },
];

export const findGroup = (id) => GROUPS.find((group) => group.id === id);
export const readField = (settings, { at }) => at.reduce((value, key) => value?.[key], settings);
