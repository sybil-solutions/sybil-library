import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));

function model() {
  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, "dist/lib/model.js"), "utf8"), sandbox);
  return sandbox.window.Model;
}

test("source block quotes are preserved with nesting depth across pipelines", () => {
  const shelf = read("web/data/library.json");
  let quotedRows = 0, quotedBooks = 0;
  for (const book of shelf.books) {
    const edition = read(`web/data/${book.id}/all.json`);
    const rows = edition.chapters.flat().filter((row) => row[3].some((mark) => mark[0] === 0 && mark[1] === 11));
    if (rows.length) quotedBooks++;
    quotedRows += rows.length;
  }
  assert.ok(quotedBooks >= 15, `expected block quotes across books, got ${quotedBooks}`);
  assert.ok(quotedRows >= 200, `expected at least 200 block-quoted rows, got ${quotedRows}`);

  const jekyll = read("web/data/jekyll-hyde/all.json");
  const quotes = jekyll.chapters[7].filter((row) => row[3].some((mark) => mark[0] === 0 && mark[1] === 11));
  assert.ok(quotes.length >= 2);
  assert.match(quotes[0][2], /My dear Utterson/);
});

test("quoted prose renders with block-quote depth without masking source emphasis", () => {
  const M = model();
  const jekyllMeta = read("web/data/jekyll-hyde/meta.json");
  const jekyll = { ...jekyllMeta, chapters: read("web/data/jekyll-hyde/all.json").chapters };
  const items = M.chapterItems(jekyll, "jekyll-hyde", 8, { redLetters: false, plain: false, rtl: false });
  assert.ok(items.some((item) => item.type === "verse" && item.quote === 1));
  const flow = M.chapterFlow(jekyll, "jekyll-hyde", 8, {});
  assert.ok(flow.blocks.some((block) => block.type === "bq" && block.level === 1));
  const html = M.flowHtml(flow, {
    line: 24, gap: 12, gutter: 30, indent: 14, numberSize: 14, labelSize: 11,
    pixel: "", number: "#888888", soft: "#bbbbbb", strong: "#ffffff", accent: "#eb4034",
    digit: 8, dash: 4
  }).html;
  assert.ok(html.includes("▎"), "block quote marker missing");
  assert.ok(!html.includes("undefined"));
});

test("italics, weight and small caps survive the model and reader stylesheet", () => {
  const M = model();
  const load = (name) => {
    const meta = read(`web/data/${name}/meta.json`);
    return { ...meta, chapters: read(`web/data/${name}/all.json`).chapters };
  };
  const opts = { redLetters: false, plain: false, rtl: false };
  const notes = load("notes-underground");
  assert.ok(M.chapterItems(notes, notes.id, 1, opts).some((item) => item.html.includes("<i>")));
  const comedy = load("divine-comedy");
  assert.ok(M.chapterItems(comedy, comedy.id, 77, opts).some((item) => item.html.includes("<b>")));
  const dracula = load("dracula");
  assert.ok(M.chapterItems(dracula, dracula.id, 1, opts).some((item) => item.html.includes("small-caps")));
  const css = fs.readFileSync(path.join(root, "dist/index.html"), "utf8");
  assert.match(css, /\.v\.bq \.t\s*\{[^}]*border-inline-start/);
  assert.match(css, /\.v\.bq2 \.t\s*\{[^}]*border-inline-start-width/);
  assert.match(css, /\.v \.t em, \.v \.t i\s*\{[^}]*font-style:\s*italic/);
  assert.match(css, /\.v \.t b, \.v \.t strong\s*\{[^}]*font-weight:\s*640/);
});
