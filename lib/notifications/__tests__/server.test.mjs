// What Forms puts in the suite bell: who hears about it, what it says and where it links.
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";

import { resetWorld } from "../../__tests__/support/harness.mjs";
import { FORM_ID, OWNER_ID, PROJECT_ID, field, makeForm } from "../../__tests__/support/forms.mjs";
import { notifyAssignment, notifyMentions, notifyNewResponse, notifyWebhookFailed } from "../server.js";

const ANN = { id: "a0000000-0000-4000-8000-000000000001", name: "Ann" };
const BEN = "a0000000-0000-4000-8000-000000000002";
const ROW = { id: "r1", respondent_name: "Maya", priority: "Medium" };
const RESPONSES_URL = `/forms/project/${PROJECT_ID}/forms?form=${FORM_ID}&section=responses`;

let db;

beforeEach(() => {
  ({ db } = resetWorld());
});

const sent = () => db.rpcCalls.filter((c) => c.name === "send").map((c) => c.args.p);
const onlySent = () => {
  assert.equal(sent().length, 1);
  return sent()[0];
};
const grant = (user_id, columns = {}) => db.seed("role_grants", { user_id, project_id: PROJECT_ID, status: "active", ...columns });

test("a new response reaches the owner and active members once each", async () => {
  grant(OWNER_ID);
  grant(ANN.id);
  grant(BEN, { status: "revoked" });
  await notifyNewResponse({ form: makeForm(), row: ROW });
  const p = onlySent();
  assert.deepEqual(p.to, { users: [OWNER_ID, ANN.id] });
  assert.equal(p.app, "forms");
  assert.equal(p.type, "response.created");
  assert.equal(p.title, "Maya submitted Demo");
  assert.equal(p.priority, "low");
  assert.equal(p.project_id, PROJECT_ID);
  assert.equal(p.url, `${RESPONSES_URL}&response=r1`);
  assert.equal(p.dedupe_key, "response:r1");
});

test("a high-priority response stands out", async () => {
  await notifyNewResponse({ form: makeForm(), row: { ...ROW, priority: "High" } });
  const p = onlySent();
  assert.equal(p.priority, "high");
  assert.equal(p.tone, "danger");
  assert.equal(p.body, "High-priority response");
});

test("a sensitive name answer never reaches the bell", async () => {
  const form = makeForm({ fields: [field("n", "name", { sensitive: true })] });
  await notifyNewResponse({ form, row: ROW });
  await notifyAssignment({ form, rows: [ROW], assigneeId: BEN, actor: ANN });
  assert.equal(sent().length, 2);
  assert.equal(JSON.stringify(sent()).includes("Maya"), false);
  assert.equal(sent()[0].title, "Someone submitted Demo");
});

test("an assignment names who assigned it and links to the response", async () => {
  await notifyAssignment({ form: makeForm(), rows: [ROW], assigneeId: BEN, actor: ANN });
  const p = onlySent();
  assert.deepEqual(p.to, { users: [BEN] });
  assert.equal(p.title, "Ann assigned you a response");
  assert.equal(p.body, "Maya · Demo");
  assert.equal(p.url, `${RESPONSES_URL}&response=r1`);
  assert.equal(p.actor_id, ANN.id);
});

test("several assignments make one notification for the form", async () => {
  await notifyAssignment({ form: makeForm(), rows: [ROW, { ...ROW, id: "r2" }], assigneeId: BEN, actor: { id: null, name: "An automation" } });
  const p = onlySent();
  assert.equal(p.title, "An automation assigned you 2 responses");
  assert.equal(p.body, "Demo");
  assert.equal(p.url, RESPONSES_URL);
  assert.equal("actor_id" in p, false);
});

test("nobody is told about their own assignment or mention, or about nothing", async () => {
  const form = makeForm();
  await notifyAssignment({ form, rows: [ROW], assigneeId: ANN.id, actor: ANN });
  await notifyAssignment({ form, rows: [ROW], assigneeId: null, actor: ANN });
  await notifyAssignment({ form, rows: [], assigneeId: BEN, actor: ANN });
  await notifyMentions({ form, row: ROW, comment: { body: "hi", mentions: [ANN.id] }, actor: ANN });
  assert.equal(sent().length, 0);
});

test("a mention quotes one short line of the comment", async () => {
  await notifyMentions({ form: makeForm(), row: ROW, comment: { body: `Look\n\n${"x".repeat(500)}`, mentions: [ANN.id, BEN] }, actor: ANN });
  const p = onlySent();
  assert.deepEqual(p.to, { users: [BEN] });
  assert.equal(p.title, "Ann mentioned you on Demo");
  assert.equal(p.body.length, 140);
  assert.match(p.body, /^Look x+…$/);
  assert.equal(JSON.stringify(p).includes("x".repeat(200)), false, "the full comment isn't stored");
});

test("a failing webhook alerts the owner and links to integrations", async () => {
  await notifyWebhookFailed({ form: makeForm(), deliveryId: "d1", reason: "HTTP 410" });
  const p = onlySent();
  assert.deepEqual(p.to, { users: [OWNER_ID] });
  assert.equal(p.body, "HTTP 410");
  assert.equal(p.url, `/forms/project/${PROJECT_ID}/forms?form=${FORM_ID}&section=integrations`);
});

test("a failed send is logged, never thrown, and an unconfigured server sends nothing", async () => {
  db.rpcs.send = () => ({ data: null, error: { message: "boom" } });
  assert.equal(await notifyNewResponse({ form: makeForm(), row: ROW }), null);
  ({ db } = resetWorld({ database: false }));
  assert.equal(await notifyNewResponse({ form: makeForm(), row: ROW }), null);
  assert.equal(sent().length, 0);
});
