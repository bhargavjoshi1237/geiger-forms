import test from "node:test";
import assert from "node:assert/strict";

import { GROUPS } from "@/lib/agent/groups";
import { INSTRUCTIONS } from "@/lib/agent/instructions";
import { PAGE_TOOLS, SERVER_TOOLS, TOOLS, VERSION } from "@/lib/agent/tools";
import { SCREENS, findScreen } from "@/lib/ai_builder/sections";

test("every tool is described and closed to unknown fields", () => {
  assert.deepEqual(SERVER_TOOLS.map((tool) => tool.name), ["read_form", "list_forms", "find_settings", "read_settings", "read_link", "read_colours", "update_basics", "update_questions", "update_outcomes", "update_settings", "update_design", "place_picture", "save_version"]);
  assert.deepEqual(PAGE_TOOLS.map((tool) => tool.name), ["ask_options", "open_screen", "show_section", "look_at_page", "take_pictures", "offer_version", "offer_publish"]);
  for (const tool of TOOLS) {
    assert.deepEqual(Object.keys(tool), ["name", "description", "input_schema"]);
    assert.equal(tool.input_schema.additionalProperties, false);
    for (const [key, property] of Object.entries(tool.input_schema.properties)) {
      assert.ok(property.type && property.description, `${tool.name}.${key}`);
      if (property.enum) assert.ok(property.enum.every((value) => value !== "") && new Set(property.enum).size === property.enum.length, `${tool.name}.${key}`);
    }
  }
  assert.ok(JSON.stringify(TOOLS).length < 34_000, `${JSON.stringify(TOOLS).length}`);
  assert.match(VERSION, /^[0-9a-f]{12}$/);
});

test("the assistant has no way to publish, or change who can open the form or hears about it", () => {
  const all = JSON.stringify(SERVER_TOOLS.map((tool) => tool.input_schema.properties));
  assert.doesNotMatch(all, /"(access|password|webhooks?|notifications?|visibility|customCss)"/);
  const places = GROUPS.flatMap((group) => group.fields.map((field) => field.at[0]));
  for (const key of ["status", "password", "webhooks", "access", "notifications", "payment"]) assert.ok(!places.includes(key), key);
});

test("sections come from the editor's own list", () => {
  assert.deepEqual(PAGE_TOOLS.find((tool) => tool.name === "open_screen").input_schema.properties.section.enum, SCREENS.map((screen) => screen.key));
  for (const group of GROUPS) assert.ok(findScreen(group.section), `${group.id}: ${group.section}`);
});

test("the instructions are the same for everyone and follow their own rules", () => {
  assert.doesNotMatch(INSTRUCTIONS, /\b20\d\d\b|\$\{|—|–/);
  assert.doesNotMatch(JSON.stringify(TOOLS), /—|–/);
  const fields = new Set(Object.keys(SERVER_TOOLS.find((tool) => tool.name === "update_questions").input_schema.properties.add.items.properties));
  for (const [name] of INSTRUCTIONS.matchAll(/\b[a-z]+_[a-z]+\b/g)) assert.ok(fields.has(name) || TOOLS.some((tool) => tool.name === name), name);
});
