import assert from "node:assert/strict";
import test from "node:test";

import { NAV_GROUPS_KEYS } from "./nav_keys.mjs";
import { SCREENS, editorFor, partLabel, partOfChange } from "../sections.js";

const FIELDS = [{ id: "a", label: "Your name" }, { id: "b", label: "Which plan?" }];

test("a saved change shows at the first question it names that is still there", () => {
  assert.equal(partOfChange({ section: "welcome" }, FIELDS), "welcome");
  assert.equal(partOfChange({ section: "questions", details: ['Removed "Old one"', '"Which plan?": now required'] }, FIELDS), "b");
  assert.equal(partOfChange({ section: "questions", details: ['Removed "Old one"'] }, FIELDS), null);
  assert.equal(partOfChange({ section: "scoring" }, FIELDS), null);
});

test("parts have a name for the person and a section to edit them in", () => {
  assert.deepEqual([partLabel("top"), partLabel("page 3"), partLabel("b", FIELDS), partLabel("gone", FIELDS)], ["Top of the form", "Page 3", "Which plan?", ""]);
  assert.deepEqual([editorFor("top"), editorFor("panel"), editorFor("b")], ["basics", "design", "questions"]);
});

test("every section that opens in the workspace exists there", () => {
  for (const { key } of SCREENS.filter((screen) => screen.where === "workspace")) assert.ok(NAV_GROUPS_KEYS.includes(key), key);
});
