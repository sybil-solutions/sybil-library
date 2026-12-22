import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (name) => JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));
const parts = read("web/data/rossetti/vita-nuova.json");
const edition = read("web/data/rossetti/all.json");
const meta = read("web/data/rossetti/meta.json");
const catalog = read("web/data/library.json");

test("the entire edition is present in the source's own four parts", () => {
  assert.equal(edition.id, "rossetti");
  assert.equal(edition.language, "en");
  assert.deepEqual(parts.map((part) => part.length), [12, 6, 129, 33]);
  assert.deepEqual(meta.chapterTitles["vita-nuova"], ["Prefatory Note", "Introduction", "La Vita Nuova", "Notes"]);
  assert.equal(parts[2][0][2], "In that part of the book of my memory before the which is little that can be read, there is a rubric, saying, Incipit Vita Nova.[4] Under such rubric I find written many things; and among them the words which I purpose to copy into this little book; if not all of them, at the least their substance.");
  assert.equal(parts[2].at(-1)[2], "THE END.");
  assert.equal(parts[3].at(-1)[2], "33. “Who is blessed throughout all ages.”");
});

test("all poems and all 33 notes survived import", () => {
  assert.equal(parts[2].filter((row) => row[3].some((mark) => mark[1] === 2)).length, 32);
  assert.deepEqual(parts[3].map((row) => row[0]), Array.from({ length: 33 }, (_, i) => i + 1));
  const main = parts[2].map((row) => row[2]).join(" ");
  for (const text of [
    "To every heart which the sweet pain doth move",
    "All ye that pass along Love’s trodden way",
    "Ladies that have intelligence in love",
    "My lady looks so gentle and so pure",
    "Beatrice is gone up into high Heaven",
    "Laus Deo."
  ]) assert.ok(main.includes(text), `missing ${text}`);
  assert.ok(parts[3][8][2].includes("Οὐδὲ ἐῴκει"));
  assert.ok(parts[3][30][2].includes("Qual è colui che forse di Croazia"));
});

test("styles, source metadata and real image assets are preserved", () => {
  assert.ok(parts.flat().some((row) => row[4].some((span) => span[2] === 1)), "italics missing");
  assert.equal(edition.source, "Project Gutenberg #41085");
  assert.equal(edition.sourceUrl, "https://www.gutenberg.org/ebooks/41085");
  assert.match(edition.audioUrl, /^https:\/\/librivox\.org\//);
  for (const name of ["cover.jpg", "front.jpg", "ill21a.png", "ill21b.png", "ill160.jpg"]) {
    const asset = path.join(root, "web/assets", name);
    assert.ok(fs.statSync(asset).size > 10000, `${name} missing or empty`);
  }
});

test("the built model retains working search, citation and pagination helpers", () => {
  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, "dist/lib/model.js"), "utf8"), sandbox);
  const M = sandbox.window.Model;
  const tr = { ...meta, chapters: parts };
  const paragraphs = [{ lead: true, verse: 1 }, { lead: true, verse: 2, flow: true, margin: 10 }];
  const layout = M.paginate(paragraphs, [3, 7], 10, 100);
  assert.deepEqual(Array.from(layout.pages, p => [p.top, p.bottom, p.first, p.last]), [[0, 90, 0, 1], [90, 110, 1, 1]]);
  assert.equal(M.paginate(paragraphs, [8, 7], 10, 100).pages[0].last, 0, "avoid a single line at the foot");
  paragraphs[1].flow = false;
  assert.equal(M.paginate(paragraphs, [3, 7], 10, 100).pages[0].last, 0, "keep a short poem intact");
  assert.equal(M.CANON.length, catalog.books.length);
  assert.equal(M.chapterLabel(tr, "vita-nuova", 3), "La Vita Nuova");
  assert.equal(M.referenceLabel(tr, "vita-nuova", 3, 12), "La Vita Nuova · ¶12");
  assert.equal(M.referenceLabel(tr, "vita-nuova", 4, 9), "La Vita Nuova · Notes · Note 9");
  const index = M.buildSearchIndex(tr);
  assert.ok(M.search(index, "new life", { accent: "#eb4034" }, 100, tr).length > 0);
  assert.ok(M.search(index, "beatrice", { accent: "#eb4034" }, 1000, tr).length > 20);
  const rendered = M.chapterItems(tr, "vita-nuova", 3, { redLetters: false });
  assert.equal(rendered.length, 129);
  assert.ok(rendered.some((item) => item.html.includes("<br/>")));
  assert.equal(M.nextChapter(tr, "vita-nuova", 4, 1), null);
  assert.equal(M.nextChapter(tr, "vita-nuova", 2, 1).chapter, 3);
});

test("the deployable bundle has no placeholders or external reader dependencies", () => {
  const worker = fs.readFileSync(path.join(root, "dist/sw.js"), "utf8");
  assert.ok(!worker.includes("__VERSION__"));
  assert.ok(!worker.includes("__DATA__"));
  assert.ok(worker.includes("library-shell-"));
  const html = fs.readFileSync(path.join(root, "dist/index.html"), "utf8");
  assert.ok(!html.includes('<link rel="stylesheet" href="style.css">'));
  assert.ok(html.includes("Literata"));
  assert.ok(!html.includes("fonts.googleapis.com"));
  assert.ok(fs.existsSync(path.join(root, "dist/LICENSES.md")));
});
