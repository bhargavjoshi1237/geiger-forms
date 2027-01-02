import assert from "node:assert/strict";
import test from "node:test";

import { normalizeSettings, toCanonicalField } from "@/lib/forms/schema";
import { placeOf, previewPages } from "../place.js";

const field = (id, more = {}) => toCanonicalField({ id, type: "text", title: id, label: id, ...more });
const FIELDS = [
  field("intro", { type: "content", hint: "Hello" }),
  field("name"),
  field("break", { type: "page", title: "More" }),
  field("plan", { type: "select", options: ["A", "B"] }),
  field("why", { conditions: [{ id: "c1", fieldId: "plan", operator: "equals", value: "B" }] }),
  field("source", { type: "hidden" }),
];
const form = (settings) => ({ fields: FIELDS, settings: normalizeSettings(settings) });

test("screens that are off or not in the layout have no place", () => {
  assert.equal(placeOf("welcome", form({})), null);
  assert.deepEqual(placeOf("welcome", form({ welcome: { enabled: true } })), { stage: "welcome" });
  assert.deepEqual(placeOf("ending", form({})), { stage: "ending" });
  assert.equal(placeOf("panel", form({})), null);
  for (const part of ["page 9", "nope", "source"]) assert.equal(placeOf(part, form({})), null, part);
});

test("a question is found on its page, also when its rule hides it now", () => {
  const place = placeOf("why", form({}));
  assert.deepEqual([place.stage, place.page], ["form", "break"]);
  assert.ok(place.reveal.includes("why"));
  const shown = (reveal) => previewPages(FIELDS, {}, reveal)[1].fields.map((item) => item.id);
  assert.ok(!shown([]).includes("why"));
  assert.ok(shown(place.reveal).includes("why"));
});

test("pages keep the number the assistant knows them by", () => {
  assert.equal(placeOf("page 2", form({})).page, "break");
  assert.deepEqual(previewPages(FIELDS, {}).map((page) => page.number), [1, 2]);
});

test("one question at a time turns to the step that shows the part", () => {
  const settings = { layout: "conversational" };
  assert.equal(placeOf("plan", form(settings)).step, "plan");
  assert.equal(placeOf("why", form(settings)).step, "why");
  // Text without an answer of its own shows together with the next question.
  assert.equal(placeOf("intro", form(settings)).step, "name");
  assert.equal(placeOf("top", form(settings)).step, "name");
});
