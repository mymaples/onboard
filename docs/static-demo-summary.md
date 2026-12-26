# Static demo: summary

Date: 2026-12-26

## Goal

The Onboard card on the portfolio's Projects page had no **Live demo**, because the app needs four Docker services to run. The goal was a demo with sample data that anyone can open and that runs without errors.

## Status

| Item | State |
|---|---|
| Demo built and tested | Done |
| Branch `static-demo` pushed to GitHub | Done |
| Merged into `main` | No, by choice |
| Online at a public address | **Not yet.** Another agent will host it |
| **Live demo** link on the portfolio card | **Not yet.** It needs the public address first |

## Decisions

| Question | Decision | Why |
|---|---|---|
| Run the real app on a server? | No | It would need hosting, regular resets and a locked-down public admin |
| What do visitors see? | The new joiner's side: start screen, checklist, materials, quizzes, results | The login page alone would be a dead end. The HR/admin side isn't needed |
| Where is progress saved? | In each visitor's own browser | Visitors can't see or change each other's data |
| Which address? | Not `onboard.mymaples.com`. The demo works at any address | Another agent decides where it goes |
| Merge to `main`? | No, only the branch is pushed | Owner's choice |

## What was built

Everything is in `demo/`. The Docker app in `web/` was not changed.

- **`demo/dist/`** is the finished site: 27 files, 2.4 MB, no build step needed.
- The pages are generated from the real Django templates and the `seed_demo` data, so they look the same as the app.
- A visitor presses **Start the demo** (no password) and continues as Ben, who is part-way through. Finishing the floor plan unlocks the handbook quiz.
- Every page says it is a demo with sample data, and has a **Reset demo** button.

The main `README.md` also has a new section on the demo and a corrected `git clone` address.

## Test results

| Check | Result |
|---|---|
| Rules, saved progress and built pages | 35 of 35 passed |
| Locking and quiz scoring compared with Django | All cases match |
| Full demo in Edge, desktop and phone sizes | 36 of 36 passed |
| Full demo in Safari's engine, desktop and phone sizes | 36 of 36 passed |
| Full demo in Firefox, desktop size | 18 of 18 passed |
| Fresh clone in another folder, with the real YouTube and Wikipedia pages | Both show, no errors from the demo |

Not checked: a real iPhone, and a review by a second person or agent.

## Next steps

1. Give the hosting agent this message:

   > The Onboard demo is in https://github.com/mymaples/onboard, branch `static-demo`, folder `demo/dist/`. It's a finished static site with no build step. Copy the whole folder to any address and link to it with a slash at the end. Read `demo/README.md` first.

2. Once it is online, open it, press **Start the demo**, open **Office floor plan** and press **Mark complete**. The top bar should say "3 of 6 complete".
3. Add the address as `demoUrl` to the `onboard` entry in the portfolio's `src/data/projects.json`.

Optional:

- Replace the sample video. "Meet the team" plays the *Big Buck Bunny* cartoon.
- Set this repo's Git email to the private GitHub address, so new commits don't show a personal one.

## Try it on this computer

```
cd demo
npm run serve
```

Then open http://localhost:8788/demos/onboard/

## More detail

- [Hosting and rebuilding](../demo/README.md)
- [Design](superpowers/specs/2026-12-26-static-demo-design.md)
- [Build plan](superpowers/plans/2026-12-26-static-demo.md)
