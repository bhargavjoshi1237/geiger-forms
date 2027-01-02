import { normalizeSettings } from "@/lib/forms/schema";
import { buildTheme, contrastRatio } from "@/lib/forms/theme";
import { refuse } from "./refuse";
import { safeFetch } from "./safe_fetch";

// The colours of one of the form's own pictures, so the assistant can match the form to it.

const MAX_BYTES = 12_000_000;
const MAX_PIXELS = 60_000_000;
const SIDE = 72;
const MOST = 6;
const PICTURES = { cover: ["coverUrl", "cover picture"], logo: ["logoUrl", "logo"], side: ["sideImageUrl", "panel picture"] };
const HUES = [[15, "red"], [45, "orange"], [70, "yellow"], [165, "green"], [195, "teal"], [255, "blue"], [290, "purple"], [345, "pink"], [361, "red"]];
const DEEP = { orange: "brown", pink: "plum" };

const hexOf = (rgb) => `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;

function toHsl([r, g, b]) {
  const [high, low] = [Math.max(r, g, b) / 255, Math.min(r, g, b) / 255];
  const [l, d] = [(high + low) / 2, high - low];
  if (!d) return [0, 0, l];
  const at = [r, g, b].findIndex((value) => value / 255 === high);
  const h = [((g - b) / 255 / d + 6) % 6, (b - r) / 255 / d + 2, (r - g) / 255 / d + 4][at] * 60;
  return [h, d / (1 - Math.abs(2 * l - 1)), l];
}

function fromHsl(h, s, l) {
  const part = (n) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return hexOf([part(0), part(8), part(4)]);
}

function nameOf([h, s, l]) {
  if (l < 0.06) return "black";
  if (l > 0.96) return "white";
  const shade = l < 0.2 ? "very dark " : l < 0.38 ? "dark " : l > 0.82 ? "pale " : l > 0.65 ? "light " : "";
  const hue = s < 0.1 ? "grey" : HUES.find(([to]) => h < to)[1];
  return shade + ((l < 0.38 && DEEP[hue]) || hue);
}

// Groups near-equal pixels. Strong colours count for more, since a small bright area is often what people remember.
export function mainColours(pixels) {
  const bins = new Map();
  let seen = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    seen += 1;
    const key = ((pixels[i] >> 4) << 8) | ((pixels[i + 1] >> 4) << 4) | (pixels[i + 2] >> 4);
    const bin = bins.get(key) ?? [0, 0, 0, 0];
    for (let c = 0; c < 3; c += 1) bin[c] += pixels[i + c];
    bin[3] += 1;
    bins.set(key, bin);
  }
  const groups = [];
  for (const [r, g, b, count] of [...bins.values()].sort((x, y) => y[3] - x[3])) {
    const rgb = [r / count, g / count, b / count];
    const near = groups.find((group) => Math.hypot(...group.rgb.map((value, i) => value - rgb[i])) < 44);
    if (near) near.count += count;
    else groups.push({ rgb, count });
  }
  return groups
    .map(({ rgb, count }) => ({ hex: hexOf(rgb), hsl: toHsl(rgb), share: count / seen }))
    .filter(({ share }) => share >= 0.01)
    .sort((a, b) => b.share * (1 + 2 * b.hsl[1]) - a.share * (1 + 2 * a.hsl[1]))
    .slice(0, MOST);
}

const toHslOf = (hex) => toHsl([1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)));
const differs = (list, hex) => list.every((other) => contrastRatio(other, hex) >= 1.15 || Math.abs(toHslOf(other)[0] - toHslOf(hex)[0]) > 20);

// Accents of the same hues, made light or dark enough to stand out on a form of that kind.
export function suggestions(colours) {
  const strong = colours.filter(({ hsl: [, s, l] }) => s > 0.3 && l > 0.12 && l < 0.9);
  const accents = (on) => strong.reduce((list, { hsl: [h, s, l] }) => {
    const hex = fromHsl(h, s, on === "dark" ? Math.max(l, 0.55) : Math.min(l, 0.4));
    return list.length < 3 && differs(list, hex) ? [...list, hex] : list;
  }, []);
  return { dark: accents("dark"), light: accents("light") };
}

async function coloursOf(url, fetchLink) {
  const file = await fetchLink(url, { maxBytes: MAX_BYTES, timeoutMs: 12_000, headers: { accept: "image/*" } });
  if (!file.ok) return [];
  const { default: sharp } = await import("sharp");
  return mainColours(await sharp(file.bytes, { limitInputPixels: MAX_PIXELS }).resize(SIDE, SIDE, { fit: "inside" }).toColourspace("srgb").ensureAlpha().raw().toBuffer());
}

// A logo in one light or dark colour disappears on a form of the same kind.
function logoNote(colours) {
  if (!colours.length) return [];
  const [light, dark] = [(l) => l > 0.75, (l) => l < 0.3].map((test) => colours.every(({ hsl: [, , l] }) => test(l)));
  return light ? ["The logo is light, so it only shows on a dark form."] : dark ? ["The logo is dark, so it only shows on a light form."] : [];
}

export async function readColours(row, { picture }, { fetchLink = safeFetch } = {}) {
  const settings = normalizeSettings(row.settings);
  const [key, name] = PICTURES[picture || (settings.logoUrl ? "logo" : "cover")];
  const [logo, url] = [settings.logoUrl, settings[key]];
  if (!url) throw refuse(`This form has no ${name} yet, so there is nothing to match. The person can attach one, or you can choose a colour that suits the form.`);
  // Whatever stops a picture from opening ends the same way for the person.
  const read = (address) => coloursOf(address, fetchLink).catch(() => []);
  const [colours, ofLogo] = await Promise.all([read(url), logo && logo !== url ? read(logo) : null]);
  if (!colours.length) throw refuse(`Couldn't read the ${name}. Ask the person which colour they'd like.`);
  const { dark, light } = suggestions(colours);
  const list = (hexes) => hexes.map((hex) => `${hex} (${nameOf(toHslOf(hex))})`).join(", ") || "none, because it has no strong colour. Use its plain colours or the person's choice";
  const { mode, accent } = settings.theme;
  return [
    `Main colours of the ${name}: ${colours.map(({ hex, hsl, share }) => `${hex} (${nameOf(hsl)}, ${Math.max(1, Math.round(share * 100))}%)`).join(", ")}.`,
    `Accents for a dark form: ${list(dark)}.`,
    `Accents for a light form: ${list(light)}.`,
    ...logoNote(ofLogo ?? (logo === url ? colours : [])),
    `The form is ${mode} now, on ${buildTheme(settings).style["--background"] || "the app's own background"}, with accent ${accent || "default"}.`,
  ].join("\n");
}
