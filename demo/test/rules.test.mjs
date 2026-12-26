import { test } from "node:test";
import assert from "node:assert/strict";
import { completeMaterial, lockedIds, openMaterial, submitQuiz, summary } from "../src/rules.js";

const M = [
  { id: 1, chapter: 1, locked: false, quiz: null },
  { id: 2, chapter: 1, locked: false, quiz: null },
  { id: 3, chapter: 1, locked: false, quiz: null },
  { id: 4, chapter: 1, locked: true, quiz: { passMark: 80, answers: { 1: 2, 2: 5, 3: 8 } } },
  { id: 5, chapter: 2, locked: false, quiz: { passMark: 80, answers: { 4: 11, 5: 14, 6: 17, 7: 19 } } },
];
const done = { status: "completed", score: null, passed: null };
const viewed = { status: "viewed", score: null, passed: null };
const allRight = { 4: "11", 5: "14", 6: "17", 7: "19" }; // strings, as a form sends them
const threeRight = { ...allRight, 7: "20" };
const passed5 = { 5: { status: "completed", score: 100, passed: true } };

test("4 stays locked while 2 is only viewed", () => {
  assert.deepEqual(lockedIds(M, { 1: done, 2: viewed, 3: done }), [4]);
});
test("4 opens once 1, 2 and 3 are completed", () => {
  assert.deepEqual(lockedIds(M, { 1: done, 2: done, 3: done }), []);
});
test("a completed locked item stays open", () => {
  assert.deepEqual(lockedIds(M, { 4: done }), []);
});
test("a locked or unknown item can't be opened", () => {
  assert.equal(openMaterial(M, {}, 4), null);
  assert.equal(openMaterial(M, {}, 99), null);
});
test("opening marks a new item viewed and leaves the input alone", () => {
  const before = {};
  assert.deepEqual(openMaterial(M, before, 1), { 1: viewed });
  assert.deepEqual(before, {});
});
test("opening keeps a completed item completed", () => {
  assert.deepEqual(openMaterial(M, { 1: done }, 1), { 1: done });
});
test("completing an opened item", () => {
  assert.deepEqual(completeMaterial(M, { 1: viewed }, 1), { 1: done });
});
test("an unopened item can't be completed", () => {
  assert.deepEqual(completeMaterial(M, {}, 1), {});
});
test("a quiz item can't be completed by the button", () => {
  assert.deepEqual(completeMaterial(M, { 5: viewed }, 5), { 5: viewed });
});
test("a locked quiz can't be submitted", () => {
  assert.equal(submitQuiz(M, {}, 4, {}), null);
});
test("3 of 4 is 75 and fails", () => {
  const r = submitQuiz(M, {}, 5, threeRight);
  assert.deepEqual([r.score, r.passed], [75, false]);
  assert.deepEqual(r.progress, { 5: { status: "viewed", score: 75, passed: false } });
});
test("4 of 4 passes and completes", () => {
  const r = submitQuiz(M, {}, 5, allRight);
  assert.deepEqual([r.score, r.passed], [100, true]);
  assert.deepEqual(r.progress, passed5);
});
test("a failed retake keeps the pass", () => {
  const r = submitQuiz(M, passed5, 5, {});
  assert.deepEqual([r.score, r.passed], [0, false]);
  assert.deepEqual(r.progress, passed5);
});
test("summary counts completed items", () => {
  assert.deepEqual(summary(M, { 1: done, 2: viewed }), { done: 1, total: 5 });
});
