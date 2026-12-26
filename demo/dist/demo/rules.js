// The joiner rules of the real app, as pure functions. Copied from Material.locked_ids (web/core/models.py)
// and the views in web/core/views.py; test/parity.test.mjs compares them with Django's own answers.
//
// Material: { id, chapter, locked, quiz: null | { passMark, answers: { [questionId]: choiceId } } }
// Progress: { [materialId]: { status, score, passed } }. No entry means "not_started".

const isDone = (progress, id) => progress[id]?.status === "completed";
const find = (materials, id) => materials.find((m) => m.id === id);

/** A locked item waits for every unlocked item in its chapter. Once completed, it stays open. */
export function lockedIds(materials, progress) {
  const waiting = new Set(materials.filter((m) => !m.locked && !isDone(progress, m.id)).map((m) => m.chapter));
  return materials.filter((m) => m.locked && !isDone(progress, m.id) && waiting.has(m.chapter)).map((m) => m.id);
}

function canOpen(materials, progress, id) {
  return Boolean(find(materials, id)) && !lockedIds(materials, progress).includes(id);
}

/** The progress after opening an item, or null when it is locked or doesn't exist. */
export function openMaterial(materials, progress, id) {
  if (!canOpen(materials, progress, id)) return null;
  if (progress[id]) return progress;
  return { ...progress, [id]: { status: "viewed", score: null, passed: null } };
}

/** "Mark complete". Does nothing for quiz items and for items that were never opened. */
export function completeMaterial(materials, progress, id) {
  if (!canOpen(materials, progress, id) || find(materials, id).quiz || !progress[id]) return progress;
  return { ...progress, [id]: { ...progress[id], status: "completed" } };
}

/** Scores a quiz. Returns { progress, score, passed }, or null when the item is locked. */
export function submitQuiz(materials, progress, id, answers) {
  const quiz = find(materials, id)?.quiz;
  if (!quiz || !canOpen(materials, progress, id)) return null;
  const questions = Object.keys(quiz.answers);
  const correct = questions.filter((q) => String(answers[q]) === String(quiz.answers[q])).length;
  const score = Math.round((correct / questions.length) * 100);
  const passed = score >= quiz.passMark;
  if (isDone(progress, id) && !passed) return { progress, score, passed }; // a failed retake never undoes a pass
  const status = passed ? "completed" : "viewed";
  return { progress: { ...progress, [id]: { status, score, passed } }, score, passed };
}

export function summary(materials, progress) {
  return { done: materials.filter((m) => isDone(progress, m.id)).length, total: materials.length };
}
