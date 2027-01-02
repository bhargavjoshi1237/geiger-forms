import test from "node:test";
import assert from "node:assert/strict";

import { detailRow } from "@/lib/ai_builder/details";

const pair = (line) => {
  const { label, value } = detailRow(line);
  return [label, value];
};

test("a line of a change reads as a label and a value", () => {
  assert.deepEqual(pair("Title: Demo: part two"), ["Title", "Demo: part two"]);
  assert.deepEqual(pair('Removed "Why are you interested?"'), ["Why are you interested?", "Removed"]);
  assert.deepEqual(pair('Added "Pet?", single choice'), ["Pet?", "Added, single choice"]);
  assert.deepEqual(pair('Added Page "More"'), ['Page "More"', "Added"]);
  assert.deepEqual(pair('"Full name": was "What is your name?", optional'), ["Full name", 'Was "What is your name?", optional']);
  assert.deepEqual(pair('"Good" when "Size" is "x"'), ["Good", 'When "Size" is "x"']);
  assert.deepEqual(pair('Added "Good" when "Size" is "x"'), ["Good", 'Added, when "Size" is "x"']);
  assert.deepEqual(pair("Nothing else"), ["", "Nothing else"]);
  assert.equal(detailRow("Accent: #ff0000").colour, "#ff0000");
  assert.equal(detailRow("Accent: none").colour, "");
});
