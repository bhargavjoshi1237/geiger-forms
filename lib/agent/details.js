import { AUTOFILL_OPTIONS, FIELD_TYPES } from "@/lib/forms/field-types";
import { DIAL_CODES } from "@/lib/forms/phone";
import { takes } from "./values";

// What only some kinds of question have. `in` is the part of a question it is stored in, under the name `as`.

const option = (value, label = value) => ({ value, label });
const config = (key, as, label, more = {}) => ({ key, as, label, in: "config", type: "text", ...more });
const rule = (key, as, label, more = {}) => ({ key, as, label, in: "validation", type: "number", empty: "", ...more });

const LENGTHS = [rule("min_length", "minLength", "Fewest characters", { min: 1, max: 10000 }), rule("max_length", "maxLength", "Most characters", { min: 1, max: 10000 })];
const SELECTED = [rule("min_choices", "minSelect", "Fewest choices", { min: 1, max: 100 }), rule("max_choices", "maxSelect", "Most choices", { min: 1, max: 100 })];
const LIMITS = [rule("min", "min", "Lowest", { whole: false }), rule("max", "max", "Highest", { whole: false })];
const PICTURES = [config("columns", "columns", "Columns", { type: "select", options: [2, 3, 4].map((n) => option(n, String(n))) }), config("hide_labels", "hideLabels", "Hide labels", { type: "switch" })];
const ENDS = [config("low_label", "minLabel", "Low label"), config("high_label", "maxLabel", "High label")];

export const DETAILS = {
  text: [...LENGTHS, config("autofill", "autocomplete", "Browser autofill", { type: "select", options: AUTOFILL_OPTIONS })],
  textarea: LENGTHS,
  email: LENGTHS,
  url: LENGTHS,
  phone: [config("country_picker", "countryPicker", "Country picker", { type: "switch" }), config("country", "defaultCountry", "First country", { type: "select", options: DIAL_CODES.map(({ code, name }) => option(code, name)) })],
  number: LIMITS,
  currency: [...LIMITS, config("currency", "currency", "Currency", { type: "code" })],
  multiselect: SELECTED,
  picture: PICTURES,
  multipicture: [...PICTURES, ...SELECTED],
  rating: [config("stars", "max", "Stars", { type: "number", min: 3, max: 10 })],
  scale: [config("from", "min", "Lowest number", { type: "number", min: 0, max: 100 }), config("to", "max", "Highest number", { type: "number", min: 1, max: 120 }), ...ENDS],
  nps: ENDS,
  opinion: [config("steps", "steps", "Steps", { type: "number", min: 3, max: 7 }), config("style", "style", "Style", { type: "select", options: [option("emoji", "Faces"), option("labels", "Labels")] }), config("labels", "labels", "Step labels", { type: "list" })],
  matrix: [config("rows", "rows", "Rows", { type: "list" })],
  consent: [config("policy_url", "policyUrl", "Policy link", { type: "url" }), config("policy_label", "policyLabel", "Policy link text")],
  file: [
    config("max_files", "maxFiles", "Most files", { type: "number", min: 1, max: 20 }),
    config("max_size_mb", "maxSizeMb", "Largest file in MB", { type: "number", min: 1, max: 50 }),
    config("accept", "accept", "File types, such as .pdf,image/*"),
  ],
  booking: [
    config("days", "days", "Days", { type: "days" }),
    config("opens", "start", "Day starts", { type: "clock" }),
    config("closes", "end", "Day ends", { type: "clock" }),
    config("slot_minutes", "slotMinutes", "Slot length in minutes", { type: "number", min: 5, max: 1440 }),
    config("per_slot", "capacity", "Bookings in one slot", { type: "number", min: 1, max: 10000 }),
    config("days_ahead", "horizonDays", "Days ahead", { type: "number", min: 1, max: 365 }),
    config("notice_hours", "leadHours", "Notice in hours", { type: "number", min: 0, max: 720 }),
    config("timezone", "timezone", "Time zone", { type: "zone" }),
  ],
  product: [
    config("price", "price", "Price", { type: "number", whole: false, min: 0, ask: true }),
    config("quantity", "quantityMode", "Quantity", { type: "select", options: [option("input", "they pick how many"), option("fixed", "one item, add or skip")] }),
    config("max_quantity", "maxQuantity", "Most of it", { type: "number", min: 1, max: 100000 }),
    config("about", "description", "What it is", { type: "textarea", most: 1000 }),
  ],
  repeater: [
    config("min_rows", "minRows", "Fewest entries", { type: "number", min: 0, max: 100 }),
    config("max_rows", "maxRows", "Most entries", { type: "number", min: 1, max: 100 }),
    config("add_label", "addLabel", "Add button"),
    config("layout", "layout", "Layout", { type: "select", options: [option("cards", "Cards"), option("table", "Table")] }),
  ],
  calculated: [config("format", "format", "Shown as", { type: "select", options: [option("number", "Number"), option("currency", "Money"), option("percent", "Percent")] }), config("count_in_score", "countInScore", "Counts in the score", { type: "switch" })],
  statement: [config("button", "buttonLabel", "Button text")],
  image: [config("alt", "alt", "Description for screen readers")],
  video: [config("link", "url", "Video", { type: "video" }), config("title", "title", "Video title")],
};

export const detailsOf = (type) => DETAILS[type] || [];
export const typeName = (type) => FIELD_TYPES[type]?.label || type;

// The options of a long list are left out of the overview; a wrong one is answered with all of them.
const brief = (field) => (field.type === "select" && field.options.length > 6 ? (field.key === "country" ? "two letter country code" : field.options.map((item) => item.value).join("|")) : takes(field));
export const detailsText = (type) => detailsOf(type).map((field) => `${field.key} (${brief(field)})`).join(", ");
