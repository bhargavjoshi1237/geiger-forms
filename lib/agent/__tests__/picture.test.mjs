import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";

import { readColours, suggestions } from "@/lib/agent/picture";
import { contrastRatio } from "@/lib/forms/theme";

const block = (background) => sharp({ create: { width: 60, height: 60, channels: 4, background } });
const stage = await block("#1c0d10").composite([{ input: await sharp({ create: { width: 60, height: 12, channels: 3, background: "#d99a3c" } }).png().toBuffer(), left: 0, top: 0 }]).png().toBuffer();
const white = await block({ r: 0, g: 0, b: 0, alpha: 0 }).composite([{ input: await sharp({ create: { width: 30, height: 10, channels: 3, background: "#ffffff" } }).png().toBuffer(), left: 5, top: 5 }]).png().toBuffer();
const files = { "https://x.example/cover.png": stage, "https://x.example/logo.png": white, "https://x.example/page": Buffer.from("<html>") };
const fetchLink = async (url) => ({ ok: url in files, bytes: files[url] });
const form = (coverUrl = "", logoUrl = "") => ({ settings: { coverUrl, logoUrl } });

test("a picture's colours come with accents that suit them, and a white logo is pointed out", async () => {
  const both = form("https://x.example/cover.png", "https://x.example/logo.png");
  const text = await readColours(both, { picture: "cover" }, { fetchLink });
  assert.match(text, /Main colours of the cover picture: #1c0d10 \(very dark red, [78]\d%\), #d[89]9[9a]3[bc] \(orange, \d+%\)/);
  assert.match(text, /Accents for a dark form: #[0-9a-f]{6}/);
  assert.match(text, /The logo is light, so it only shows on a dark form\./);
  assert.match(text, /The form is (dark|light|auto) now/);
  assert.match(await readColours(both, {}, { fetchLink }), /colours of the logo: #ffffff \(white, 100%\)/);
});

test("no picture, a missing one and something that isn't a picture are said in words", async () => {
  await assert.rejects(readColours(form(), {}, { fetchLink }), /no cover picture yet/);
  await assert.rejects(readColours(form("https://x.example/gone.png"), {}, { fetchLink }), /Couldn't read the cover picture/);
  await assert.rejects(readColours(form("https://x.example/page"), {}, { fetchLink }), /Couldn't read the cover picture/);
});

test("suggested accents stand out on their kind of form", () => {
  const { dark, light } = suggestions([{ hsl: [350, 0.6, 0.2] }, { hsl: [40, 0.7, 0.55] }, { hsl: [210, 0.9, 0.5] }]);
  for (const hex of dark) assert.ok(contrastRatio(hex, "#161616") >= 3, hex);
  for (const hex of light) assert.ok(contrastRatio(hex, "#ffffff") >= 3, hex);
});
