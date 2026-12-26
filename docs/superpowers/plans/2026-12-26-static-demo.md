# Static Live Demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A free, clickable, static demo of Onboard's new joiner side in `demo/dist/`, ready for another agent to host at any address.

**Architecture:** A Python script runs the real Django app on in-memory SQLite, seeds it with `seed_demo`, and saves the real pages as static HTML in the same folder layout as the app's addresses, with relative links. Each page also carries its other states as `<template>` elements. A small script keeps progress in `localStorage`, applies the app's rules and swaps in the right state.

**Tech Stack:** Python 3.12, Django 5.2.4 (build time only), Tailwind CLI 4.3.5, plain JavaScript modules, Node's test runner, Playwright with the installed Edge.

**Spec:** `docs/superpowers/specs/2026-12-26-static-demo-design.md`

**Already proven in a scratch folder:** all joiner pages render from the real templates on SQLite in 2 seconds, and the npm Tailwind CLI compiles the stylesheet, both without Docker.

## Global Constraints

- Everything lives in `demo/`. Nothing in `web/`, `nginx/` or `docker-compose.yml` changes.
- Hosting cost is zero: static files only, no server code.
- Note on every page, exact copy: `Demo with sample data. The full app runs on Django, PostgreSQL and MinIO.`
- Button copy: `Start the demo`, `Reset demo`.
- Status strings match the app: `not_started`, `viewed`, `completed`.
- No inline scripts. `script-src` is `'self'` only.
- Frames are allowed only from `https://www.youtube.com` and `https://en.wikipedia.org`.
- Node 22 or newer. npm packages are pinned with `--save-exact`.
- Every link in `demo/dist/` is relative, so the demo works at any address or in any folder.
- Work on a local branch `static-demo`. Don't push, publish or touch the portfolio: another agent does the hosting.

## Review Focus

1. **Browser storage is blocked:** Start must still open the checklist, not send the visitor back to the start screen forever. (Tasks 1 and 4)
2. **The visitor presses Back after completing an item:** the checklist must show the new progress, not the old page kept by the browser. (Task 4)
3. **The visitor resets and finishes again:** the congratulations popup must appear again. `checklist.js` remembers it under its own `onboard-congrats-…` key. (Tasks 1 and 4)
4. **Saved progress is damaged or from an older demo:** the visitor gets the starting state, not an error. (Task 1)
5. **The demo script fails to load:** the page must still appear, not stay blank. (Task 4)

## Files

| File | Job |
|---|---|
| `demo/src/rules.js` | The app's rules as pure functions: locks, completion, scoring, retakes |
| `demo/src/store.js` | Load, save and reset progress in the browser |
| `demo/src/demo.js` | Connects each page to the rules and the store |
| `demo/src/demo.css` | Note bar, start form, hiding the page until its state is set |
| `demo/build.py`, `demo/demo_settings.py`, `demo/demo_storage.py` | Render the real app to `demo/dist/` |
| `demo/package.json`, `demo/serve.mjs`, `demo/playwright.config.mjs` | Commands, local test server and browser test setup |
| `demo/dist/` | The finished site, committed |
| `demo/README.md` | For whoever hosts it: what to copy, what to check |
| `demo/test/*.test.mjs`, `demo/e2e/demo.spec.mjs` | Tests |

Generated and git-ignored: `demo/.build/`, `demo/.venv/`, `demo/node_modules/`, `demo/test-results/`.

---

### Task 1: Rules and saved progress

**Files:**
- Create: `demo/package.json` (`"type": "module"`, `"private": true`), `demo/src/rules.js`, `demo/src/store.js`
- Test: `demo/test/rules.test.mjs`, `demo/test/store.test.mjs`
- Modify: `.gitignore` (the generated folders above)

**Interfaces (produces):**

```js
// Material: { id, chapter, locked, quiz: null | { passMark, answers: { [questionId]: choiceId } } }
// Progress: { [materialId]: { status, score, passed } }   a missing id means not_started
// rules.js: never changes its arguments
lockedIds(materials, progress)              // -> number[]
openMaterial(materials, progress, id)       // -> Progress, or null when locked or unknown
completeMaterial(materials, progress, id)   // -> Progress; unchanged for quiz materials and unopened ones
submitQuiz(materials, progress, id, answers)// -> { progress, score, passed }, or null when locked
summary(materials, progress)                // -> { done, total }
// store.js
createStore(storage, start)                 // storage: localStorage-like or null; start: Progress
  .load()                                   // -> { started: boolean, progress: Progress }
  .save({ started, progress })
  .reset()                                  // starting progress, still started, congrats keys removed
```

- Storage key: `onboard-demo-v1`.
- Lock rule, from `Material.locked_ids` in `web/core/models.py`: a locked, uncompleted material waits for every *unlocked* material in its chapter.
- Scoring, from `quiz()` in `web/core/views.py`: `round(correct / total * 100)`, passed when `score >= passMark`. If the item is already completed and the retake fails, progress stays as it was.

- [ ] **Step 1: Create the branch:** `git switch -c static-demo`
- [ ] **Step 2: Write the failing tests**

`rules.test.mjs`, using materials 1, 2, 3 (chapter 1), 4 (chapter 1, locked, quiz, three questions), 5 (chapter 2, quiz, four questions), pass mark 80:

```js
test("4 stays locked while 2 is only viewed", () => assert.deepEqual(lockedIds(M, { 1: done, 2: viewed, 3: done }), [4]));
test("4 opens once 1, 2 and 3 are completed", () => assert.deepEqual(lockedIds(M, { 1: done, 2: done, 3: done }), []));
test("a completed locked item stays open", () => assert.deepEqual(lockedIds(M, { 4: done }), []));
test("opening a locked item returns null", () => assert.equal(openMaterial(M, {}, 4), null));
test("opening marks a new item viewed", () => assert.equal(openMaterial(M, {}, 1)[1].status, "viewed"));
test("opening keeps a completed item completed", () => assert.equal(openMaterial(M, { 1: done }, 1)[1].status, "completed"));
test("an unopened item can't be completed", () => assert.equal(completeMaterial(M, {}, 1)[1], undefined));
test("a quiz item can't be completed by the button", () => assert.equal(completeMaterial(M, { 5: viewed }, 5)[5].status, "viewed"));
test("3 of 4 is 75 and fails", () => { const r = submitQuiz(M, {}, 5, threeRight); assert.deepEqual([r.score, r.passed, r.progress[5].status], [75, false, "viewed"]); });
test("4 of 4 passes and completes", () => { const r = submitQuiz(M, {}, 5, allRight); assert.deepEqual([r.score, r.passed, r.progress[5].status], [100, true, "completed"]); });
test("a failed retake keeps the pass", () => { const r = submitQuiz(M, passed5, 5, {}); assert.equal(r.passed, false); assert.deepEqual(r.progress, passed5); });
test("summary counts completed items", () => assert.deepEqual(summary(M, { 1: done, 2: viewed }), { done: 1, total: 5 }));
```

`store.test.mjs`, using a small in-memory storage object:

```js
test("a first visit is not started, with the starting progress");       // load() deepEquals { started: false, progress: START }
test("saved progress comes back");                                      // save then load returns the same value
test("damaged saved data gives the starting state");                    // for "{oops", "null", "[]" and '{"started":true}'
test("blocked storage counts as started");                              // storage null, and one whose getItem and setItem throw: started true, no exception
test("reset clears progress and every onboard-congrats- key");          // other keys stay; load() deepEquals { started: true, progress: START }
```

- [ ] **Step 3: Run** `node --test test/` in `demo/`. Expected: FAIL, modules not found.
- [ ] **Step 4: Implement `rules.js` and `store.js`** to the interface above.
- [ ] **Step 5: Run the tests again.** Expected: 17 pass, 0 fail.
- [ ] **Step 6: Commit** `demo: progress rules and storage`

---

### Task 2: Build the pages from the real app

**Files:**
- Create: `demo/build.py`, `demo/demo_settings.py`, `demo/demo_storage.py`, `demo/src/demo.css`, `.gitattributes` (`demo/dist/** -text`)
- Test: `demo/test/dist.test.mjs`, `demo/test/parity.test.mjs`

**Interfaces:**
- Consumes: the `rules.js` functions and the Material and Progress shapes from Task 1.
- Produces, for Task 4:
  - Pages: `/`, `/login/`, `/material/<id>/`, `/material/<id>/quiz/` (4 and 5 only). Assets are under `/static/`, `/media/materials/` and `/demo/`.
  - `/demo/data.js`: `export const MATERIALS` and `export const START`. `START` is Ben's progress read from the seeded database.
  - `<html class="demo-pending" data-root="./ | ../ | ../../ | ../../../">`, the way back to the demo's top folder, and `<body data-page="checklist|login|material|quiz" data-material="<id>">`.
  - Templates on the checklist: `template[data-row="<id>"][data-status="not_started|viewed|completed|locked"]`, each holding one `<li>`, and `#t-congrats`.
  - Templates on material pages: `#t-done-tag`, `#t-done-dock`. On quiz pages: `#t-pass`, `#t-fail`. On every signed-in page: `#t-chip-done`.
  - `.demo-note` with the note copy and `button[data-reset]`, after `.wrap` on every page.
  - `.build/parity.json`: `{ locks: [{ completed, locked }], quizzes: [{ material, answers, score, passed }] }`.

**Decisions:**
- `demo_settings.py` sets dummy values for the required environment variables, uses `sqlite://:memory:`, turns HTTPS off, imports `onboard.settings`, then replaces `STORAGES`. `demo_storage.py` is a `FileSystemStorage` whose `url()` ignores the extra `parameters` argument that `Material.source_url` passes.
- Get each state by writing `JoinerProgress` rows for Ben and requesting the page with Django's test client. Cut pieces out with a helper `one(pattern, html)` that stops the build unless there is exactly one match, so a template change can't break the demo silently.
- Base pages: the checklist shows Ben's starting state, material pages show "In progress".
- Remove every CSRF field and the `login.js` tag. Replace the contents of `#login-form` with an `h2` "Try the demo", the hint "No account needed. Your progress stays in this browser." and the **Start the demo** button in the existing button style.
- Load `/demo/demo.js` as a module in the head, before `checklist.js`. That script looks for the popup as soon as it runs.
- `demo.css` hides `.demo-pending .wrap` and reveals it after 3 seconds with a CSS animation, in case the script never runs. A `<noscript>` style reveals it at once, with the message "This demo needs JavaScript."
- `parity.json` comes from the real Django code: all 64 completed/not completed combinations through `Material.locked_ids`, and every answer combination of both quizzes (27 + 81) through the real quiz page.

- [ ] **Step 1: Set up the tools** in `demo/`: a Python 3.12 environment in `.venv` with `../web/requirements.txt`, and `npm install --save-dev --save-exact tailwindcss@4.3.5 @tailwindcss/cli@4.3.5`
- [ ] **Step 2: Add the npm scripts**
  - `build`: runs `build.py`, which also copies the stylesheet source to `.build/css-src/` in the same layout as `web/`, then Tailwind into `dist/static/css/app.css`
  - `test`: `node --test test/`
- [ ] **Step 3: Write the failing tests**

```js
// dist.test.mjs
test("every page exists");                          // the 10 pages listed above
test("every local link, script and file is relative and resolves"); // none starts with "/"; each maps to a file in dist
test("no CSRF fields, no inline scripts, no admin links, no login.js");
test("every page has the exact note and a reset button");
test("the checklist has a template for every state"); // 6 x 3 statuses + locked for item 4 = 19
test("the quizzes have 3 and 4 questions, and data.js has an answer for each");
test("START is Ben's state");                       // 1 and 3 completed, 2 viewed, 5 viewed with score 50, 4 and 6 absent
// parity.test.mjs
test("locks match Django in all 64 cases");
test("score and result match Django in all 108 quiz cases");
```

- [ ] **Step 4: Run** `npm test`. Expected: the new tests FAIL because `dist/` is missing.
- [ ] **Step 5: Implement the build.**
- [ ] **Step 6: Run** `npm run build`, then `npm test`. Expected: the build ends without errors and all 26 tests pass.
- [ ] **Step 7: Confirm** `git status --short web nginx docker-compose.yml` prints nothing.
- [ ] **Step 8: Commit** `demo: build static pages from the real templates`

---

### Task 3: Runs at any address, with its own security policy

**Files:**
- Create: `demo/serve.mjs`
- Modify: `demo/build.py`, `demo/package.json` (`serve`: `node serve.mjs`)
- Test: `demo/test/portable.test.mjs`

**Interfaces (produces):** `startServer({ port, base })` from `serve.mjs`, a static file server that serves `dist/` under `base` only and answers 404 elsewhere. `npm run serve` uses port 8788 and base `/demos/onboard/`.

- Every page has, before any script: `<meta name="robots" content="noindex">` and

```
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src https://www.youtube.com https://en.wikipedia.org; object-src 'none'; base-uri 'self'; form-action 'self'">
```

- [ ] **Step 1: Write the failing tests:** each page has both tags with those exact values before its first script or stylesheet. Served under `/demos/onboard/` and under `/`, every page and every file it links to returns 200 with the right content type.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL, tags and server missing.
- [ ] **Step 3: Implement,** rebuild, and run `npm test`. Expected: all pass.
- [ ] **Step 4: Commit** `demo: portable site with its own security policy`

---

### Task 4: Make the pages work

**Files:**
- Create: `demo/src/demo.js`, `demo/playwright.config.mjs`, `demo/e2e/demo.spec.mjs`
- Modify: `demo/src/demo.css`, `demo/package.json` (`e2e`: `playwright test`)

**Interfaces (consumes):** everything produced by Tasks 1 to 3.

**Behaviour of `demo.js`** (addresses below are relative to `data-root`):

| Page | On load | On action |
|---|---|---|
| All | Not started, except on login: go to `/login/`. Set the progress chip and bar (`--p`, `.count`, `.short`, or `#t-chip-done`), then remove `demo-pending` | Reset: `store.reset()`, go to `/`. Log out: save `started: false`, keep progress, go to `/login/` |
| Login | | Start: show `#login-loading` for 1 second (none with reduced motion), save `started: true`, go to `/` |
| Checklist | Swap each row for its state, update each chapter's "n / m done" tag, add the popup when all are done | |
| Material | Locked: go to `/`. Otherwise save it as opened, and swap in `#t-done-tag` and `#t-done-dock` if completed | Mark complete: save, go to `/` |
| Quiz | Locked: go to `/` | Submit: score it, show `#t-pass` or `#t-fail` with the score, update the chip and page title, move focus to the heading |

- Read progress from the store again before every save, so a second tab isn't overwritten with old data.
- Reload when `pageshow` fires with `persisted` true (Review Focus 2).

- [ ] **Step 1: Install** `npm install --save-dev --save-exact @playwright/test@1.66.1`. Configure projects that run in parallel, desktop 1280×800 and phone 390×844, with `channel: "msedge"` (no browser download), served under `/demos/onboard/`. One more test does a short run at the top of a site (`/`). Answer YouTube and Wikipedia requests with a stub page so results don't depend on the network.
- [ ] **Step 2: Write the failing browser tests.** Every test also fails on any console error or blocked resource.

```js
test("start screen opens the part-way checklist");            // "2 of 6 complete"; row states: completed, viewed, completed, locked, viewed, not started
test("finishing the floor plan unlocks the handbook");        // Mark complete -> "3 of 6 complete", item 4 becomes a link
test("a PDF must be scrolled to the end first");              // saved progress set so item 1 is only viewed; Mark complete is disabled until the last page
test("failing then passing a quiz");                          // item 5: 75% "Not passed", Retake, 100% "Nice work", checklist shows it completed
test("a failed retake keeps the completed state");
test("a locked address returns to the checklist");            // /material/4/ and /material/4/quiz/
test("finishing everything shows the popup, and again after a reset");
test("log out keeps progress, reset clears it");
test("blocked storage still opens the checklist");            // localStorage getter throws
test("a page restored by Back reloads its progress");         // dispatch pageshow with persisted: true
test("the page appears when demo.js fails to load");          // abort the request; .wrap visible within 4 seconds
test("no sideways scrolling on any page");                    // scrollWidth <= clientWidth
```

- [ ] **Step 3: Run** `npm run e2e`. Expected: FAIL, the pages don't react yet.
- [ ] **Step 4: Implement `demo.js`** and finish `demo.css` using the app's own colour variables.
- [ ] **Step 5: Run** `npm test` and `npm run e2e`. Expected: all pass on both sizes.
- [ ] **Step 6: Look at it:** take screenshots of the start screen, checklist, a PDF, a quiz and a result on both sizes, and compare them with `DESIGN.md`. Fix overlaps between the note and the sticky "Mark complete" bar.
- [ ] **Step 7: Commit** `demo: working checklist, materials and quizzes`

---

### Task 5: Notes for the hosting agent, and README

**Files:** Create `demo/README.md`, modify `README.md`

- [ ] **Step 1:** `demo/README.md`: the demo is `demo/dist/`, copy the whole folder anywhere on a static host, open its top address with a trailing slash. No build needed. How to rebuild and test after changing the app, and that a rule change in `web/core` makes `parity.test.mjs` fail until `rules.js` matches.
- [ ] **Step 2:** `README.md`: a short "Static demo" section pointing to `demo/README.md`. Change the clone command to `https://github.com/mymaples/onboard.git` and `cd onboard`.
- [ ] **Step 3: Commit** `docs: static demo and correct clone command`

---

### Task 6: Final check

- [ ] **Step 1:** Rebuild from scratch. `git status --short demo/dist` prints nothing, so the committed site is current.
- [ ] **Step 2:** Run `npm test` and `npm run e2e`. Expected: all pass.
- [ ] **Step 3:** Copy `dist/` to a folder outside the repo, serve it from there, and do one full run with the real YouTube and Wikipedia pages. Expected: no console errors from the demo's own files, and both frames show.
