// Assert-based self-check for the A2A shaping and config normalization. Run: node test.mjs
import assert from "node:assert/strict";
import { normalizeConfig, resolveToken } from "./index.js";
import {
  FINAL_STATES,
  newId,
  partsText,
  replyText,
  textMessage,
  unwrapSendResult,
} from "./protocol.js";

// protocol shaping
const message = textMessage("pong request", "ctx-abc");
assert.equal(message.role, "ROLE_USER");
assert.equal(message.contextId, "ctx-abc");
assert.match(message.messageId, /^[0-9a-f]{16}$/);
assert.equal(message.parts[0].text, "pong request");
assert.ok(!("contextId" in textMessage("no thread")));
assert.equal(newId("task-").slice(0, 5), "task-");

assert.equal(unwrapSendResult({ task: { id: "t1" } }).id, "t1");
assert.equal(unwrapSendResult({ message: { parts: [] } }).parts.length, 0);
assert.equal(unwrapSendResult({ id: "bare" }).id, "bare");

assert.equal(
  partsText({
    parts: [{ text: "a" }, { text: "b" }, { mediaType: "image/png" }],
  }),
  "a\nb",
);
assert.equal(partsText({ parts: [{ text: "inside" }] }), "inside");
assert.equal(partsText({}), "");

const task = {
  artifacts: [{ parts: [{ text: "final output" }] }],
  status: {
    state: "TASK_STATE_COMPLETED",
    message: { parts: [{ text: "interim" }] },
  },
};
assert.equal(replyText(task), "final output");
assert.equal(
  replyText({
    status: {
      state: "TASK_STATE_INPUT_REQUIRED",
      message: { parts: [{ text: "which one?" }] },
    },
  }),
  "which one?",
);
assert.equal(
  replyText({ role: "ROLE_AGENT", parts: [{ text: "bare" }] }),
  "bare",
);
assert.equal(replyText(null), "");
assert.ok(
  FINAL_STATES.has("TASK_STATE_COMPLETED") &&
    !FINAL_STATES.has("TASK_STATE_WORKING"),
);

// config normalization
const defaults = normalizeConfig();
assert.equal(defaults.peers.length, 1);
assert.equal(defaults.peers[0].name, "automata");
assert.equal(defaults.defaultPeer, "automata");
assert.equal(defaults.peers[0].path, "/");
assert.equal(defaults.peers[0].tokenEnv, "A2A_OWN_TOKEN");
assert.equal(defaults.peers[0].timeoutMs, 300000);
assert.equal(defaults.pollIntervalMs, 2000);
assert.equal(defaults.pollAttempts, 40);

const configured = normalizeConfig({
  defaultPeer: "ishtar",
  pollIntervalMs: 500,
  pollAttempts: 7.9,
  peers: [
    {
      name: "ishtar",
      url: "http://ishtar:9900",
      path: "rpc",
      token: " t ",
      timeoutMs: 5000,
    },
    { name: "automata", url: "https://automata/" },
  ],
});
assert.equal(configured.defaultPeer, "ishtar");
assert.equal(configured.peers[0].path, "/rpc");
assert.equal(configured.peers[0].token, " t ");
assert.equal(configured.pollAttempts, 7);
assert.throws(
  () => normalizeConfig({ peers: [{ name: "x" }] }),
  /name and url/,
);
assert.equal(normalizeConfig({ peers: "nope" }).peers.length, 1);

// token resolution honors the peer's tokenEnv key name
const envFile = new URL("./test-fixtures.env", import.meta.url).pathname;
import { writeFileSync, rmSync } from "node:fs";
writeFileSync(envFile, "A2A_OWN_TOKEN=from-file\nOTHER_TOKEN=other\n");
assert.equal(
  resolveToken({ token: "literal", tokenEnv: "A2A_OWN_TOKEN" }, envFile),
  "literal",
);
const saved = process.env.OTHER_TOKEN;
process.env.OTHER_TOKEN = "from-env";
assert.equal(
  resolveToken({ token: "", tokenEnv: "OTHER_TOKEN" }, envFile),
  "from-env",
);
if (saved === undefined) delete process.env.OTHER_TOKEN;
else process.env.OTHER_TOKEN = saved;
assert.equal(
  resolveToken({ token: "", tokenEnv: "OTHER_TOKEN" }, envFile),
  "other",
);
assert.equal(
  resolveToken({ token: "", tokenEnv: "MISSING_TOKEN" }, envFile),
  "",
);
rmSync(envFile);

console.log("a2a self-check passed");
