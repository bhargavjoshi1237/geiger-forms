import test from "node:test";
import assert from "node:assert/strict";

import { THEME_PRESETS } from "@/lib/forms/design-options";
import { GROUPS } from "@/lib/agent/groups";
import { SERVER_TOOLS } from "@/lib/agent/tools";
import { FORM, formRow, setup } from "./world.mjs";

async function refused(result, pattern, t) {
  const { content, isError, row, change } = await result;
  assert.equal(isError, true, content);
  assert.match(content, pattern);
  assert.equal(row, null);
  assert.equal(change, null);
  if (t) assert.equal(t.db.tables.agent_changes.length, 0);
}

async function saved(result) {
  const answer = await result;
  assert.equal(answer.isError, false, answer.content);
  return answer;
}

test("someone who can't edit can read and is told why nothing changed", async () => {
  const t = setup({ role: { canEdit: false } });
  await saved(t.run("read_form", {}));
  for (const [name, input] of [["update_basics", { title: "X" }], ["update_questions", { remove: ["why"] }], ["update_settings", { id: "form.ending", values: { title: "X" } }], ["update_design", { mode: "light" }], ["save_version", { name: "X" }]]) {
    await refused(t.run(name, input), /role can't edit/, t);
  }
  assert.equal(t.row().title, "Demo request");
});

test("someone outside the form, or using another person's chat, gets nothing", async () => {
  await assert.rejects(setup({ role: { member: false } }).run("read_form", {}), { status: 404 });
  const t = setup();
  await assert.rejects(t.send({ id: "x", name: "read_form", input: {} }, { sessionId: "nope" }), { status: 404 });
  await assert.rejects(t.send({ id: "x", name: "read_form", input: {} }, { sessionId: FORM }), { status: 404 });
  await assert.rejects(t.send({ id: "x" }), { status: 400 });
});

test("broken calls are answered in words the assistant can act on", async () => {
  const t = setup();
  await refused(t.run("update_questions", { INVALID_JSON: '{"add":[' }), /cut off.*update_questions again/, t);
  await refused(t.run("update_basics", { status: "Published" }), /doesn't take "status"/, t);
  await refused(t.run("update_basics", {}), /Say what to change/, t);
  await refused(t.run("update_basics", { title: " " }), /needs a title/, t);
  await refused(t.run("delete_form", {}), /no tool called "delete_form"/, t);
  await refused(t.run("ask_options", { question: "?" }), /runs in the page/, t);
});

test("read_form tells everything needed to edit, and nothing about people", async () => {
  const t = setup({ patch: { response_count: 3, metadata: { secret: "no" } }, settings: { closeDate: "2027-02-01", webhooks: [{ url: "https://hook.example" }], password: "hunter2", notifyEmails: ["boss@example.com"] } });
  const { content } = await saved(t.run("read_form", {}));
  assert.match(content, /Status: Draft.*3 responses/);
  assert.match(content, /Today is 2026-12-30, a Wednesday/);
  assert.match(content, /\[size\].*\(select\).*choices: 1 to 10 \| 11 to 50 \| More \(10 points\)/);
  assert.match(content, /\[p2\].*Details/);
  assert.match(content, /2027-02-01/);
  assert.doesNotMatch(content, /hunter2|boss@|hook\.example|"no"/);
});

test("a long form is read in parts, with every question named", async () => {
  const fields = Array.from({ length: 150 }, (_, i) => ({ id: `q${i}`, type: "text", title: `Question ${i}`, label: `Question ${i} ${"word ".repeat(40)}` }));
  const t = setup({ fields });
  const { content } = await saved(t.run("read_form", {}));
  assert.ok(content.length < 12_000);
  const offset = Number(/offset (\d+)/.exec(content)[1]);
  assert.ok(offset > 5);
  const next = await saved(t.run("read_form", { offset }));
  assert.match(next.content, new RegExp(`^\\[q${offset}\\]`));
  assert.match((await t.run("read_form", { offset: 999 })).content, /only 150/);
});

test("other forms can be read only inside the project", async () => {
  const other = { ...formRow({ title: "Old survey", status: "Published" }), id: "66666666-6666-4666-8666-666666666666" };
  const foreign = { ...formRow({ title: "Foreign" }), id: "77777777-7777-4777-8777-777777777777", project_id: "88888888-8888-4888-8888-888888888888" };
  const t = setup({ forms: [other, foreign] });
  const list = (await saved(t.run("list_forms", {}))).content;
  assert.match(list, /Old survey, Published/);
  assert.match(list, /Demo request.*\(this form\)/);
  assert.doesNotMatch(list, /Foreign/);
  assert.match((await saved(t.run("read_form", { formId: other.id }))).content, /as reference/);
  await refused(t.run("read_form", { formId: foreign.id }), /no form with that id/);
  await refused(t.run("read_form", { formId: "zzz" }), /no form with that id/);
});

test("questions are added, changed, moved and removed in one call, and undone as one", async () => {
  const t = setup();
  const before = structuredClone(t.row());
  const { content, change } = await saved(t.run("update_questions", {
    add: [
      { type: "select", ref: "pet", after: "email", label: "Do you have a pet?", options: ["Yes", "No"], required: true },
      { type: "text", label: "What is it called?", show_when: { rules: [{ question: "pet", is: "is", value: "yes" }] } },
    ],
    change: [{ id: "name", label: "Full name" }],
    remove: ["why"],
  }));
  const fields = t.fields();
  assert.deepEqual(fields.map((field) => field.label || field.title), ["Full name", "Your email", "Do you have a pet?", "What is it called?", "How big is your team?", "Details"]);
  const [pet, called] = fields.slice(2, 4);
  assert.deepEqual(pet.options, ["Yes", "No"]);
  assert.equal(called.conditions[0].value, "Yes");
  assert.ok([pet.title, pet.id].includes(called.conditions[0].field ?? called.conditions[0].fieldId), JSON.stringify(called.conditions));
  assert.ok(content.includes(`[${pet.id}]`));
  assert.equal(change.section, "questions");
  await t.undo([change.id]);
  assert.deepEqual(t.row().schema, before.schema);
});

test("question edits that can't work change nothing and say why", async () => {
  const t = setup();
  await refused(t.run("update_questions", { change: [{ id: "nope", label: "X" }] }), /nope/, t);
  await refused(t.run("update_questions", { add: [{ type: "select", label: "Pick one" }] }), /choice|options/i, t);
  await refused(t.run("update_questions", { add: [{ type: "text", label: "X", show_when: { rules: [{ question: "size", is: "is", value: "Huge" }] } }] }), /no choice "Huge"/, t);
  await refused(t.run("update_questions", { add: [{ type: "magic", label: "X" }] }), /must be one of/, t);
  await refused(t.run("update_questions", {}), /./, t);
});

test("every settings group reads and refuses unknown fields", async () => {
  const t = setup();
  for (const group of GROUPS) {
    assert.match((await saved(t.run("read_settings", { ids: [group.id] }))).content, new RegExp(group.title));
    await refused(t.run("update_settings", { id: group.id, values: { nope: 1 } }), /nope/, t);
  }
  const { change } = await saved(t.run("update_settings", { id: "form.ending", values: { title: "All done" } }));
  assert.equal(t.row().settings.thankYouTitle, "All done");
  assert.equal(change.section, "ending");
  assert.match((await t.run("update_settings", { id: "form.ending", values: { title: "All done" } })).content, /already set that way/);
});

test("only real dates are accepted for opening and closing", async () => {
  const t = setup();
  await refused(t.run("update_settings", { id: "form.schedule", values: { closes: "2027-02-31" } }), /date/i, t);
  await saved(t.run("update_settings", { id: "form.schedule", values: { closes: "2027-02-28" } }));
  assert.equal(t.row().settings.closeDate, "2027-02-28");
});

test("outcomes follow answers and the score", async () => {
  const byScore = { name: "Top score", when: { rules: [{ question: "score", is: "at least", value: "10" }] } };
  await refused(setup().run("update_outcomes", { add: [byScore] }), /Scoring is off.*form\.scoring/);
  const t = setup({ settings: { scoringEnabled: true } });
  await saved(t.run("update_outcomes", { add: [{ name: "Good fit", when: { rules: [{ question: "size", is: "is", value: "More" }] }, priority: "High", ending: { title: "Let's talk" } }, byScore] }));
  const { branches, branchingEnabled } = t.row().settings;
  assert.equal(branchingEnabled, true);
  assert.deepEqual(branches.map((branch) => branch.name), ["Good fit", "Top score"]);
  assert.equal(branches[0].ending.title, "Let's talk");
  assert.match((await t.run("read_form", {})).content, /Outcomes \(on\)/);
});

test("the design takes a theme and single choices, and refuses what isn't a colour", async () => {
  const t = setup();
  for (const { id } of THEME_PRESETS) assert.equal((await t.run("update_design", { theme: id })).isError, false, id);
  await saved(t.run("update_design", { mode: "light", accent: "#0ea5e9" }));
  assert.equal(t.row().settings.theme.accent, "#0ea5e9");
  assert.equal(t.row().settings.theme.mode, "light");
  await refused(t.run("update_design", { accent: "red" }), /./);
  await refused(t.run("update_design", { mode: "neon" }), /must be one of/);
});

const WITH_PICTURES = { sideImageUrl: "https://cdn.example.com/side.png", coverUrl: "https://cdn.example.com/cover.png", theme: { background: { type: "image", image: "https://cdn.example.com/back.png" } } };

test("every choice the design tool offers can be set", async () => {
  const { properties } = SERVER_TOOLS.find((tool) => tool.name === "update_design").input_schema;
  for (const [key, { enum: choices = [] }] of Object.entries(properties)) {
    for (const value of choices) {
      const { isError, content } = await setup({ settings: WITH_PICTURES }).run("update_design", { [key]: value });
      assert.equal(isError, false, `${key} ${value}: ${content}`);
    }
  }
});

test("a picture from a link goes where it was asked to", async () => {
  const t = setup();
  const link = "https://cdn.example.com/photo.png";
  await saved(t.run("place_picture", { link, place: "logo" }));
  assert.equal(t.row().settings.logoUrl, link);
  await saved(t.run("place_picture", { link, place: "cover" }));
  assert.equal(t.row().settings.coverUrl, link);
  await saved(t.run("place_picture", { link, place: "form", after: "email", alt: "A photo" }));
  const picture = t.fields()[2];
  assert.deepEqual([picture.type, picture.config.url], ["image", link]);
  await refused(t.run("place_picture", { link: "javascript:alert(1)", place: "logo" }), /./);
  await refused(t.run("place_picture", { place: "logo" }), /./);
});

test("settings are found in plain words", async () => {
  const t = setup();
  const find = async (search) => (await saved(t.run("find_settings", { search }))).content;
  assert.match(await find("close date"), /form\.schedule/);
  assert.match(await find("thank you message"), /form\.ending/);
  assert.match(await find("button colour"), /accent/);
  assert.match(await find("upload a file"), /^file:/m);
  assert.match(await find("email notification"), /only the person can change this.*"notifications"/s);
  assert.match(await find("payment"), /"gateways"/);
  assert.match(await find("xyzzy"), /Nothing matches/);
});

test("the same call sent twice is one change, and its id can't be reused", async () => {
  const t = setup();
  const call = { id: "call-same", name: "update_basics", input: { title: "New" } };
  const first = await t.send(call);
  const again = await t.send(call);
  assert.equal(again.change.id, first.change.id);
  assert.equal(t.db.tables.agent_changes.length, 1);
  await refused(t.send({ ...call, input: { title: "Other" } }), /already used/);
});

test("an edit made at the same moment is never lost", async () => {
  let once = true;
  const t = setup({ beforeSave: (tables) => { if (once) { once = false; tables.forms[0].schema.fields.push({ id: "mine", type: "text", title: "Mine" }); } } });
  await saved(t.run("update_questions", { add: [{ type: "text", label: "Theirs" }] }));
  assert.deepEqual(t.fields().slice(-2).map((field) => field.title), ["Mine", "Theirs"]);
  let n = 0;
  const busy = setup({ beforeSave: (tables) => { tables.forms[0].title = `Edit ${(n += 1)}`; } });
  await refused(busy.run("update_basics", { title: "X" }), /Someone else is editing/, busy);
});

test("undo leaves what was changed again since", async () => {
  const t = setup();
  const a = (await saved(t.run("update_basics", { title: "One" }))).change;
  const b = (await saved(t.run("update_basics", { title: "Two" }))).change;
  const alone = await t.undo([a.id]);
  assert.deepEqual(alone.undone, []);
  assert.match(alone.skipped[0].reason, /changed again/);
  const both = await t.undo([a.id, b.id]);
  assert.equal(both.undone.length, 2);
  assert.equal(t.row().title, "Demo request");
  await assert.rejects(t.undo([]), { status: 400 });
});

test("a version keeps the form now, or as it was before some changes", async () => {
  const t = setup();
  const { change } = await saved(t.run("update_basics", { description: "New words" }));
  assert.match((await t.run("save_version", { name: "Final" })).content, /Version 1\./);
  const kept = await t.keep([change.id]);
  assert.equal(kept.number, 2);
  assert.deepEqual(t.db.tables.versions.map((version) => [version.label, version.notes, version.author]), [["v1.0", "Final", "Jo"], ["v2.0", "Before", "Jo"]]);
});

test("a published form's change says people see it", async () => {
  const t = setup({ patch: { status: "Published" } });
  assert.match((await saved(t.run("update_basics", { title: "Live" }))).content, /people can see this now/);
});

test("a detail written beside the other fields of a question still counts", async () => {
  const t = setup();
  const { change } = await saved(t.run("update_questions", { add: [{ type: "multiselect", label: "Sessions", options: ["A", "B", "C"], min_choices: 1, max_choices: 2 }] }));
  assert.ok(change);
  assert.deepEqual(t.row().schema.fields.at(-1).validation, { minSelect: 1, maxSelect: 2 });
  await refused(setup().run("update_questions", { add: [{ type: "text", label: "X", max_choices: 2 }] }), /doesn't take "max_choices"/);
});

test("an ending that names a question the form doesn't have says so", async () => {
  const t = setup();
  const { content } = await saved(t.run("update_settings", { id: "form.ending", values: { title: "Thank you, {nickname}!" } }));
  assert.match(content, /The ending uses \{nickname\}, which isn't the name of a question/);
  assert.match((await saved(t.run("read_form", {}))).content, /To fix before it's published[\s\S]*\{nickname\}/);
});
