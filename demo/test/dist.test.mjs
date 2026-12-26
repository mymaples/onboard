import { test } from "node:test";
import assert from "node:assert/strict";
import { count, isFile, links, PAGES, read, target } from "./pages.mjs";

const NOTE = "Demo with sample data. The full app runs on Django, PostgreSQL and MinIO.";
const loadData = () => import("../dist/demo/data.js");

test("every page exists", () => {
  for (const page of PAGES) assert.ok(isFile(page), page);
});

test("every link is relative and leads to a file, or to one of the two sample sites", () => {
  for (const page of PAGES) {
    const all = links(page);
    assert.ok(all.length > 3, `${page} has links`);
    for (const link of all) {
      if (/^https:\/\/(www\.youtube\.com|en\.wikipedia\.org)\//.test(link)) continue;
      assert.match(link, /^\.\.?\//, `${page}: ${link}`);
      assert.ok(isFile(target(page, link)), `${page}: ${link}`);
    }
  }
});

test("nothing is left of the server side", () => {
  for (const page of PAGES) {
    const html = read(page);
    assert.doesNotMatch(html, /csrf|method="post"|\saction="|login\.js|\/admin\/|type="password"/i, page);
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)/, `${page} has an inline script`);
    assert.doesNotMatch(html, /\son\w+="/, `${page} has an inline handler`);
  }
});

test("every page has the note, a reset button and an icon", () => {
  for (const page of PAGES) {
    const html = read(page);
    assert.equal(html.split(NOTE).length, 2, page);
    assert.equal(count(html, /<button[^>]*data-reset[^>]*>Reset demo<\/button>/g), 1, page);
    assert.equal(count(html, /<link rel="icon"/g), 1, page);
  }
});

test("each page says what it is and where the top folder is", () => {
  const expected = {
    "index.html": ["./", "checklist", ""], "login/index.html": ["../", "login", ""],
    "material/4/index.html": ["../../", "material", "4"], "material/4/quiz/index.html": ["../../../", "quiz", "4"],
  };
  for (const [page, [root, kind, id]] of Object.entries(expected)) {
    const html = read(page);
    assert.ok(html.includes(`<html lang="en" class="demo-pending" data-root="${root}">`), page);
    assert.ok(html.includes(`<body data-page="${kind}" data-material="${id}">`), page);
  }
});

test("the start screen has one button and no login fields", () => {
  const html = read("login/index.html");
  assert.match(html, /<button class="btn primary" type="submit">Start the demo/);
  assert.equal(count(html, /<input/g), 0);
});

test("the checklist has a template for every state, and the popup", () => {
  const html = read("index.html");
  const states = [...html.matchAll(/<template data-row="(\d)" data-status="(\w+)">/g)].map((m) => `${m[1]} ${m[2]}`);
  const expected = [1, 2, 3, 4, 5, 6].flatMap((id) => ["not_started", "viewed", "completed"].map((s) => `${id} ${s}`));
  assert.deepEqual(states.sort(), [...expected, "4 locked"].sort());
  assert.equal(count(html, /<template id="t-congrats">\s*<dialog id="congrats"/g), 1);
});

test("material and quiz pages carry their other states", () => {
  for (const page of PAGES.filter((p) => p !== "login/index.html")) {
    assert.equal(count(read(page), /<template id="t-chip-done">/g), 1, page);
  }
  for (const id of [1, 2, 3, 4, 5, 6]) {
    const html = read(`material/${id}/index.html`);
    assert.equal(count(html, /<template id="t-done-tag">\s*<span class="tag done">/g), 1);
    assert.equal(count(html, /<template id="t-done-dock">\s*<div class="mt-dock"/g), 1);
  }
  for (const id of [4, 5]) {
    const html = read(`material/${id}/quiz/index.html`);
    assert.equal(count(html, /<template id="t-pass">\s*<div class="card center"/g), 1);
    assert.equal(count(html, /<template id="t-fail">\s*<div class="card center"/g), 1);
  }
});

test("every quiz question has an answer that is on the page", async () => {
  const { MATERIALS } = await loadData();
  assert.deepEqual(MATERIALS.map((m) => m.id), [1, 2, 3, 4, 5, 6]);
  for (const [id, questions] of [[4, 3], [5, 4]]) {
    const { quiz } = MATERIALS.find((m) => m.id === id);
    const html = read(`material/${id}/quiz/index.html`);
    assert.equal(quiz.passMark, 80);
    assert.equal(Object.keys(quiz.answers).length, questions);
    assert.equal(count(html, /<fieldset/g), questions);
    for (const [q, choice] of Object.entries(quiz.answers)) assert.match(html, new RegExp(`name="q${q}" value="${choice}"`));
  }
});

test("the first choice is right in every quiz question, and only the quiz pages say so", async () => {
  const { MATERIALS } = await loadData();
  for (const { id, quiz } of MATERIALS.filter((m) => m.quiz)) {
    const html = read(`material/${id}/quiz/index.html`);
    for (const [q, choice] of Object.entries(quiz.answers)) {
      const [, first] = html.match(new RegExp(`name="q${q}" value="(\\d+)"`));
      assert.equal(Number(first), choice, `material ${id}, question ${q}`);
    }
  }
  const TIP = /<p class="demo-tip">Demo tip: the first choice is always the correct answer\.<\/p>/g;
  for (const page of PAGES) assert.equal(count(read(page), TIP), page.includes("/quiz/") ? 1 : 0, page);
});

test("each quiz page carries its own answers", async () => {
  const { MATERIALS } = await loadData();
  for (const { id, quiz } of MATERIALS.filter((m) => m.quiz)) {
    const [, answers] = read(`material/${id}/quiz/index.html`).match(/<form data-action="quiz" data-answers='([^']+)'>/) ?? [];
    assert.ok(answers, `material ${id}`);
    assert.deepEqual(JSON.parse(answers), quiz.answers);
  }
});

test("a new visitor starts part-way, as Ben", async () => {
  const { START } = await loadData();
  assert.deepEqual(START, {
    1: { status: "completed", score: null, passed: null },
    2: { status: "viewed", score: null, passed: null },
    3: { status: "completed", score: null, passed: null },
    5: { status: "viewed", score: 50, passed: false },
  });
  assert.match(read("index.html"), /Ben Okafor/);
  assert.match(read("index.html"), /2 of 6 complete/);
});
