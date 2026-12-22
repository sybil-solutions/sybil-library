import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const shelf = JSON.parse(fs.readFileSync(path.join(root, "web/data/library.json"), "utf8"));
const metaById = Object.fromEntries(shelf.books.map((book) => [book.book, book]));
const requiredSources = new Set(["notes-underground", "ivan-ilyich", "dream-ridiculous-man", "mystical-theology", "epic-gilgamesh", "1-enoch", "life-moses", "sandman", "black-monk", "willows", "marriage-heaven-hell", "book-of-job-blake", "crime-punishment", "brothers-karamazov", "demons", "idiot", "poor-folk", "white-nights", "gambler", "duel-chekhov", "anna-karenina", "war-peace", "dead-souls", "fathers-sons", "queen-spades", "around-world", "great-expectations", "christmas-carol", "sherlock-holmes", "time-machine", "war-worlds", "paradise-regained", "bhagavad-gita", "bushido", "call-cthulhu", "dunwich-horror", "shadow-over-innsmouth", "mountains-madness", "colour-out-of-space", "fall-usher", "dracula", "frankenstein", "divine-comedy"]);
const sqliteNoRoutes = ["fear-trembling", "book-disquiet", "sickness-unto-death", "stranger", "myth-sisyphus", "the-fall", "tunnel", "sailor-grace-sea", "golden-pavilion", "setting-sun", "blind-owl", "short-stay-hell", "library-of-babel", "aleph"];

test("verified editions are complete and independently addressed", () => {
  assert.equal(new Set(shelf.books.map((book) => book.id)).size, shelf.books.length);
  assert.ok(shelf.books.every((book) => book.id && book.title && book.author && book.sourceUrl && book.license));
  for (const id of requiredSources) assert.ok(metaById[id], `missing ${id}`);
  for (const id of sqliteNoRoutes) assert.equal(metaById[id], undefined, `protected title must not be uploaded: ${id}`);
  assert.ok(shelf.books.every((book) => book.parts > 0 && book.words > 0));
});

test("every book has nonempty first and last reading parts and valid source data", () => {
  for (const book of shelf.books) {
    const folder = path.join(root, "web/data", book.id);
    const chapters = JSON.parse(fs.readFileSync(path.join(folder, `${book.book}.json`), "utf8"));
    const meta = JSON.parse(fs.readFileSync(path.join(folder, "meta.json"), "utf8"));
    const all = JSON.parse(fs.readFileSync(path.join(folder, "all.json"), "utf8"));
    assert.equal(chapters.length, meta.total, book.book);
    assert.equal(chapters.length, book.parts, book.book);
    assert.equal(all.chapters.length, chapters.length, book.book);
    assert.equal(meta.chapterTitles[book.book].length, chapters.length, `chapter titles ${book.book}`);
    for (const chapter of chapters) {
      assert.ok(chapter.length > 0, `no text: ${book.book}`);
      assert.ok(chapter.every((row) => Array.isArray(row) && row.length >= 5 && String(row[2] || row[3] || "").trim().length > 0), `invalid rows: ${book.book}`);
    }
    const first = chapters[0][0];
    const last = chapters.at(-1).at(-1);
    for (const row of [first, last]) {
      assert.ok(!/full project gutenberg.*license|Start: Full License/i.test(row[2] || row[3] || ""), `${book.book} contains license material`);
    }
    if (book.cover) assert.ok(fs.statSync(path.join(root, "web", book.cover)).size > 100, `${book.book} cover missing`);
    for (const chapter of chapters) for (const row of chapter) for (const mark of row[3]) {
      if (mark[1] === 10) assert.ok(fs.existsSync(path.join(root, "web", mark[3])), `${book.book}: image missing ${mark[3]}`);
    }
  }
});

test("important source and art invariants hold", () => {
  for (const [book, parts, phrase] of [
    ["dream-ridiculous-man", 5, "I am a ridiculous person"],
    ["metamorphosis", 3, "monstrous verminous bug"],
    ["on-incarnation", 57, "come now, Macarius"],
    ["1-enoch", 108, "book of the words of righteousness"],
    ["marriage-heaven-hell", 37, "Without contraries is no progression"],
    ["crime-punishment", 42, "exceptionally hot evening"],
    ["white-nights", 6, "Nastenka"],
    ["war-peace", 365, "Genoa and Lucca"],
    ["dracula", 27, "Jonathan Harker"],
    ["bhagavad-gita", 19, "Bhagavad-Gita"],
    ["dunwich-horror", 1, "Dunwich"],
    ["divine-comedy", 103, "Midway upon the journey of our life"],
  ]) {
    const data = JSON.parse(fs.readFileSync(path.join(root, "web/data", book, `${book}.json`), "utf8"));
    assert.equal(data.length, parts, book);
    const text = data.flat(2).join(" ");
    assert.ok(text.toLowerCase().includes(phrase.toLowerCase()), `${book}: missing ${phrase}`);
  }
  const marriage = JSON.parse(fs.readFileSync(path.join(root, "web/data/marriage-heaven-hell/marriage-heaven-hell.json"), "utf8"));
  function plateCount(data) {
    let count = 0;
    for (const chapter of data) if (chapter.some((row) => row[3] && row[3].some((mark) => mark[1] === 10))) count++;
    return count;
  }
  assert.equal(plateCount(marriage), 27);
  const job = JSON.parse(fs.readFileSync(path.join(root, "web/data/book-of-job-blake/book-of-job-blake.json"), "utf8"));
  assert.equal(plateCount(job), 22);
  const comedy = JSON.parse(fs.readFileSync(path.join(root, "web/data/divine-comedy/divine-comedy.json"), "utf8"));
  assert.equal(comedy.length, 103);
  assert.match(comedy.at(-1).at(-1)[2], /The Love which moves the sun and the other stars\.$/);
});

test("Legge’s chapter numbers stay distinct from numbered paragraphs and the last chapter is complete", () => {
  const tao = JSON.parse(fs.readFileSync(path.join(root, "web/data/tao-te-ching/tao-te-ching.json"), "utf8"));
  assert.equal(tao.length, 81);
  assert.match(tao[0].at(-1)[2], /subtle and wonderful\.$/);
  assert.match(tao[1][0][2], /^1\. All in the world know the beauty/);
  assert.match(tao[2][0][2], /^1\. Not to value and employ/);
  assert.match(tao[3][0][2], /^1\. The Tao is \(like\) the emptiness/);
  assert.match(tao[5][0][2], /^The valley spirit dies not/);
  assert.equal(tao[5][0][3].filter(mark => mark[1] === 2).length, 6);
  assert.equal(tao[80].length, 3);
  assert.match(tao[80][1][2], /The sage does not accumulate/);
  assert.match(tao[80][2][2], /he does not strive\.$/);
});

test("the collection contains no replacement excerpts, machine translations or unauthorized modern uploads", () => {
  const modernProtectedIds = ["book-disquiet", "stranger", "myth-sisyphus", "the-fall", "tunnel", "sailor-grace-sea", "golden-pavilion", "setting-sun", "short-stay-hell", "library-of-babel", "aleph"];
  for (const id of modernProtectedIds) {
    assert.equal(metaById[id], undefined, `${id} cannot be replaced by a summary or mirror`);
    assert.equal(fs.existsSync(path.join(root, "web/data", id)), false, `${id} local data exists unexpectedly`);
  }
});
