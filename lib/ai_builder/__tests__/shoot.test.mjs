import assert from "node:assert/strict";
import test from "node:test";

import { cropAround, cropOf, describePictures } from "../shoot.js";

const phone = { width: 390, height: 9000 };
const computer = { width: 1280, height: 9000 };

test("a picture holds the whole part with a little room, and stays small enough to be cheap", () => {
  assert.deepEqual(cropOf({ top: 1000, bottom: 1400 }, phone), { from: 988, whole: 424, height: 424, width: 780, tall: 848 });
  for (const page of [phone, computer]) {
    const { width, tall } = cropOf({ top: 0, bottom: 5000 }, page);
    assert.ok(width * tall <= 1_205_000 && Math.max(width, tall) <= 1568, `${width}x${tall}`);
  }
});

test("a long part is cut off instead of shrunk, and never runs past the form", () => {
  const long = cropOf({ top: 100, bottom: 4000 }, phone);
  assert.deepEqual([long.height, long.whole, long.width], [1568, 3924, 390]);
  const last = cropOf({ top: 8900, bottom: 9000 }, phone);
  assert.equal(last.from + last.height, 9000);
});

test("the picture of a selected part shows what is around it, and never runs past the form", () => {
  const small = cropAround({ left: 20, top: 1000, width: 100, height: 20 }, phone);
  assert.deepEqual([small.left, small.across, small.from, small.height], [0, 390, 880, 260]);
  const corner = cropAround({ left: 1200, top: 8990, width: 60, height: 10 }, computer);
  assert.deepEqual([corner.left + corner.across, corner.from + corner.height], [1280, 9000]);
  const tall = cropAround({ left: 0, top: 500, width: 1280, height: 4000 }, computer);
  assert.deepEqual([tall.from, tall.height], [460, 1568]);
});

test("the assistant is told what its pictures show and leave out", () => {
  const blob = new Blob(["x"], { type: "image/jpeg" });
  const said = describePictures({ pictures: [{ part: "welcome", blob, height: 1568, whole: 3000 }, { part: "page 2", blob, height: 400, whole: 400 }], missing: ["panel"], blank: 1 }, "phone");
  assert.deepEqual(said.pictures.map((file) => file.name), ["welcome, phone.jpg", "page 2, phone.jpg"]);
  assert.match(said.content, /one picture each: welcome \(the first 1568 of 3000px\), page 2\. Not on the form: panel\./);
  assert.match(said.content, /come out blank/);
  assert.equal(said.is_error, undefined);
  const none = describePictures({ pictures: [], missing: ["panel"], blank: 0 }, "computer");
  assert.deepEqual([none.content, none.is_error], ["Not on the form: panel.", true]);
});
