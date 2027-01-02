import assert from "node:assert/strict";
import test from "node:test";

import { describePick } from "../pick.js";

const FIELDS = [{ id: "q-plan", type: "select", label: "Which plan?" }];
const text = (value, size = 16, lines = 1) => ({ text: value, size, lines, title: false, cut: false, off: false });
const report = (more) => ({ screen: 390, phone: true, part: "q-plan", whole: false, fixed: false, kind: "button", named: "", left: 20, width: 350, height: 48, colour: "#111111", behind: "#ffffff", blank: false, texts: [text("Starter")], uneven: [], ...more });

test("a selected part is named for the person and measured for the assistant", () => {
  const { label, about } = describePick(report(), FIELDS);
  assert.equal(label, "Which plan? · Starter");
  assert.equal(about, 'On the form on a phone, 390px wide: a button in question "q-plan", 350 by 48px, 20px from the left edge.\nIts texts:\n- "Starter": 16px, 1 line\nText colour #111111. Behind it: #ffffff.');
});

test("a whole part goes by its own name, and a long one doesn't list every text", () => {
  const { label, about } = describePick(report({ whole: true, part: "page 2", kind: "block", texts: Array.from({ length: 40 }, (_, i) => text(`Question ${i} ${"word ".repeat(20)}`)) }), FIELDS);
  assert.equal(label, "Page 2");
  assert.match(about, /the whole of "page 2"/);
  assert.match(about, /- and 30 more/);
  assert.ok(about.length < 1500, String(about.length));
});

test("parts without words or outside every question still get a name", () => {
  assert.equal(describePick(report({ kind: "block", texts: [], blank: true }), FIELDS).label, "Which plan? · Block");
  assert.equal(describePick(report({ part: "top", kind: "picture", named: 'Logo <of> "us"', texts: [] }), FIELDS).label, "Top of the form · Logo of us");
  const loose = describePick(report({ part: null, kind: "text" }), FIELDS);
  assert.equal(loose.label, "Starter");
  assert.match(loose.about, /: a text in the form, /);
});
