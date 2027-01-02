import { hasOptions } from "@/lib/forms/field-types";
import { makeFieldId, normalizeSettings, toCanonicalField } from "@/lib/forms/schema";
import { createField } from "@/components/forms/builder/field-defaults";
import { diffList } from "./edits";
import { calledOf, fieldsOf } from "./questions";
import { refuse } from "./refuse";
import { settingEdits } from "./settings";
import { clip, pictureAddress } from "./values";

// Puts a picture the person gave on the form. The page itself stores an attached one first, and hands its address over as `link`.

export const PLACES = ["cover", "logo", "side", "background", "form", "choice"];
const text = (description, more) => ({ type: "string", description, ...more });
export const PICTURE_SCHEMA = {
  file: text("Name of the picture they attached in this chat, exactly as it was sent."),
  link: text("Address of a picture they wrote to you, instead of file."),
  place: { type: "string", enum: PLACES, description: "cover is the band above the title, side the panel beside the form, background goes behind the whole form, form puts it between the questions, choice on one option of a picture question." },
  question: text("For choice: the question's id. For form: the picture's own id, to replace the picture it has."),
  option: text("For choice: the option's exact text."),
  after: text("For form: the id it comes after, or start. At the end if left out."),
  alt: text("What the picture shows, for screen readers.", { maxLength: 300 }),
};

const PATH = ["columns", "schema", "fields"];

// A picture choice with one more of its options pictured, or a picture block between the questions.
function onFields(row, { place, question, option, after, alt }, link, name) {
  const fields = fieldsOf(row);
  const find = (id) => {
    const field = fields.find((item) => item.id === id);
    if (!field) throw refuse(`There is no question "${clip(id, 60)}" on this form. Use read_form to see the ids.`);
    return toCanonicalField(field);
  };
  const about = { target: "questions", title: "Picture", section: "questions", notes: [] };
  const saved = (next, lines) => ({ ...about, lines, edits: diffList(PATH, row.schema?.fields, next) });
  const replaced = (field) => fields.map((item) => (item.id === field.id ? field : item));

  if (place === "choice") {
    const pictured = fields.filter((item) => item.type === "picture" || item.type === "multipicture");
    if (!question || !option) throw refuse(`Say which question and option it's for. Picture questions: ${pictured.map((item) => `${item.id} (${item.options?.join(", ")})`).join("; ") || "none yet"}.`);
    const field = find(question);
    if (!hasOptions(field.type) || !pictured.some((item) => item.id === field.id)) throw refuse(`${calledOf(field)} isn't a picture question. Change its type to picture first.`);
    const choice = field.options.find((item) => item.toLowerCase() === option.trim().toLowerCase());
    if (!choice) throw refuse(`${calledOf(field)} has no choice "${clip(option, 60)}". It has: ${field.options.join(", ")}.`);
    const images = { ...field.config?.images, [choice]: { ...field.config?.images?.[choice], url: link, ...(alt === undefined ? {} : { alt }) } };
    return saved(replaced({ ...field, config: { ...field.config, images } }), [{ text: `${calledOf(field)}, ${clip(choice, 60)}: ${name}` }]);
  }
  if (question) {
    const field = find(question);
    if (field.type !== "image") throw refuse(`${calledOf(field)} isn't a picture. Leave question out to add a new one.`);
    return saved(replaced({ ...field, config: { ...field.config, url: link, ...(alt === undefined ? {} : { alt }) } }), [{ text: `Picture between the questions: ${name}` }]);
  }
  const at = !after ? fields.length : after === "start" ? 0 : fields.findIndex((item) => item.id === find(after).id) + 1;
  const field = { ...createField("image", fields), id: makeFieldId(), config: { url: link, alt: alt || "" } };
  return saved(fields.toSpliced(at, 0, toCanonicalField(field)), [{ text: `Added a picture between the questions: ${name}`, id: field.id }]);
}

export function planPicture(row, input) {
  const { place, alt } = input;
  if (!input.link) throw refuse("Say which picture: file for one they attached in this chat, or link for an address they wrote.");
  const link = pictureAddress("link", input.link);
  const name = input.file ? clip(input.file, 60) : "from their link";
  if (place === "form" || place === "choice") return onFields(row, input, link, name);

  const settings = normalizeSettings(row.settings);
  const about = { target: "design", title: "Picture", section: "design", notes: [] };
  const plan = (label, changes) => ({ ...about, lines: [{ text: `${label}: ${name}` }], edits: settingEdits(row, Object.entries(changes).map(([key, value]) => ({ at: key.split("."), value }))) });
  switch (place) {
    case "logo":
      return plan("Logo", { logoUrl: link, showIcon: true, ...(alt === undefined ? {} : { logoAlt: alt }) });
    case "side": {
      const has = ["split", "side-image"].includes(settings.pageLayout);
      return plan("Picture beside the form", { sideImageUrl: link, ...(has ? {} : { pageLayout: "side-image" }), ...(alt === undefined ? {} : { sideImageAlt: alt }) });
    }
    case "background":
      return { ...plan("Picture behind the form", { coverUrl: link, "theme.background": "image" }), notes: settings.coverStyle === "cover" ? ["The cover above the title shows this picture too."] : [] };
    default:
      return { ...plan("Cover picture", { coverUrl: link, coverStyle: "cover" }), notes: settings.theme.background === "image" ? ["The picture behind the form is the same one, so it changed too."] : [] };
  }
}
