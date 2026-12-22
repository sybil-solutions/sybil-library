import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const external = process.env.LIBRARY_BASE_URL || "";
const mime = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".md": "text/plain" };
const server = http.createServer((req, res) => {
  let target = path.resolve(dist, "." + (new URL(req.url, "http://local").pathname === "/" ? "/index.html" : new URL(req.url, "http://local").pathname));
  if (!target.startsWith(dist + path.sep)) { res.writeHead(403).end(); return; }
  if (!fs.existsSync(target)) target = path.join(dist, "index.html");
  res.setHeader("Content-Type", mime[path.extname(target)] || "application/octet-stream");
  fs.createReadStream(target).pipe(res);
});
if (!external) await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = external || `http://127.0.0.1:${server.address().port}/`;
const launchArgs = ["--no-sandbox"];
if (process.env.LIBRARY_HOST_RESOLVER_RULES) launchArgs.push("--host-resolver-rules=" + process.env.LIBRARY_HOST_RESOLVER_RULES);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", headless: true, args: launchArgs });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });

try {
  const response = await page.request.get(base + "data/library.json");
  assert.equal(response.ok(), true);
  const shelf = await response.json();
  assert.ok(shelf.books.length > 0);
  let checked = 0;
  for (const book of shelf.books) {
    const meta = await (await page.request.get(`${base}data/${book.id}/meta.json`)).json();
    for (const part of [1, book.parts]) {
      await page.goto(`${base}#/${book.id}/${book.book}/${part}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#reader .chapter .v:not(.off), #reader .book-plate:not(.off)", { timeout: 20000 });
      const expected = meta.chapterTitles[book.book][part - 1] || book.title;
      await page.waitForFunction((wanted) => document.title.includes(wanted), expected, { timeout: 20000 });
      const title = await page.title();
      assert.ok(title.includes(expected), `${book.book}/${part}: expected ${expected}, got ${title}`);
      const rows = await page.locator("#reader .chapter .v:not(.off), #reader .book-plate:not(.off)").count();
      assert.ok(rows > 0, `${book.book}/${part}: no visible text or figure`);
      checked++;
    }
  }
  assert.equal(checked, 2 * shelf.books.length);
  assert.deepEqual(errors, [], "browser errors across books");
  console.log(`PASS: ${shelf.books.length} books · first and last parts opened (${checked} routes), no browser errors`);
} finally {
  await browser.close();
  if (server.listening) await new Promise((resolve) => server.close(resolve));
}
