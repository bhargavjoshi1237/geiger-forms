import { COVER_GRADIENTS } from "@/components/forms/builder/cover-presets";
import { BACKGROUND_OPTIONS, ELEMENT_CONTROLS, LAYOUT_OPTIONS, MODE_OPTIONS, PAGE_LAYOUTS, RADIUS_OPTIONS, SIDE_POSITIONS, THEME_PRESETS } from "@/lib/forms/design-options";
import { FONT_FAMILIES } from "@/lib/forms/fonts";
import { normalizeSettings } from "@/lib/forms/schema";
import { THEME_PALETTES, accentTokens } from "@/lib/forms/theme";
import { same } from "./edits";
import { readField } from "./groups";
import { refuse } from "./refuse";
import { settingEdits } from "./settings";
import { cleanFields, clip, show, takes, told } from "./values";

// How the form looks: colours, fonts, shapes, the page around it and its cover. Only values the builder's Design panel itself offers.

const fromIds = (list) => list.map(({ id, name, label }) => ({ value: id, label: name || label }));
const PALETTES = [{ value: "", label: "none" }, ...Object.entries(THEME_PALETTES).map(([value, { mode }]) => ({ value, label: `${value}, ${mode}` }))];
const field = (key, at, label, type, more = {}) => ({ key, at: at.split("."), label, type, ...more });
const select = (key, at, label, options, more) => field(key, at, label, "select", { options, ...more });

const FONTS = fromIds(FONT_FAMILIES);
const snake = (key) => key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
const SIDE_LAYOUTS = ["split", "side-image"];

export const DESIGN_FIELDS = [
  select("mode", "theme.mode", "Colours", MODE_OPTIONS),
  select("palette", "theme.palette", "Palette", PALETTES, { hint: "A whole set of page colours" }),
  field("accent", "theme.accent", "Accent", "colour", { hint: "Buttons and progress", none: "default" }),
  field("accent2", "theme.accent2", "Second accent", "colour", { hint: "For gradient buttons and the glow", none: "none" }),
  select("corners", "theme.radius", "Corners", RADIUS_OPTIONS),
  select("background", "theme.background", "Background", BACKGROUND_OPTIONS, { hint: "image uses the cover picture, so place one first" }),
  field("page_colour", "theme.backgroundColor", "Page colour", "colour", { hint: "One colour behind the whole form, with background color", none: "the accent" }),
  select("heading_font", "theme.headingFont", "Heading font", [{ value: "", label: "same as the text" }, ...FONTS]),
  select("body_font", "theme.font", "Text font", FONTS),
  ...ELEMENT_CONTROLS.map(({ key, label, options }) => select(snake(key), `theme.elements.${key}`, label, options.map(([value, name]) => ({ value, label: name })))),
  select("layout", "layout", "Questions", LAYOUT_OPTIONS, { hint: "classic shows a page of questions, conversational one at a time" }),
  field("progress_bar", "progressBar", "Progress bar", "switch"),
  select("page", "pageLayout", "Page", PAGE_LAYOUTS, { hint: "split and side-image put a panel beside the form on computers" }),
  select("side", "sidePosition", "Panel side", SIDE_POSITIONS),
  field("side_eyebrow", "sideEyebrow", "Panel small line", "text"),
  field("side_headline", "sideHeadline", "Panel headline", "text"),
  field("side_tags", "sideTags", "Panel tags", "text", { hint: "Separated by commas" }),
  field("side_credit", "sideCredit", "Panel picture credit", "text"),
  field("cover", "coverStyle", "Cover", "switch", { hint: "A band above the title" }),
  select("cover_gradient", "coverGradient", "Cover colours", fromIds(COVER_GRADIENTS), { hint: "Shows when there is no cover picture" }),
  field("logo", "showIcon", "Logo", "switch"),
  field("geiger_badge", "branding", "Geiger branding", "switch"),
];
const byKey = new Map(DESIGN_FIELDS.map((item) => [item.key, item]));

// A default is told as what it does, not as an empty value.
function read(settings, item) {
  if (item.key === "cover") return settings.coverStyle === "cover";
  const value = readField(settings, item);
  if (item.at[1] === "elements") return value ?? item.options[0].value;
  if (item.key === "cover_gradient") return value || item.options[0].value;
  return value ?? "";
}

const store = (item, value) => (item.key === "cover" ? (value ? "cover" : "none") : value);

function write(settings, item, value) {
  const [first, second, third] = item.at;
  if (third) return { ...settings, theme: { ...settings.theme, elements: { ...settings.theme.elements, [third]: value } } };
  return { ...settings, [first]: second ? { ...settings[first], [second]: value } : value };
}

function colourNotes(theme, changed) {
  const notes = [];
  if (changed.has("accent") && theme.accent) {
    const { primary } = accentTokens(theme.accent, theme.mode);
    if (primary !== theme.accent) notes.push(`${theme.accent} is hard to see in these colours, so buttons show ${primary} instead.`);
  }
  if (changed.has("accent2") && theme.accent2 && !theme.accent) notes.push("The second accent only shows once accent is set too.");
  if (theme.mode === "auto" && changed.has("mode")) notes.push("Each person now sees light or dark colours, whichever their device uses.");
  return notes;
}

export function planDesign(row, input) {
  const { theme: preset, ...values } = input;
  const given = cleanFields("The design", DESIGN_FIELDS, values);
  if (!preset && !Object.keys(given).length) throw refuse(`Say what to change, such as theme, ${DESIGN_FIELDS.map((item) => item.key).join(", ")}.`);
  const before = normalizeSettings(row.settings);
  let next = before;
  const named = THEME_PRESETS.find((item) => item.id === preset);
  // A theme replaces colours, fonts and shapes, the same as choosing one in the builder.
  if (named) next = { ...next, theme: { palette: "", accent2: "", elements: {}, ...named.theme } };

  // A palette is drawn for one mode, so the two move together.
  if (given.palette) {
    const { mode } = THEME_PALETTES[given.palette];
    if (given.mode && given.mode !== mode) throw refuse(`The palette ${given.palette} only comes in ${mode}.`);
    given.mode = mode;
  } else if (given.mode && given.palette === undefined && next.theme.palette && THEME_PALETTES[next.theme.palette]?.mode !== given.mode) given.palette = "";
  if (given.page_colour && !given.background) given.background = "color";
  for (const [key, value] of Object.entries(given)) next = write(next, byKey.get(key), store(byKey.get(key), value));

  // Cover colours take the picture's place, as they do in the builder.
  const uncovered = Boolean(given.cover_gradient && next.coverUrl);
  if (uncovered) next = { ...next, coverUrl: "" };
  if (next.theme.background === "image" && !next.coverUrl) throw refuse("There is no picture to put behind the form yet. Use place_picture with place background, or choose plain, gradient or glow.");
  const changed = DESIGN_FIELDS.filter((item) => !same(read(before, item), read(next, item)));
  const about = { target: "design", title: "Design", section: "design" };
  const themeMoved = !same(before.theme, next.theme);
  if (!changed.length && !themeMoved && !uncovered) return { ...about, lines: [], edits: [] };

  const keys = new Set(changed.map((item) => item.key));
  const notes = colourNotes(next.theme, keys);
  const side = SIDE_LAYOUTS.includes(next.pageLayout);
  if (!side && changed.some((item) => item.key.startsWith("side"))) notes.push("The panel texts only show when page is split or side-image.");
  if (side && keys.has("page") && !next.sideImageUrl) notes.push("The panel has no picture yet, so it shows a soft glow. place_picture with place side puts one there.");
  if (given.logo && !next.logoUrl) notes.push("There is no logo yet. Ask the person to attach one, then use place_picture with place logo.");
  if (given.cover_gradient && next.coverStyle !== "cover") notes.push("The cover is off, so its colours don't show. Set cover to true as well.");

  // With a theme, only what was asked for beside it is told one by one.
  const lines = [...(named ? [{ text: `Theme: ${named.name}` }] : []), ...changed.filter((item) => !named || item.key in given).map((item) => ({ text: `${item.label}: ${told(item, read(next, item))}` }))];
  const flat = changed.filter((item) => item.at[0] !== "theme").map((item) => ({ at: item.at, value: next[item.at[0]] }));
  if (uncovered) {
    lines.push({ text: "Cover picture removed" });
    flat.push({ at: ["coverUrl"], value: "" });
  }
  const themed = themeMoved ? [...new Set([...Object.keys(before.theme), ...Object.keys(next.theme)])].filter((key) => !same(before.theme[key], next.theme[key])).map((key) => ({ at: ["theme", key], value: next.theme[key] })) : [];
  return { ...about, lines, notes, edits: settingEdits(row, [...flat, ...themed]) };
}

const PICTURES = [["coverUrl", "a cover picture"], ["logoUrl", "a logo"], ["sideImageUrl", "a panel picture"]];
export const picturesText = (settings) => PICTURES.filter(([key]) => settings[key]).map(([, name]) => name).join(", ") || "none";

export function designText(row) {
  const settings = normalizeSettings(row.settings);
  const plain = normalizeSettings({});
  const first = ["mode", "accent", "heading_font", "body_font", "layout"];
  const shown = DESIGN_FIELDS.filter((item) => first.includes(item.key) || !same(read(settings, item), read(plain, item)));
  return `${shown.map((item) => `${item.key} ${clip(show(item, read(settings, item)), 80)}`).join("; ")}. Pictures: ${picturesText(settings)}.${settings.customCss ? " It also has custom CSS the person wrote, which can override some of this." : ""}`;
}

export function designOptions() {
  const long = new Set(["heading_font", "body_font"]);
  return [
    "Design: how the form looks. Changed with update_design.",
    `  theme (a whole set of colours, fonts and shapes): ${THEME_PRESETS.map((item) => `${item.id} (${item.theme.mode})`).join(", ")}`,
    ...DESIGN_FIELDS.filter((item) => !long.has(item.key)).map((item) => `  ${item.key} (${takes(item)}) ${item.label}${item.hint ? `. ${item.hint}` : ""}`),
    `  heading_font, body_font: ${FONTS.map((font) => font.value).join(", ")}`,
  ].join("\n");
}
