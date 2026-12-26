// Serves dist/ the way a static host would, for checking the demo on this computer.
// By default it sits in a folder, because that is where links that only work at the top of a site break.
//   npm run serve            http://localhost:8788/demos/onboard/
//   npm run serve -- /       http://localhost:8788/
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const DIST = join(fileURLToPath(new URL(".", import.meta.url)), "dist");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".pdf": "application/pdf",
  ".woff2": "font/woff2",
};

/** base: the folder the demo sits in, with a slash at both ends. port 0 picks a free one. */
export function startServer({ port, base }) {
  const server = createServer(async (request, response) => {
    const send = (status, headers = {}, body = "") => response.writeHead(status, headers).end(body);
    try {
      const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      if (`${path}/` === base) return send(301, { Location: base });
      if (!path.startsWith(base)) return send(404);
      let file = join(DIST, path.slice(base.length));
      if (!`${file}${sep}`.startsWith(DIST + sep)) return send(404);
      if (path.endsWith("/")) file = join(file, "index.html");
      else if ((await stat(file)).isDirectory()) return send(301, { Location: `${path}/` });
      send(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", "X-Content-Type-Options": "nosniff" }, await readFile(file));
    } catch {
      send(404);
    }
  });
  return new Promise((resolve, reject) => server.once("error", reject).listen(port, "localhost", () => resolve(server)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.argv[2] ?? "/demos/onboard/";
  const port = Number(process.env.PORT ?? 8788);
  await startServer({ port, base });
  console.log(`Onboard demo: http://localhost:${port}${base}`);
}
