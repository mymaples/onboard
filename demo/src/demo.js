// Does in the browser what Django does in the real app: keeps the visitor's progress, applies the rules and
// shows each page in the right state. build.py saves every page once and puts its other states in <template>s.
// Runs before the app's own checklist.js and material.js start, so they find the page already in its final state.
import { MATERIALS, START } from "./data.js";
import { completeMaterial, lockedIds, openMaterial, submitQuiz, summary } from "./rules.js";
import { createStore } from "./store.js";

const page = document.documentElement;
const { page: kind, material } = document.body.dataset;
const id = Number(material);
const store = createStore(browserStorage(), START);

function browserStorage() {
  try {
    return localStorage;
  } catch {
    return null; // blocked by the browser's settings
  }
}

/** An address inside the demo, wherever the demo itself is hosted. */
const address = (path) => new URL(page.dataset.root + path, location.href);
const go = (path) => location.assign(address(path));
const template = (selector) => document.querySelector(`template${selector}`).content.cloneNode(true);

function showProgress(progress) {
  const { done, total } = summary(MATERIALS, progress);
  document.querySelector(".topbar").style.setProperty("--p", (done / total).toFixed(3));
  const chip = document.querySelector(".topbar .chip");
  if (done === total) {
    chip.replaceChildren(template("#t-chip-done"));
  } else {
    chip.querySelector(".count").textContent = `${done} of ${total} complete`;
    chip.querySelector(".short").textContent = `${done}/${total}`;
  }
  return done === total;
}

function showChecklist(progress) {
  const locked = lockedIds(MATERIALS, progress);
  document.querySelectorAll(".cl-rows > li").forEach((row, i) => {
    const m = MATERIALS[i]; // build.py lists both in checklist order
    const status = locked.includes(m.id) ? "locked" : (progress[m.id]?.status ?? "not_started");
    row.replaceWith(template(`[data-row="${m.id}"][data-status="${status}"]`));
  });
  for (const chapter of document.querySelectorAll(".cl-sec")) {
    const total = chapter.querySelectorAll(".cl-row").length;
    const done = chapter.querySelectorAll(".cl-row.is-done").length;
    const tag = chapter.querySelector(".cl-sec-h .tag");
    tag.textContent = `${done} / ${total} done`;
    tag.classList.toggle("done", done === total);
    tag.classList.toggle("neutral", done !== total);
  }
  if (showProgress(progress)) document.querySelector(".wrap").append(template("#t-congrats"));
}

function showMaterial(progress) {
  if (progress[id].status === "completed") {
    document.querySelector(".mt-main .tag").replaceWith(template("#t-done-tag"));
    document.querySelector(".mt-dock").replaceWith(template("#t-done-dock"));
  }
  // material.js imports PDF.js, and an import is resolved from the script's own folder, not from the page's.
  const viewer = document.querySelector("#pdfview");
  for (const key of ["src", "pdfjs", "worker"]) if (viewer) viewer.dataset[key] = new URL(viewer.dataset[key], location.href);
  showProgress(progress);
}

function showResult({ progress, score, passed }) {
  document.querySelector(".wrap > .card").replaceWith(template(passed ? "#t-pass" : "#t-fail"));
  document.title = document.title.replace(/^Quiz/, "Result");
  const heading = document.querySelector(".wrap > .card h1");
  heading.querySelector("em").textContent = `${score}%`;
  showProgress(progress);
  scrollTo(0, 0);
  heading.tabIndex = -1;
  heading.focus(); // screen readers announce the result
}

/** Shows the page, or returns the address to go to instead. */
function show() {
  if (kind === "login") return null;
  const saved = store.load();
  if (!saved.started) return "login/";
  if (kind === "checklist") return void showChecklist(saved.progress);
  const progress = openMaterial(MATERIALS, saved.progress, id);
  if (!progress) return ""; // locked: the checklist says so
  if (kind === "quiz") return void showProgress(progress);
  store.save({ ...saved, progress });
  return void showMaterial(progress);
}

const actions = {
  start() {
    document.getElementById("login-loading").hidden = false;
    setTimeout(() => {
      store.save({ ...store.load(), started: true });
      go("");
    }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1000);
  },
  logout() {
    store.save({ ...store.load(), started: false });
    go("login/");
  },
  complete() {
    const saved = store.load(); // again, because another tab may have changed it
    store.save({ ...saved, progress: completeMaterial(MATERIALS, saved.progress, id) });
    go("");
  },
  quiz(form) {
    const saved = store.load();
    const answers = Object.fromEntries([...new FormData(form)].map(([name, choice]) => [name.slice(1), choice])); // q12 -> 12
    // Marked with the page's own answers, so they always belong to the questions shown (see build.py).
    // A page the browser kept from before they were added has none: data.js marks that one.
    const { answers: right } = form.dataset;
    const materials = right
      ? MATERIALS.map((m) => (m.id === id ? { ...m, quiz: { ...m.quiz, answers: JSON.parse(right) } } : m))
      : MATERIALS;
    const result = submitQuiz(materials, saved.progress, id, answers);
    if (!result) return go(""); // locked again: reset in another tab
    store.save({ ...saved, progress: result.progress });
    showResult(result);
  },
};

document.addEventListener("submit", (event) => {
  const action = actions[event.target.dataset.action];
  if (!action) return; // the popup's Close button
  event.preventDefault();
  action(event.target);
});
document.querySelector("[data-reset]").addEventListener("click", () => {
  store.reset();
  go("");
});
// Back can bring a page back exactly as it was left, with old progress on it.
addEventListener("pageshow", (event) => { if (event.persisted) location.reload(); });

const elsewhere = show();
if (typeof elsewhere === "string") {
  document.querySelector("#pdfview")?.remove(); // or material.js starts loading a PDF on a page we are leaving
  location.replace(address(elsewhere));
} else {
  page.classList.remove("demo-pending");
}
