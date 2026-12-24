// Self-check: repo parsing, config validation, snapshot shaping, gh resolution.
import assert from "node:assert/strict";
import {
  normalizeConfig,
  parseRepo,
  resolveGh,
  shapeRepository,
} from "./index.js";

assert.deepEqual(parseRepo("shikanime-labs/skills"), {
  spec: "shikanime-labs/skills",
  owner: "shikanime-labs",
  name: "skills",
});
assert.deepEqual(parseRepo("https://github.com/shikanime-labs/manifests"), {
  spec: "shikanime-labs/manifests",
  owner: "shikanime-labs",
  name: "manifests",
});
assert.throws(() => parseRepo("skills"), /owner\/name/);
assert.throws(() => parseRepo("a/b/c"), /owner\/name/);
assert.throws(() => parseRepo(5), /must be a string/);

assert.deepEqual(normalizeConfig({}).repos, []);
assert.equal(normalizeConfig({}).intervalSeconds, 30);
assert.throws(() => normalizeConfig({ repos: "x" }), /repos must be an array/);
assert.throws(
  () => normalizeConfig({ intervalSeconds: 1 }),
  /between 10 and 3600/,
);
assert.throws(() => normalizeConfig({ ghCommand: 5 }), /must be a string/);

assert.deepEqual(shapeRepository("o/r", null), {
  spec: "o/r",
  ok: false,
  error: "repository not found or not visible",
});
assert.deepEqual(
  shapeRepository("o/r", { nameWithOwner: "o/r", mergeQueue: null }),
  {
    spec: "o/r",
    ok: true,
    queue: null,
  },
);
const shaped = shapeRepository("o/r", {
  nameWithOwner: "o/r",
  mergeQueue: {
    configuration: { mergeMethod: "SQUASH" },
    entries: {
      totalCount: 1,
      edges: [
        {
          node: {
            state: "AWAITING_CHECKS",
            position: 1,
            enqueuedAt: "2026-12-24T12:00:00Z",
            estimatedTimeToMerge: 120,
            pullRequest: {
              number: 7,
              title: "Ship it",
              url: "https://github.com/o/r/pull/7",
              isDraft: false,
              author: { login: "octocat" },
            },
          },
        },
      ],
    },
  },
});
assert.equal(shaped.queue.mergeMethod, "SQUASH");
assert.equal(shaped.queue.totalCount, 1);
assert.deepEqual(shaped.queue.entries[0], {
  state: "AWAITING_CHECKS",
  position: 1,
  enqueuedAt: "2026-12-24T12:00:00Z",
  estimatedTimeToMerge: 120,
  number: 7,
  title: "Ship it",
  url: "https://github.com/o/r/pull/7",
  author: "octocat",
  isDraft: false,
});

// an existing absolute path is honored as-is
assert.equal(resolveGh(process.execPath), process.execPath);

console.log("ok");
