// build.py asks the real Django code for its answers and writes them to .build/parity.json.
// If a rule changes in web/core, these tests fail until src/rules.js matches.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lockedIds, submitQuiz } from "../src/rules.js";

const load = async () => ({
  ...(await import("../dist/demo/data.js")),
  parity: JSON.parse(readFileSync(new URL("../.build/parity.json", import.meta.url), "utf8")),
});
const completed = (ids) => Object.fromEntries(ids.map((id) => [id, { status: "completed", score: null, passed: null }]));

test("locks match Django in all 64 cases", async () => {
  const { MATERIALS, parity } = await load();
  assert.equal(parity.locks.length, 64);
  for (const c of parity.locks) assert.deepEqual(lockedIds(MATERIALS, completed(c.completed)), c.locked, JSON.stringify(c));
});

test("scores, results and saved status match Django in all 108 quiz cases, and on a failed retake", async () => {
  const { MATERIALS, parity } = await load();
  assert.equal(parity.quizzes.length, 108 + 2);
  for (const c of parity.quizzes) {
    const before = { ...completed([1, 2, 3]), ...(c.before ? { [c.material]: c.before } : {}) };
    const r = submitQuiz(MATERIALS, before, c.material, c.answers);
    assert.deepEqual({ score: r.score, passed: r.passed, saved: r.progress[c.material] },
      { score: c.score, passed: c.passed, saved: c.saved }, JSON.stringify(c));
  }
});
