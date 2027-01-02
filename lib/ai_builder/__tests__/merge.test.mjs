import test from "node:test";
import assert from "node:assert/strict";

import { mergeForm } from "@/lib/ai_builder/merge";

const q = (id, label = id) => ({ id, type: "text", label });
const form = (fields, more = {}) => ({ title: "Form", description: "", fields, settings: { locale: "en", theme: { mode: "dark" } }, ...more });
const ids = ({ fields }) => fields.map((field) => field.id).join("");

test("with nothing typed meanwhile, the saved form is taken as it is", () => {
  const base = form([q("a")]);
  const remote = form([q("a"), q("b")], { title: "New" });
  assert.deepEqual(mergeForm(base, structuredClone(base), remote), remote);
});

test("what the person typed is kept, and what the assistant changed comes in", () => {
  const base = form([q("a"), q("b"), q("c")]);
  const local = form([q("a", "mine"), q("b"), q("c")], { description: "typed", settings: { locale: "de", theme: { mode: "dark" } } });
  const remote = form([q("a", "theirs"), q("b", "theirs"), q("c")], { title: "New", settings: { locale: "en", theme: { mode: "light" }, welcome: { enabled: true } } });
  const { title, description, fields, settings } = mergeForm(base, local, remote);
  assert.deepEqual([title, description], ["New", "typed"]);
  assert.deepEqual(fields.map((field) => field.label), ["mine", "theirs", "c"]);
  assert.deepEqual(settings, { locale: "de", theme: { mode: "light" }, welcome: { enabled: true } });
});

test("new questions from both sides land after the one they followed", () => {
  const base = form([q("a"), q("b")]);
  assert.equal(ids(mergeForm(base, form([q("a"), q("x"), q("b")]), form([q("a"), q("b"), q("y")]))), "axby");
  assert.equal(ids(mergeForm(base, form([q("x"), q("a"), q("b")]), form([q("a"), q("y"), q("b")]))), "xayb");
});

test("a question moved on one side moves, and the other side's additions come along", () => {
  const base = form([q("a"), q("b"), q("c")]);
  assert.equal(ids(mergeForm(base, form([q("c"), q("a"), q("b")]), form([q("a"), q("y"), q("b"), q("c")]))), "cayb");
  assert.equal(ids(mergeForm(base, form([q("a"), q("x"), q("b"), q("c")]), form([q("c"), q("b"), q("a")]))), "cbax");
});

test("a question taken away stays gone, unless the other side changed it", () => {
  const base = form([q("a"), q("b")]);
  assert.equal(ids(mergeForm(base, form([q("a")]), form([q("a", "x"), q("b")]))), "a");
  assert.equal(ids(mergeForm(base, form([q("a", "typed"), q("b")]), form([q("b")]))), "ab");
  assert.equal(ids(mergeForm(base, form([q("a", "typed"), q("b")]), form([q("a")]))), "a");
  assert.equal(ids(mergeForm(base, form([q("b")]), form([q("a", "changed"), q("b")]))), "ab");
});

test("a setting the assistant removed goes, and one the person cleared stays cleared", () => {
  const base = form([], { settings: { logoUrl: "x", coverUrl: "y" } });
  const merged = mergeForm(base, form([], { settings: { logoUrl: "x", coverUrl: "", title: 1 } }), form([], { settings: { coverUrl: "y" } }));
  assert.deepEqual(merged.settings, { coverUrl: "", title: 1 });
});

test("the same values with their keys in another order count as unchanged", () => {
  const base = { title: "A", description: "", fields: [{ id: "a", type: "text", label: "One" }, { id: "b", type: "text" }], settings: { theme: { accent: "#111111", mode: "light" } } };
  const local = { ...base, fields: [base.fields[1]], settings: { theme: { mode: "light", accent: "#111111" } } };
  const remote = { ...base, fields: [{ label: "One", type: "text", id: "a" }, base.fields[1]], settings: { theme: { accent: "#222222", mode: "light" } } };
  const merged = mergeForm(base, local, remote);
  assert.deepEqual(merged.fields.map((field) => field.id), ["b"]);
  assert.equal(merged.settings.theme.accent, "#222222");
});
