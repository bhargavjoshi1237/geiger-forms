import assert from "node:assert/strict";
import test from "node:test";

import { countLines, describeLook } from "../look.js";

const text = (value, size, lines, more = {}) => ({ text: value, size, lines, title: false, cut: false, off: false, ...more });
const look = (more) => ({ width: 390, phone: true, height: 4220, sideways: false, stage: "page 1", questions: [{ id: "q-name", height: 760 }, { id: "q-plan", height: 422 }], part: "top", texts: [], uneven: [], ...more });

test("the form is described with sizes and lines, and what looks wrong is named", () => {
  const long = "Tell us about your company, what it makes, who buys it and where it is sold today";
  const said = describeLook(look({
    texts: [text("Partner application", 30, 4, { title: true }), text("Company", 16, 1), text("We are &ldquo;open&rdquo;", 19, 7), text("Small print", 9, 1)],
    uneven: [{ short: { text: "Name", lines: 2 }, long: { text: long, lines: 10 } }],
  }));
  assert.match(said, /^The form as it shows now on a phone, 390px wide\. This is its page 1, 5 screens long\./);
  assert.match(said, /in screens: q-name 0\.9, q-plan 0\.5\./);
  assert.match(said, /- Title "Partner application": 30px, 4 lines/);
  assert.match(said, /The title takes 4 lines\./);
  assert.match(said, /Uneven side by side: "Name" takes 2 lines next to "Tell us about .*…" with 10\./);
  assert.match(said, /Shows stray code: ".*&ldquo;/);
  assert.match(said, /Long text in large letters/);
  assert.match(said, /Too small to read easily: "Small print" at 9px\./);
});

test("the welcome screen and the ending go by their own names", () => {
  assert.match(describeLook(look({ stage: "welcome", questions: [] })), /This is its welcome screen, /);
  assert.match(describeLook(look({ stage: "ending", phone: false, width: 1280 })), /on a computer, 1280px wide\. This is its ending screen/);
});

test("lines are counted from the boxes text takes up", () => {
  const box = (top, height = 20) => ({ top, height, bottom: top + height });
  assert.equal(countLines([box(12)]), 1);
  assert.equal(countLines([box(0), box(2, 16), box(22), box(44)]), 3);
  assert.equal(countLines([box(0, 40), box(36, 40)]), 2);
  assert.equal(countLines([]), 0);
});

test("a form with nothing wrong says so, and a missing part is named as missing", () => {
  assert.match(describeLook(look({ texts: [text("Hello", 40, 1, { title: true })] })), /Nothing is cut off, uneven or off the screen here\.$/);
  assert.match(describeLook(look({ part: null })), /That part isn't on the form\.$/);
});
