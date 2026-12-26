// Shared by the tests that read the built site.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

export const DIST = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
export const PAGES = [
  "index.html", "login/index.html",
  ...[1, 2, 3, 4, 5, 6].map((id) => `material/${id}/index.html`),
  "material/4/quiz/index.html", "material/5/quiz/index.html",
];
export const read = (path) => readFileSync(join(DIST, path), "utf8");
export const count = (text, pattern) => (text.match(pattern) ?? []).length;

/** Every address a page points to, inside its templates too. */
export function links(page) {
  return [...read(page).matchAll(/\s(?:src|href|data-src|data-pdfjs|data-worker)="([^"]*)"/g)].map((m) => m[1]);
}
/** The file in dist that a relative address on a page leads to. */
export function target(page, link) {
  const path = normalize(join(dirname(page), link)).replaceAll("\\", "/");
  return link.endsWith("/") ? join(path, "index.html") : path;
}
export const isFile = (path) => existsSync(join(DIST, path)) && !path.startsWith("..");
