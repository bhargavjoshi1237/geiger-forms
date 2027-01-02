import { createHash } from "node:crypto";

import { SCREENS } from "@/lib/ai_builder/sections";
import { THEME_PRESETS } from "@/lib/forms/design-options";
import { DESIGN_FIELDS } from "./design";
import { GROUPS } from "./groups";
import { INSTRUCTIONS } from "./instructions";
import { OUTCOMES_SCHEMA } from "./outcomes";
import { PICTURE_SCHEMA } from "./place_picture";
import { QUESTIONS_SCHEMA, typesText } from "./questions";

// Every tool the assistant has. The server runs the first set; the page runs the ones that need the person or the screen.
// Written for a small, fast model: short, exact, and each says when to use it.

const text = (description, extra = {}) => ({ type: "string", description, ...extra });
const choice = (values, description) => ({ type: "string", enum: values, description });
const listOf = (items, description, extra = {}) => ({ type: "array", items, description, ...extra });
const object = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });

const WHICH_SCREEN = choice(["phone", "computer"], "Which one. The one they have open if left out.");
const PARTS = "top, welcome, ending, panel, page 1, page 2 and so on, or the id of a question";

const JSON_TYPE = { switch: "boolean", number: "number" };
const designProperty = (field) => {
  const description = [field.label, field.hint].filter(Boolean).join(". ");
  if (field.type !== "select") return { type: JSON_TYPE[field.type] || "string", description: field.type === "colour" ? `${description}. Hex such as #0ea5e9, or empty for none` : description };
  // Not every provider takes an empty choice, so an empty value goes by its label.
  return choice(field.options.map((option) => String(option.value) || option.label), description);
};

export const SERVER_TOOLS = [
  {
    name: "read_form",
    description: "Read the form being built: its title, questions with ids and rules, outcomes, changed settings, design and what has to be fixed. Use it before your first edit and whenever a note says the form changed. Give formId to read another form as reference.",
    input_schema: object({
      formId: text("Another form's id from list_forms. Leave out for the form being built."),
      offset: { type: "integer", description: "How many items to skip in a long form, when an answer says there are more." },
    }),
  },
  {
    name: "list_forms",
    description: "List the project's forms, newest first, with their ids. Use it when the person mentions another form.",
    input_schema: object({ search: text("Part of the form's title.", { maxLength: 100 }) }),
  },
  {
    name: "find_settings",
    description: "Find settings and kinds of question by plain words, such as \"close date\", \"upload a file\" or \"button colour\". Gives what each takes and what it is now. Use it before update_settings unless you already know the fields.",
    input_schema: object({ search: text("One topic in a few words.", { maxLength: 100 }) }, ["search"]),
  },
  {
    name: "read_settings",
    description: "Read settings groups in full by id. Use it before rewriting long text such as the ending.",
    input_schema: object({ ids: listOf(choice([...GROUPS.map((group) => group.id), "design", "outcomes"]), "Group ids.", { minItems: 1, maxItems: 6 }) }, ["ids"]),
  },
  {
    name: "read_link",
    description: "Read a public web page as text. Only for a link the person gave you.",
    input_schema: object({ url: text("The full address, exactly as the person gave it.", { maxLength: 500 }) }, ["url"]),
  },
  {
    name: "read_colours",
    description: "Read the main colours of one of the form's pictures, with accents that suit light and dark forms. Use it before choosing colours to match a brand.",
    input_schema: object({ picture: choice(["cover", "logo", "side"], "Which picture. The logo if left out, or the cover when there is none.") }),
  },
  {
    name: "update_basics",
    description: "Change the form's title or the description under it. Send only what changes.",
    input_schema: object({ title: text("Form title.", { maxLength: 200 }), description: text("Text under the title. Empty removes it.", { maxLength: 5000 }) }),
  },
  {
    name: "update_questions",
    description: `Add, change, remove or reorder questions, and the headings, texts, pictures and pages between them. Ones you don't mention stay as they are. Put every edit in one call. page starts a new page. One before the first question only names the first page. Kinds without obvious names: select is one choice, multiselect several, textarea a long answer, checkbox a single tick, statement a full screen message, hidden is filled in from the link. Details per type: ${typesText()}.`,
    input_schema: object(QUESTIONS_SCHEMA),
  },
  {
    name: "update_outcomes",
    description: "Sort responses into named outcomes by their answers, score or quiz result, each with its own priority, status and ending if wanted. The first one that matches counts.",
    input_schema: object(OUTCOMES_SCHEMA),
  },
  {
    name: "update_settings",
    description: `Change one settings group. Send only the fields that change. Fields per group: ${GROUPS.map((group) => `${group.id}: ${group.fields.map((field) => field.key).join(", ")}`).join(". ")}.`,
    input_schema: object({ id: choice(GROUPS.map((group) => group.id), "Which group."), values: { type: "object", description: "Field names and their new values." } }, ["id", "values"]),
  },
  {
    name: "update_design",
    description: "Change how the form looks. Send only what changes. theme sets colours, fonts and shapes at once, and anything sent beside it goes on top.",
    input_schema: object({ theme: choice(THEME_PRESETS.map((preset) => preset.id), "A whole set of colours, fonts and shapes."), ...Object.fromEntries(DESIGN_FIELDS.map((field) => [field.key, designProperty(field)])) }),
  },
  {
    name: "place_picture",
    description: "Put a picture the person attached, or wrote the address of, on the form: as the cover, logo, side panel or background, between the questions, or on a choice. One call for each picture. Anyone with the form can see it, so only use pictures meant for the form, never a screenshot sent to show you something.",
    input_schema: object(PICTURE_SCHEMA, ["place"]),
  },
  {
    name: "save_version",
    description: "Keep the form as it is right now as a version. Only when the person asked for a version. Gives back its number.",
    input_schema: object({ name: text("What they want it called, or a few words that say what it is.", { maxLength: 80 }) }, ["name"]),
  },
];

export const PAGE_TOOLS = [
  {
    name: "ask_options",
    description: "Ask the person one question with 2 to 6 choices. Use it when you need a fact or decision only they have. They can always type their own answer or skip, so never add Other or Skip. Choices are real options from this app or likely answers.",
    input_schema: object(
      {
        question: text("One short question.", { maxLength: 200 }),
        options: listOf(
          object({ label: text("The choice in a few words.", { maxLength: 60 }), detail: text("What it means, if the label isn't enough.", { maxLength: 120 }), colour: text("Hex colour shown beside the choice. Only when the choice is a colour."), recommended: { type: "boolean", description: "True for at most one." } }, ["label"]),
          "The choices.",
          { minItems: 2, maxItems: 6 },
        ),
        multiple: { type: "boolean", description: "True when several can be right." },
      },
      ["question", "options"],
    ),
  },
  {
    name: "open_screen",
    description: "Open an editor screen for the person, and tell them in your reply what to do there. Use it for things you can't change yourself, such as notifications, or when they want to edit by hand.",
    input_schema: object({ section: choice(SCREENS.map((screen) => screen.key), "Which screen.") }, ["section"]),
  },
  {
    name: "show_section",
    description: "Turn the preview to a part of the form, so the person sees what you changed.",
    input_schema: object({ part: text(`Which part: ${PARTS}.`, { maxLength: 100 }) }, ["part"]),
  },
  {
    name: "look_at_page",
    description: "Measure the form in the preview: exact sizes, how many lines each text takes, and what is cut off or uneven. Use it before you change how something looks, and again afterwards to check.",
    input_schema: object({ screen: WHICH_SCREEN, part: text(`Which part to look at closely: ${PARTS}. The top if left out.`, { maxLength: 100 }) }),
  },
  {
    name: "take_pictures",
    description: "Take pictures of parts of the form in the preview and see them yourself, just as people who fill it in do. Use it to judge colours, photos, spacing and balance, which look_at_page can't tell you. Ask for every part you need in one call. You get 5 pictures for each message from the person.",
    input_schema: object({ screen: WHICH_SCREEN, parts: listOf({ type: "string" }, `Which parts, one picture each: ${PARTS}.`, { minItems: 1, maxItems: 5 }) }, ["parts"]),
  },
  {
    name: "offer_version",
    description: "Offer to keep the form as it is now as a version the person can go back to. Use it before a big change, such as a new look or many edits at once, and when they want to try something out. They save it with one click. If they asked for a version themselves, use save_version.",
    input_schema: object({ name: text("What to call it, in a few words.", { maxLength: 80 }), reason: text("Why now, in one short sentence.", { maxLength: 160 }) }, ["name", "reason"]),
  },
  {
    name: "offer_publish",
    description: "Show the publish checklist and button. Use it once the form has its questions and nothing left to fix, or when the person asks to publish. Only the person can publish.",
    input_schema: object({}),
  },
];

export const TOOLS = [...SERVER_TOOLS, ...PAGE_TOOLS];

// Changes whenever the instructions or a tool change, so an old conversation isn't continued with new rules.
export const VERSION = createHash("sha256").update(INSTRUCTIONS).update(JSON.stringify(TOOLS)).digest("hex").slice(0, 12);
