import { expect, test as base } from "@playwright/test";
import { MATERIALS, START } from "../dist/demo/data.js";
import { startServer } from "../serve.mjs";

// Firefox's own remarks: downloads it cancelled because the page was left, and notes about its internals.
// A file that is really missing is still caught below, by its response.
const FIREFOX_NOTES = /status=2152398850|Loading failed for the|microtasks on this page was reordered|Layout was forced before/;

// Every test also fails on any console error, script error or file that doesn't load.
const test = base.extend({
  expectErrors: [false, { option: true }],
  page: async ({ page, browserName, expectErrors }, use) => {
    const problems = [];
    page.on("console", (m) => {
      if (!["error", "warning"].includes(m.type()) || (browserName === "firefox" && FIREFOX_NOTES.test(m.text()))) return;
      problems.push(`console: ${m.text()}`);
    });
    page.on("pageerror", (e) => problems.push(`script: ${e.message}`));
    page.on("response", (r) => { if (r.status() >= 400) problems.push(`${r.status()}: ${r.url()}`); });
    // The two sample sites are replaced, so results don't depend on the network.
    await page.route(/^https:\/\/(www\.youtube\.com|en\.wikipedia\.org)\//, (route) =>
      route.fulfill({ contentType: "text/html", body: "<!doctype html><title>stub</title><p>stub</p>" }));
    await use(page);
    if (!expectErrors) expect(problems).toEqual([]);
  },
});

const KEY = "onboard-demo-v1";
/** Safari logs an error when a page is left while its PDF is still loading. Visitors don't see it. */
const pdfLoaded = (page, pages) => expect(page.locator("#pdfview canvas")).toHaveCount(pages);
const chip = (page) => page.locator(".topbar .chip");
const done = { status: "completed", score: null, passed: null };
const viewed = { ...done, status: "viewed" };
/** Visible isn't enough: until demo.css arrives nothing is painted, but the tool already calls the page visible. */
async function checklistReady(page) {
  await expect(page.getByRole("heading", { name: "Your onboarding checklist" })).toBeVisible();
  await expect(page.locator("html")).not.toHaveClass(/demo-pending/);
}
async function rowStates(page) {
  await checklistReady(page);
  return page.locator(".cl-rows > li").evaluateAll((items) => items.map((li) =>
    li.querySelector(".locked") ? "locked" : { "is-done": "completed", "is-viewed": "viewed", "is-new": "not_started" }[li.querySelector(".st").classList[1]]));
}
const START_ROWS = ["completed", "viewed", "completed", "locked", "viewed", "not_started"];

/** Opens the checklist as a visitor who has already started, with this progress. */
async function begin(page, progress = START) {
  await page.goto("login/");
  await page.evaluate(([k, p]) => localStorage.setItem(k, JSON.stringify({ started: true, progress: p })), [KEY, progress]);
  await page.goto("./");
  await checklistReady(page);
}
/** Fills in a quiz with this many right answers and submits it. */
async function answer(page, id, right) {
  const { answers } = MATERIALS.find((m) => m.id === id).quiz;
  for (const [i, [q, choice]] of Object.entries(answers).entries()) {
    const options = page.locator(`input[name="q${q}"]`);
    if (i < right) await page.locator(`input[name="q${q}"][value="${choice}"]`).check();
    else await options.nth((await options.evaluateAll((all, c) => all.findIndex((o) => o.value !== c), String(choice)))).check();
  }
  await page.getByRole("button", { name: "Submit answers" }).click();
}
async function markComplete(page, id) {
  await page.goto(`material/${id}/`);
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(page).toHaveURL(/\/demos\/onboard\/$/);
}
/** From the starting state, through every page a visitor needs. */
async function finishEverything(page) {
  await markComplete(page, 2);
  await page.goto("material/4/quiz/");
  await answer(page, 4, 3);
  await page.goto("material/5/quiz/");
  await answer(page, 5, 4);
  await markComplete(page, 6);
}

test("the start screen opens the part-way checklist", async ({ page }) => {
  await page.goto("./");
  await expect(page).toHaveURL(/\/demos\/onboard\/login\/$/);
  await page.getByRole("button", { name: "Start the demo" }).click();
  await expect(page.getByText("Signing you in…")).toBeVisible();
  await expect(page).toHaveURL(/\/demos\/onboard\/$/);
  await expect(chip(page)).toContainText("2 of 6 complete");
  expect(await rowStates(page)).toEqual(START_ROWS);
  await expect(page.locator(".cl-sec-h .tag")).toHaveText(["2 / 4 done", "0 / 2 done"]);
});

test("finishing the floor plan unlocks the handbook", async ({ page }) => {
  await begin(page);
  await expect(page.getByRole("link", { name: /Employee handbook check/ })).toHaveCount(0);
  await page.getByRole("link", { name: /Office floor plan/ }).click();
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(chip(page)).toContainText("3 of 6 complete");
  await expect(page.locator(".cl-sec-h .tag").first()).toHaveText("3 / 4 done");
  await page.getByRole("link", { name: /Employee handbook check/ }).click();
  await expect(page.getByRole("link", { name: "Take the quiz" })).toBeVisible();
  await pdfLoaded(page, 2);
});

test("a PDF must be scrolled to the end before it can be completed", async ({ page }) => {
  await begin(page, { ...START, 1: viewed });
  await page.getByRole("link", { name: /Welcome to Acme/ }).click();
  await pdfLoaded(page, 3);
  const button = page.getByRole("button", { name: "Mark complete" });
  await expect(button).toBeDisabled();
  await page.locator("#pdfview").evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(button).toBeEnabled();
  await button.click();
  await expect(chip(page)).toContainText("2 of 6 complete");
});

test("a finished item says so, and leads back", async ({ page }) => {
  await begin(page);
  await page.getByRole("link", { name: /Welcome to Acme/ }).click();
  await expect(page.locator(".mt-main .tag")).toHaveText("Completed");
  await expect(page.locator(".mt-dock")).toContainText("Completed");
  await expect(page.getByRole("button", { name: "Mark complete" })).toHaveCount(0);
  await page.getByRole("link", { name: "Back to checklist" }).click();
  await expect(page).toHaveURL(/\/demos\/onboard\/$/);
});

test("the video and the web page open in their frames and can be completed", async ({ page }) => {
  await begin(page, { ...START, 3: viewed });
  for (const [id, host] of [[3, "www.youtube.com"], [6, "en.wikipedia.org"]]) {
    await page.goto(`material/${id}/`);
    await expect(page.frameLocator("iframe").getByText("stub")).toBeVisible();
    expect(new URL(await page.locator("iframe").getAttribute("src")).host).toBe(host);
    await page.getByRole("button", { name: "Mark complete" }).click();
  }
  await expect(chip(page)).toContainText("3 of 6 complete");
});

test("failing and then passing a quiz", async ({ page }) => {
  await begin(page);
  await page.getByRole("link", { name: /Passwords & phishing/ }).click();
  await pdfLoaded(page, 2);
  await page.getByRole("link", { name: "Take the quiz" }).click();
  await answer(page, 5, 3);
  await expect(page.getByText("Not passed")).toBeVisible();
  await expect(page.getByRole("heading")).toContainText("75%");
  await expect(page.getByRole("heading")).toBeFocused();
  await expect(page).toHaveTitle(/^Result — /);
  await page.getByRole("link", { name: "Retake quiz" }).click();
  await answer(page, 5, 4);
  await expect(page.getByRole("heading")).toContainText("100%");
  await expect(chip(page)).toContainText("3 of 6 complete");
  await page.getByRole("link", { name: "Back to checklist" }).click();
  expect((await rowStates(page))[4]).toBe("completed");
});

test("following the tip passes both quizzes", async ({ page }) => {
  await begin(page);
  await markComplete(page, 2); // unlocks the handbook quiz
  for (const id of [4, 5]) {
    await page.goto(`material/${id}/quiz/`);
    await expect(page.getByText("Demo tip: the first choice is always the correct answer.")).toBeVisible();
    for (const question of await page.getByRole("group").all()) await question.getByRole("radio").first().check();
    await page.getByRole("button", { name: "Submit answers" }).click();
    await expect(page.getByRole("heading")).toContainText("100%");
  }
});

test("an older answer list kept by the browser doesn't change the score", async ({ page }) => {
  const older = MATERIALS.map((m) => m.quiz
    ? { ...m, quiz: { ...m.quiz, answers: Object.fromEntries(Object.entries(m.quiz.answers).map(([q, c]) => [q, c + 1])) } } : m);
  await page.route("**/demo/data.js", (route) => route.fulfill({ contentType: "text/javascript",
    body: `export const MATERIALS = ${JSON.stringify(older)};\nexport const START = ${JSON.stringify(START)};` }));
  await begin(page);
  await page.goto("material/5/quiz/");
  await answer(page, 5, 4);
  await expect(page.getByRole("heading")).toContainText("100%");
});

test("an older quiz page kept by the browser, without its own answers, still gives a score", async ({ page }) => {
  await page.route("**/material/5/quiz/", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace(/ data-answers='[^']*'/, "") });
  });
  await begin(page);
  await page.goto("material/5/quiz/");
  await expect(page.locator("[data-answers]")).toHaveCount(0);
  await answer(page, 5, 4);
  await expect(page.getByRole("heading")).toContainText("100%");
});

test("a failed retake keeps the completed state", async ({ page }) => {
  await begin(page, { ...START, 5: { status: "completed", score: 100, passed: true } });
  await page.goto("material/5/");
  await pdfLoaded(page, 2);
  await page.getByRole("link", { name: "Retake quiz" }).click();
  await answer(page, 5, 0);
  await expect(page.getByRole("heading")).toContainText("0%");
  await expect(chip(page)).toContainText("3 of 6 complete");
  await page.goto("./");
  expect((await rowStates(page))[4]).toBe("completed");
});

test("a locked address returns to the checklist", async ({ page }) => {
  await begin(page);
  for (const path of ["material/4/", "material/4/quiz/"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/demos\/onboard\/$/);
  }
  expect((await rowStates(page))[3]).toBe("locked");
});

const popup = (page) => page.getByRole("dialog", { name: "Congratulations!" });
test("finishing everything from the start shows the popup", async ({ page }) => {
  await begin(page);
  await finishEverything(page);
  await expect(chip(page)).toContainText("All done");
  await expect(popup(page)).toBeVisible();
  await expect(page.locator(".cl-sec-h .tag")).toHaveText(["4 / 4 done", "2 / 2 done"]);
});

test("the popup shows once, and again after a reset", async ({ page }) => {
  await begin(page, { 1: done, 2: done, 3: done, 4: done, 5: done });
  await markComplete(page, 6);
  await popup(page).getByRole("button", { name: "Close" }).click();
  await page.reload();
  await expect(chip(page)).toContainText("All done");
  await page.waitForTimeout(1800); // it opens 1.5 s after the page
  await expect(popup(page)).toBeHidden();
  await page.getByRole("button", { name: "Reset demo" }).click();
  await expect(chip(page)).toContainText("2 of 6 complete");
  await finishEverything(page);
  await expect(popup(page)).toBeVisible();
});

test("log out keeps progress, reset clears it", async ({ page }) => {
  await begin(page);
  await markComplete(page, 2);
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login\/$/);
  await page.goto("material/2/");
  await expect(page).toHaveURL(/\/login\/$/);
  await page.getByRole("button", { name: "Start the demo" }).click();
  await expect(chip(page)).toContainText("3 of 6 complete");
  await page.getByRole("button", { name: "Reset demo" }).click();
  await expect(chip(page)).toContainText("2 of 6 complete");
  expect(await rowStates(page)).toEqual(START_ROWS);
});

test("blocked browser storage still opens the checklist", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw new DOMException("blocked", "SecurityError"); } }));
  await page.goto("login/");
  await page.getByRole("button", { name: "Start the demo" }).click();
  await expect(chip(page)).toContainText("2 of 6 complete");
  await page.getByRole("link", { name: /Office floor plan/ }).click();
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(chip(page)).toContainText("2 of 6 complete");
});

test("a page brought back by the Back button shows the latest progress", async ({ page }) => {
  await begin(page);
  await page.evaluate(([k, p]) => {
    localStorage.setItem(k, JSON.stringify({ started: true, progress: p }));
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  }, [KEY, { ...START, 2: done }]);
  await expect(chip(page)).toContainText("3 of 6 complete");
});

test("on a slow connection, the first thing shown is the visitor's own progress", async ({ page }) => {
  await begin(page, { ...START, 5: { status: "completed", score: 100, passed: true } });
  for (const file of ["demo.css", "demo.js"]) {
    await page.route(`**/demo/${file}`, async (route) => { await new Promise((r) => setTimeout(r, 700)); await route.continue(); });
    await page.goto("./", { waitUntil: "commit" });
    const seen = await page.evaluate(() => new Promise((resolve) => {
      const states = new Set(), end = performance.now() + 1500;
      (function look() {
        const row = document.querySelectorAll(".cl-rows > li .st")[4];
        if (row && performance.getEntriesByType("paint").length && getComputedStyle(row).visibility === "visible") states.add(row.className);
        if (performance.now() < end) requestAnimationFrame(look); else resolve([...states]);
      })();
    }));
    expect(seen, file).toEqual(["st is-done"]);
    await page.unroute(`**/demo/${file}`); // one slow file at a time
  }
});

test.describe("when the demo's script can't load", () => {
  test.use({ expectErrors: true });
  test("the page still appears", async ({ page }) => {
    await page.route("**/demo/demo.js", (route) => route.abort());
    await page.goto("login/");
    await expect(page.getByRole("heading", { name: "Welcome Onboard" })).toBeHidden();
    await expect(page.getByRole("heading", { name: "Welcome Onboard" })).toBeVisible({ timeout: 4000 });
  });
});

test.describe("with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });
  test("the page shows at once and says what it needs", async ({ page }) => {
    await page.goto("login/");
    await expect(page.getByRole("heading", { name: "Welcome Onboard" })).toBeVisible({ timeout: 1000 });
    const message = page.locator(".demo-note noscript p"); // getByText skips noscript
    await expect(message).toBeVisible();
    await expect(message).toHaveText("This demo needs JavaScript.");
  });
});

test("no page scrolls sideways", async ({ page }) => {
  await begin(page, { 1: done, 2: done, 3: done });
  for (const path of ["./", "login/", "material/1/", "material/2/", "material/3/", "material/4/", "material/4/quiz/", "material/6/"]) {
    await page.goto(path);
    await expect(page.locator(".demo-note")).toBeVisible();
    const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(content, path).toBeLessThanOrEqual(screen);
  }
});

test("it also runs at the top of a site", async ({ page }) => {
  const server = await startServer({ port: 0, base: "/" });
  try {
    const top = `http://localhost:${server.address().port}/`;
    await page.goto(top);
    await page.getByRole("button", { name: "Start the demo" }).click();
    await expect(page).toHaveURL(top);
    await page.getByRole("link", { name: /Office floor plan/ }).click();
    await page.getByRole("button", { name: "Mark complete" }).click();
    await page.getByRole("link", { name: /Employee handbook check/ }).click();
    await pdfLoaded(page, 2);
  } finally {
    server.close();
  }
});
