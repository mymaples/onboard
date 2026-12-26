import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "../serve.mjs";
import { links, PAGES, read } from "./pages.mjs";

const ROBOTS = '<meta name="robots" content="noindex">';
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src https://www.youtube.com https://en.wikipedia.org; object-src 'none'; base-uri 'self'; form-action 'self'">`;
const TYPES = {
  html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8", svg: "image/svg+xml", png: "image/png", pdf: "application/pdf", woff2: "font/woff2",
};

test("every page carries its own security policy, before anything it controls", () => {
  for (const page of PAGES) {
    const html = read(page);
    for (const tag of [ROBOTS, CSP]) assert.equal(html.split(tag).length, 2, `${page}: ${tag}`);
    assert.ok(html.indexOf(CSP) < html.search(/<script|<link|<style/), page);
  }
});

for (const base of ["/", "/demos/onboard/"]) {
  test(`every page and file loads when the demo is at ${base}`, async () => {
    const server = await startServer({ port: 0, base });
    try {
      const top = `http://localhost:${server.address().port}${base}`;
      const urls = new Set();
      for (const page of PAGES) {
        const url = new URL(page.replace("index.html", ""), top);
        urls.add(url.href);
        for (const link of links(page)) if (!link.startsWith("https:")) urls.add(new URL(link, url).href);
      }
      assert.ok(urls.size > PAGES.length + 8);
      await Promise.all([...urls].map(async (url) => {
        assert.ok(url.startsWith(top), `${url} leaves the demo's folder`);
        const response = await fetch(url);
        await response.arrayBuffer();
        assert.equal(response.status, 200, url);
        assert.equal(response.headers.get("content-type"), TYPES[url.endsWith("/") ? "html" : url.split(".").pop()], url);
      }));
    } finally {
      server.close();
    }
  });
}

test("the test server serves the demo's folder and nothing else", async () => {
  const server = await startServer({ port: 0, base: "/demos/onboard/" });
  try {
    const origin = `http://localhost:${server.address().port}`;
    for (const path of ["/", "/static/css/app.css", "/demos/onboard/admin/", "/demos/onboard/%2e%2e%2fpackage.json", "/demos/onboard/%"]) {
      assert.equal((await fetch(origin + path)).status, 404, path);
    }
    const redirect = await fetch(`${origin}/demos/onboard`, { redirect: "manual" });
    assert.deepEqual([redirect.status, redirect.headers.get("location")], [301, "/demos/onboard/"]);
  } finally {
    server.close();
  }
});
