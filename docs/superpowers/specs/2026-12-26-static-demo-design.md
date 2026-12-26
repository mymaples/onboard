# Static live demo: design

Status: approved 2026-12-26. Changed the same day by the Owner: no `onboard.mymaples.com`. Another agent will host the demo from this repo, so publishing and the portfolio change are out of scope here.

## Intent

The Onboard card on the portfolio's Projects page has no **Live demo**, because the app needs four Docker services to run. Visitors should be able to click **Live demo** and use the new joiner's side of the app with sample data.

## Goals

- A visitor goes from the portfolio card to a working checklist in one click after the start screen, with no account or password.
- They can open materials, mark them complete, unlock the locked item, and take or retake a quiz.
- It looks the same as the real app.
- It costs nothing to host and needs no upkeep.
- It works at any address, including a folder such as `/demos/onboard/`, on any static host.

## Non-goals

- The HR/admin side, CSV export, uploads and real accounts.
- Running Django, PostgreSQL or MinIO in public.
- Choosing the address, publishing, and linking the portfolio card. The other agent does these.
- Any change to how the Docker version works.

## Anti-goals

- A dead end: a login form with nothing behind it.
- Suggesting the demo runs the full backend. It must say that it doesn't.
- Anything a visitor does being visible to another visitor.

## Approaches

| | Trade-off | Decision |
|---|---|---|
| **A. One static page** | Quickest, but shows little more than the card's screenshot | Rejected |
| **B. Clickable static demo of the joiner side** | Free and safe. The progress, lock and scoring rules are repeated in a small script, so a rule change in the app must be copied to the demo | **Picked by the Owner** |
| **C. The real app on a server** | Shows everything, but needs hosting, regular resets and a locked-down public admin | Dropped: the Owner doesn't need the backend |

## What the visitor gets

1. **Start screen** (`/login/`): the real login design. The username and password fields are replaced by one **Start the demo** button.
2. **Checklist** (`/`): six sample materials in two chapters, already part-way through, so every status is visible at once.
3. **Material** (`/material/<n>/`): the real PDF, image, video and link viewers, with the same "review it first" rule before **Mark complete**.
4. **Quiz and result** (`/material/<n>/quiz/`): scored in the browser, with a pass mark of 80% and unlimited retakes.
5. **All done**: the existing congratulations popup.

Every page has a small note: "Demo with sample data. The full app runs on Django, PostgreSQL and MinIO." Beside it is a **Reset demo** button.

### Starting state

The visitor plays Ben Okafor, the part-way joiner in `seed_demo`:

| Material | State |
|---|---|
| Welcome to Acme Demo Co. | Completed |
| Office floor plan | In progress |
| Meet the team (video) | Completed |
| Employee handbook check (quiz) | Locked. Finishing the floor plan unlocks it |
| Passwords & phishing basics (quiz) | In progress, first attempt failed |
| Phishing explained (further reading) | Not started |

### Rules copied from the app

- A locked material opens once every unlocked material in its chapter is completed. Opening its address early returns to the checklist.
- Opening a material moves it from "Not started" to "In progress".
- Quiz materials can only be completed by passing the quiz.
- Score is `round(correct / total * 100)`. A failed retake never undoes a pass.

### Edge cases

- **Browser storage blocked:** pages still open, but progress returns to the starting state.
- **Not started yet:** `/` and the material pages go to the start screen, as in the real app.
- **Log out:** returns to the start screen and keeps progress. Only **Reset demo** clears it.
- **JavaScript off:** a short message says the demo needs it.

## How it is built

- Everything lives in a new `demo/` folder. `web/` is not changed.
- A Python build script starts Django with a temporary SQLite database and local file storage, runs the existing `seed_demo`, and saves the real templates as static HTML. The look and the sample content therefore come from the app and are not copied by hand.
- `demo.js` keeps progress in `localStorage` and swaps in the right state on each page. The rules are in their own file so they can be tested without a browser.
- The existing stylesheet, fonts, PDF.js, `material.js` and `checklist.js` are reused as they are.
- The build runs without Docker. Its output, `demo/dist/`, is committed, so it can be hosted by copying one folder, with no build tools.

## Hosting

- `demo/dist/` is the whole site. Every link in it is relative, so it can be placed at any address or in any folder.
- There is no server code and no host-specific file. Each page carries its own Content Security Policy in a `<meta>` tag: scripts from the demo's own address only, frames limited to the two sample sites (YouTube and Wikipedia).
- A `<meta name="robots" content="noindex">` tag keeps the demo out of search results.
- `demo/README.md` tells the hosting agent what to copy and what to check.

## README changes

- Add a short section on the static demo, with no public address until there is one.
- Correct the clone command. It points to `mymaples/onboard-demo`, which isn't publicly reachable; the public repo is `mymaples/onboard`.

## Checks before it is called done

- Automated tests for the lock, completion, scoring and retake rules.
- A full run in a real browser, on desktop and phone sizes: start, finish the floor plan, unlock the handbook, fail then pass a quiz, finish everything, reset.
- No errors in the browser console, both at the top of a site and inside a folder.

## Calls made by the builder, open to correction

- Start part-way as Ben, not from zero.
- Shorten the "Signing you in" animation from 3 seconds to about 1.
- Keep the demo out of search results.
