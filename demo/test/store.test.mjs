import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../src/store.js";

const START = { 1: { status: "completed", score: null, passed: null } };
const LATER = { ...START, 2: { status: "viewed", score: null, passed: null } };
const KEY = "onboard-demo-v1";

// The parts of localStorage the store uses, backed by a Map.
function memory(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
    keys: () => [...map.keys()],
  };
}

test("a first visit is not started, with the starting progress", () => {
  assert.deepEqual(createStore(memory(), START).load(), { started: false, progress: START });
});
test("saved progress comes back", () => {
  const storage = memory();
  createStore(storage, START).save({ started: true, progress: LATER });
  assert.deepEqual(createStore(storage, START).load(), { started: true, progress: LATER });
});
test("damaged saved data gives the starting state", () => {
  for (const bad of ["{oops", "null", "[]", '"text"', '{"started":true}', '{"started":true,"progress":[]}',
    '{"started":true,"progress":{"1":{"status":"unheard-of"}}}', '{"started":true,"progress":{"1":null}}']) {
    assert.deepEqual(createStore(memory({ [KEY]: bad }), START).load(), { started: false, progress: START }, bad);
  }
});
test("blocked storage counts as started and never throws", () => {
  const blocked = () => { throw new Error("blocked"); };
  const throwing = { getItem: blocked, setItem: blocked, removeItem: blocked, key: blocked, get length() { return blocked(); } };
  const readOnly = { ...memory(), length: 0, setItem: blocked }; // full, or a private window that refuses writes
  for (const storage of [null, throwing, readOnly]) {
    const store = createStore(storage, START);
    store.save({ started: true, progress: LATER });
    store.reset();
    assert.deepEqual(store.load(), { started: true, progress: START });
  }
});
test("reset clears progress and the popup's memory, and nothing else", () => {
  const storage = memory({ "onboard-congrats-v2-3-6": "1", "onboard-congrats-v2-9-6": "1", theme: "dark" });
  const store = createStore(storage, START);
  store.save({ started: true, progress: LATER });
  store.reset();
  assert.deepEqual(store.load(), { started: true, progress: START });
  assert.deepEqual(storage.keys().sort(), [KEY, "theme"].sort());
});
