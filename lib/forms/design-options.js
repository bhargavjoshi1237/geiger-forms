// Design choices a form can store, shared by the builder's panels and the assistant's tools.

export const MODE_OPTIONS = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "auto", label: "Device" },
];
export const BACKGROUND_OPTIONS = [
  { value: "plain", label: "Plain" },
  { value: "color", label: "Colour" },
  { value: "gradient", label: "Gradient" },
  { value: "glow", label: "Glow" },
  { value: "image", label: "Image" },
];
export const RADIUS_OPTIONS = [
  { value: "none", label: "Square" },
  { value: "sm", label: "Small" },
  { value: "md", label: "Medium" },
  { value: "lg", label: "Large" },
  { value: "full", label: "Round" },
];
export const LAYOUT_OPTIONS = [
  { value: "classic", label: "Classic" },
  { value: "conversational", label: "One at a time" },
];

export const PAGE_LAYOUTS = [
  { value: "centered", label: "Centred" },
  { value: "split", label: "Split" },
  { value: "side-image", label: "Side image" },
];
export const SIDE_POSITIONS = [
  { value: "left", label: "Start" },
  { value: "right", label: "End" },
];

// Per-element choices; the values match ELEMENT_RULES in ./custom-css, and the first of each is the unstyled default.
export const ELEMENT_CONTROLS = [
  { key: "titleSize", label: "Title size", options: [["md", "Default"], ["sm", "Small"], ["lg", "Large"]] },
  { key: "titleAlign", label: "Title alignment", options: [["start", "Start"], ["center", "Centre"]] },
  { key: "titleCase", label: "Heading case", options: [["normal", "As typed"], ["upper", "Uppercase"]] },
  { key: "labelSize", label: "Question size", options: [["md", "Default"], ["sm", "Small"], ["lg", "Large"]] },
  { key: "labelWeight", label: "Question weight", options: [["medium", "Medium"], ["normal", "Regular"], ["bold", "Bold"]] },
  { key: "labelStyle", label: "Choice questions", options: [["plain", "Text"], ["display", "Heading"]] },
  { key: "numbering", label: "Question numbers", options: [["off", "Off"], ["on", "On"]] },
  { key: "inputStyle", label: "Inputs", options: [["box", "Box"], ["underline", "Underline"], ["filled", "Filled"]] },
  { key: "buttonStyle", label: "Button", options: [["solid", "Solid"], ["outline", "Outline"], ["gradient", "Gradient"]] },
  { key: "buttonShape", label: "Button shape", options: [["default", "Match corners"], ["pill", "Pill"]] },
  { key: "buttonWidth", label: "Button width", options: [["auto", "Fit"], ["full", "Full"]] },
  { key: "cardStyle", label: "Sections", options: [["card", "Card"], ["glass", "Glass"], ["flat", "Flat"]] },
  { key: "progressStyle", label: "Multi-page progress", options: [["bar", "Bar"], ["steps", "Steps"]] },
];

const SHOWCASE_ELEMENTS = { titleSize: "lg", labelStyle: "display", numbering: "on", buttonStyle: "gradient", cardStyle: "glass", progressStyle: "steps" };

// Built-in looks shown next to the workspace's saved themes; applying one replaces the form's theme tokens only.
export const THEME_PRESETS = [
  { id: "geiger", name: "Geiger", theme: { mode: "dark", accent: "", radius: "md", font: "sans", headingFont: "", background: "plain" } },
  { id: "daylight", name: "Daylight", theme: { mode: "light", accent: "", radius: "md", font: "sans", headingFont: "", background: "plain" } },
  { id: "midnight", name: "Midnight", theme: { mode: "dark", accent: "#6366f1", radius: "lg", font: "inter", headingFont: "", background: "gradient" } },
  { id: "ocean", name: "Ocean", theme: { mode: "dark", accent: "#0ea5e9", radius: "lg", font: "manrope", headingFont: "", background: "gradient" } },
  { id: "forest", name: "Forest", theme: { mode: "dark", accent: "#10b981", radius: "md", font: "dm-sans", headingFont: "fraunces", background: "gradient" } },
  { id: "editorial", name: "Editorial", theme: { mode: "light", accent: "#b45309", radius: "none", font: "lora", headingFont: "playfair-display", background: "plain" } },
  { id: "studio", name: "Studio", theme: { mode: "light", accent: "#3b82f6", radius: "lg", font: "plus-jakarta-sans", headingFont: "", background: "plain" } },
  { id: "blossom", name: "Blossom", theme: { mode: "light", accent: "#ec4899", radius: "full", font: "quicksand", headingFont: "dm-serif-display", background: "gradient" } },
  { id: "poster", name: "Poster", theme: { mode: "dark", accent: "#ef4444", radius: "sm", font: "work-sans", headingFont: "bebas-neue", background: "plain" } },
  { id: "terminal", name: "Terminal", theme: { mode: "dark", accent: "#84cc16", radius: "none", font: "jetbrains-mono", headingFont: "", background: "plain" } },
  { id: "fight-night", name: "Fight Night", theme: { mode: "dark", palette: "fight", accent: "#f2b705", accent2: "#ff4d2e", radius: "sm", font: "manrope", headingFont: "anton", background: "glow", elements: { ...SHOWCASE_ELEMENTS, titleCase: "upper" } } },
  { id: "aurora", name: "Aurora", theme: { mode: "dark", palette: "aurora", accent: "#5be3a1", accent2: "#7dd3fc", radius: "lg", font: "manrope", headingFont: "instrument-serif", background: "glow", elements: { ...SHOWCASE_ELEMENTS, buttonShape: "pill" } } },
  { id: "paper", name: "Paper", theme: { mode: "light", palette: "paper", accent: "#b4462b", accent2: "#d9772b", radius: "lg", font: "manrope", headingFont: "instrument-serif", background: "glow", elements: { ...SHOWCASE_ELEMENTS, buttonShape: "pill" } } },
  { id: "ember", name: "Ember", theme: { mode: "dark", palette: "ember", accent: "#ff8a3d", accent2: "#ff4f8b", radius: "lg", font: "manrope", headingFont: "bricolage-grotesque", background: "glow", elements: { ...SHOWCASE_ELEMENTS, buttonShape: "pill" } } },
];
