// Saves the visitor's progress in their own browser. Nothing is sent anywhere.

const KEY = "onboard-demo-v1";
const POPUP_KEYS = "onboard-congrats-"; // written by the app's checklist.js, so the popup shows only once
const STATUSES = ["not_started", "viewed", "completed"];

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const isValid = (saved) =>
  isObject(saved) && isObject(saved.progress) &&
  Object.values(saved.progress).every((p) => isObject(p) && STATUSES.includes(p.status));

function isUsable(storage) {
  try {
    storage.setItem(`${KEY}-check`, "1");
    storage.removeItem(`${KEY}-check`);
    return true;
  } catch {
    return false;
  }
}

/**
 * @param storage localStorage, or null when the browser refuses it
 * @param start   the progress a new visitor begins with
 */
export function createStore(storage, start) {
  if (!isUsable(storage)) {
    // Nothing can be remembered. Count as started, or "Start the demo" would lead back to the start screen forever.
    return { load: () => ({ started: true, progress: start }), save() {}, reset() {} };
  }
  const save = ({ started, progress }) => storage.setItem(KEY, JSON.stringify({ started, progress }));
  return {
    load() {
      let saved = null;
      try {
        saved = JSON.parse(storage.getItem(KEY));
      } catch { /* damaged: start again */ }
      return isValid(saved) ? { started: Boolean(saved.started), progress: saved.progress } : { started: false, progress: start };
    },
    save,
    reset() {
      const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
      keys.filter((k) => k.startsWith(POPUP_KEYS)).forEach((k) => storage.removeItem(k));
      save({ started: true, progress: start });
    },
  };
}
