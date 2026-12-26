# Onboard: static demo

A clickable demo of the new joiner's side of Onboard: start screen, checklist, materials, quizzes and results. It uses sample data and has no server. Each visitor's progress stays in their own browser.

The HR/admin side isn't part of it.

## Hosting it

**The finished site is the [`dist/`](dist) folder. No build is needed.**

1. Copy everything in `dist/` to any static host, at the top of a site or in a folder such as `/demos/onboard/`. Keep the folder structure.
2. Link to the folder's address **with a slash at the end**, for example `https://example.com/demos/onboard/`. A new visitor is taken to the start screen from there.

What the host must do, as almost every static host does:

- Serve `index.html` for a folder address.
- Send `.js` and `.mjs` files as JavaScript.

Good to know:

- Every link is relative, so nothing needs changing for a new address.
- Each page carries its own Content Security Policy in a `<meta>` tag. If the host adds a stricter one as a header, both apply. It must still allow scripts and styles from the same site, inline styles, and frames from `https://www.youtube.com` and `https://en.wikipedia.org`.
- Pages are marked `noindex`, so search engines don't list the demo.
- It saves to `localStorage` under `onboard-demo-v1` and `onboard-congrats-…`.
- The demo can be opened in a new tab or in the same one. Opening the HTML files straight from disk doesn't work, because browsers block JavaScript modules there.

To check it after publishing: open the address, press **Start the demo**, open **Office floor plan** and press **Mark complete**. The top bar should say "3 of 6 complete", and **Employee handbook check** should be unlocked.

## Trying it on this computer

Needs Node 22 or newer.

```bash
cd demo
npm run serve            # http://localhost:8788/demos/onboard/
```

## Changing it

The pages come from the real app: `build.py` runs the Django project on a temporary in-memory database, loads `seed_demo` and saves each page. Change the look in `web/templates` and `web/assets/tailwind.css`, and the sample content in `web/core/management/commands/seed_demo.py`, then rebuild. Don't edit `dist/` by hand.

First time only, with Python 3.12 or 3.13:

```bash
cd demo
python -m venv .venv
.venv\Scripts\python -m pip install -r ../web/requirements.txt
npm install
```

On macOS or Linux, use `.venv/bin/python`, and run `.venv/bin/python build.py` instead of `npm run build`.

Then:

```bash
npm run build     # writes dist/, about 4 seconds, no Docker
npm test          # rules, saved progress, built pages, comparison with Django
npm run e2e       # the whole demo in Microsoft Edge, desktop and phone sizes
                  # other browsers: see playwright.config.mjs
```

Commit `dist/` together with your change.

| File | What it does |
|---|---|
| `src/rules.js` | Locks, completion and quiz scoring, copied from the app |
| `src/store.js` | Saves progress in the browser |
| `src/demo.js` | Sets each page to the visitor's state and handles its buttons |
| `src/demo.css` | The note at the bottom, and hiding a page until it is ready |
| `build.py` | Builds `dist/` from the real app |

**If you change a lock or scoring rule in `web/core`,** `npm run build` followed by `npm test` fails in `parity.test.mjs` until `src/rules.js` matches.
