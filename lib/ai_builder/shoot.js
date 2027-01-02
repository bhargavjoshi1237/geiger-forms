import { SCREEN, findPart } from "./look";
import { fixedAround } from "./pick";

// Pictures of parts of the form, taken inside the preview's own window, so the assistant can see what people filling it in see.

// About 1,600 tokens a picture. More adds cost, and small text is already readable at this size.
const MOST_PIXELS = 1_200_000;
const LONGEST = 1568;
const SHARPEST = 2;
const MARGIN = 12;
const WAIT_MS = 4000;
// A photo on the form can be many megabytes, and the copy only needs what fits on screen.
const PHOTO = { heavy: 150_000, longest: 1400 };
const UNREADABLE = "iframe,canvas,video";
// A part someone points at comes with some of what is around it, and an outline to say which it is.
const AROUND = { margin: 40, across: 420, height: 260 };
const OUTLINE = { gap: 5, colours: [["#ffffff", 6], ["#ff2d55", 3]] };

const within = (promise, ms) => Promise.race([promise, new Promise((done) => setTimeout(done, ms))]);

// Which part of the page one picture shows, and how big it comes out. A long part is cut off at the bottom rather than shrunk until nobody can read it.
export function cropOf({ top, bottom }, page) {
  const from = Math.max(0, Math.floor(top - MARGIN));
  const whole = Math.min(page.height, Math.ceil(bottom + MARGIN)) - from;
  const height = Math.min(whole, LONGEST);
  const scale = scaleFor(page.width, height);
  return { from, whole, height, width: Math.round(page.width * scale), tall: Math.round(height * scale) };
}

const scaleFor = (across, height) => Math.min(SHARPEST, LONGEST / Math.max(across, height), Math.sqrt(MOST_PIXELS / (across * height)));

export function cropAround(box, page) {
  const reach = (start, size, least, most) => {
    const long = Math.min(most, LONGEST, Math.max(size + AROUND.margin * 2, least));
    return [Math.max(0, Math.min(start - AROUND.margin, start + (size - long) / 2, most - long)), long].map(Math.round);
  };
  const [left, across] = reach(box.left, box.width, AROUND.across, page.width);
  const [from, height] = reach(box.top, box.height, AROUND.height, page.height);
  const scale = scaleFor(across, height);
  return { left, across, from, height, whole: height, width: Math.round(across * scale), tall: Math.round(height * scale), mark: box };
}

const boxOf = (el) => {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { left, top, width, height };
};

const asData = (blob) => new Promise((done, fail) => {
  const reader = new FileReader();
  reader.onload = () => done(reader.result);
  reader.onerror = () => fail(reader.error);
  reader.readAsDataURL(blob);
});

async function photo(url) {
  const response = await fetch(url, { cache: "force-cache", signal: AbortSignal.timeout(WAIT_MS) });
  if (!response.ok) throw new Error(`photo ${response.status}`);
  const blob = await response.blob();
  if (!blob.type.startsWith("image/") || blob.type === "image/svg+xml" || blob.size < PHOTO.heavy) return asData(blob);
  const map = await createImageBitmap(blob);
  const by = Math.min(1, PHOTO.longest / Math.max(map.width, map.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(map.width * by), height: Math.round(map.height * by) });
  canvas.getContext("2d").drawImage(map, 0, 0, canvas.width, canvas.height);
  map.close();
  return canvas.toDataURL("image/webp", 0.85);
}

// Late photos load now, without scrolling the person's preview.
async function prepare(doc, el) {
  const photos = [...el.querySelectorAll("img")].filter((img) => !img.complete);
  for (const img of photos) img.loading = "eager";
  const loaded = photos.map((img) => new Promise((done) => {
    img.addEventListener("load", done, { once: true });
    img.addEventListener("error", done, { once: true });
  }));
  await within(Promise.all([doc.fonts.ready, ...loaded]), WAIT_MS);
}

// What sticks to the screen moves with it, so places are read as they are at the very top. The browser never draws that moment.
function measured(doc, el) {
  const view = doc.defaultView;
  const at = view.scrollY;
  view.scrollTo({ top: 0, behavior: "instant" });
  const page = { width: view.innerWidth, height: doc.documentElement.scrollHeight };
  const box = boxOf(el);
  view.scrollTo({ top: at, behavior: "instant" });
  return { page, box };
}

async function cutOut(doc, image, { left = 0, across, from, height, width, tall, mark }, background) {
  const canvas = Object.assign(doc.createElement("canvas"), { width, height: tall });
  const context = canvas.getContext("2d");
  const scale = width / across;
  context.fillStyle = background;
  context.fillRect(0, 0, width, tall);
  context.drawImage(image, left, from, across, height, 0, 0, width, tall);
  for (const [colour, thick] of mark ? OUTLINE.colours : []) {
    const { gap } = OUTLINE;
    Object.assign(context, { strokeStyle: colour, lineWidth: thick });
    // Near the edge of the picture the outline moves in, so all four sides show.
    const [x, y] = [Math.max(thick, (mark.left - left - gap) * scale), Math.max(thick, (mark.top - from - gap) * scale)];
    const [right, bottom] = [Math.min(width - thick, (mark.left - left + mark.width + gap) * scale), Math.min(tall - thick, (mark.top - from + mark.height + gap) * scale)];
    context.strokeRect(x, y, right - x, bottom - y);
  }
  return new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.88));
}

async function loadImage(src) {
  const image = Object.assign(new Image(), { src });
  await image.decode();
  return image;
}

const colourBehind = (view, els) => els.map((el) => view.getComputedStyle(el).backgroundColor).find((colour) => !/^(transparent|rgba\(.*, 0\))$/.test(colour)) ?? "#ffffff";

// Draws the whole screen the preview shows and cuts one piece out of it. `cropFor` gets the element's place. `copy` turns an element into a drawing of itself.
async function draw(doc, el, copy, cropFor) {
  const view = doc.defaultView;
  await prepare(doc, el);
  const fixed = [...doc.body.querySelectorAll("*")].filter((node) => view.getComputedStyle(node).position === "fixed");
  const { page, box } = measured(doc, el);
  const crop = cropFor(box, page);
  let lost = 0;
  const drawing = await copy(doc.body, {
    ...page, timeout: 1000, style: { margin: "0" }, features: { restoreScrollPosition: false },
    // Bars that stay on screen would land in the middle of the form.
    filter: (node) => !fixed.includes(node),
    fetchFn: (url) => photo(url).catch(() => {
      lost += 1;
      return false;
    }),
  });
  const blob = await cutOut(doc, await loadImage(drawing), crop, colourBehind(view, [doc.querySelector("[data-gf-root]"), doc.body, doc.documentElement].filter(Boolean)));
  return blob && { blob, crop, blank: lost + el.querySelectorAll(UNREADABLE).length };
}

// A picture of each part, in the order asked for. The form shows one screen at a time, so `goTo` turns to the part first and says whether it's there.
export async function takePictures(doc, wanted, copy, goTo) {
  const kind = doc.defaultView.matchMedia("(max-width: 767px)").matches ? "phone" : "computer";
  const taken = { pictures: [], missing: [], blank: 0 };
  for (const part of wanted) {
    const el = (await goTo(part)) ? findPart(doc, part) : null;
    if (!el) {
      taken.missing.push(part);
      continue;
    }
    // The top is what someone sees first, before they scroll.
    const shot = await draw(doc, el, copy, (box, page) => ({ across: page.width, ...cropOf(part === "top" ? { top: 0, bottom: SCREEN[kind] - MARGIN } : { top: box.top, bottom: box.top + box.height }, page) }));
    if (!shot) continue;
    taken.pictures.push({ part, blob: shot.blob, height: shot.crop.height, whole: shot.crop.whole });
    taken.blank += shot.blank;
  }
  return taken;
}

// One part someone pointed at, with an outline around it. Null when it can't be drawn.
export async function takePicture(doc, el, copy) {
  if (!el.isConnected || !el.getBoundingClientRect().height) return null;
  const bar = fixedAround(el);
  if (!bar) return (await draw(doc, el, copy, cropAround))?.blob ?? null;
  // A window that stays on the screen is drawn by itself, because on the long copy of the form it has no place.
  const [around, own] = [boxOf(bar), boxOf(el)];
  const drawing = await copy(bar, { width: around.width, height: around.height, timeout: 1000, style: { position: "static", inset: "auto", margin: "0", transform: "none" }, features: { restoreScrollPosition: false }, fetchFn: (url) => photo(url).catch(() => false) });
  const crop = cropAround({ ...own, left: own.left - around.left, top: own.top - around.top }, around);
  return cutOut(doc, await loadImage(drawing), crop, colourBehind(doc.defaultView, [bar, doc.body, doc.documentElement]));
}

// What the assistant is told with its pictures, so it doesn't take what a picture leaves out for a fault on the form.
export function describePictures({ pictures, missing, blank }, kind) {
  const shown = pictures.map(({ part, height, whole }) => `${part}${whole > height ? ` (the first ${height} of ${whole}px)` : ""}`);
  return {
    pictures: pictures.map(({ part, blob }) => new File([blob], `${part}, ${kind}.jpg`, { type: blob.type })),
    content: [
      shown.length ? `The form as it shows now on a ${kind}, one picture each: ${shown.join(", ")}.` : "",
      missing.length ? `Not on the form: ${missing.join(", ")}.` : "",
      blank ? "Videos and some photos from other sites can come out blank in a picture. That isn't a fault on the form." : "",
    ].filter(Boolean).join(" "),
    ...(shown.length ? {} : { is_error: true }),
  };
}
