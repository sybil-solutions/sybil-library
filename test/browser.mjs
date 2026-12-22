import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const catalog = JSON.parse(fs.readFileSync(path.join(dist, "data/library.json"), "utf8"));
const groupSize = id => catalog.books.filter(book => book.groupId === id).length;
const shots = process.env.LIBRARY_SHOTS || "";
if (shots) fs.mkdirSync(shots, { recursive: true });
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".md": "text/markdown" };
let oldShelf = false;
const server = http.createServer((req, res) => {
  const requestUrl = new URL(req.url, "http://local");
  const pathname = decodeURIComponent(requestUrl.pathname);
  if (pathname === "/api/gutenberg/search") {
    const query = requestUrl.searchParams.get("q") || "";
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({
      query, mode: "all", page: 1, pages: 1, limit: 20, total: query.toLowerCase().includes("scarlet") ? 2 : 0,
      results: query.toLowerCase().includes("scarlet") ? [
        { id: 33, title: "The Scarlet Letter", author: "Nathaniel Hawthorne", language: "en",
          subjects: ["Adultery -- Fiction"], bookshelves: [], issued: "1992-06-01",
          url: "https://www.gutenberg.org/ebooks/33", htmlUrl: "https://www.gutenberg.org/ebooks/33.html.images",
          epubUrl: "https://www.gutenberg.org/ebooks/33.epub3.images",
          textUrl: "https://www.gutenberg.org/cache/epub/33/pg33.txt" },
        { id: 25344, title: "The Scarlet Letter", author: "Nathaniel Hawthorne", language: "en",
          subjects: ["Adultery -- Fiction"], bookshelves: [], issued: "2008-11-03",
          url: "https://www.gutenberg.org/ebooks/25344", htmlUrl: "https://www.gutenberg.org/ebooks/25344.html.images",
          epubUrl: "https://www.gutenberg.org/ebooks/25344.epub3.images",
          textUrl: "https://www.gutenberg.org/cache/epub/25344/pg25344.txt" },
      ] : [],
    }));
    return;
  }
  let target = path.resolve(dist, "." + (pathname === "/" ? "/index.html" : pathname));
  if (!target.startsWith(dist + path.sep)) { res.writeHead(403).end(); return; }
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) target = path.join(dist, "index.html");
  res.setHeader("Content-Type", types[path.extname(target)] || "application/octet-stream");
  // Simulate a previous release on this origin without keeping another build.
  if (oldShelf && pathname === "/sw.js") {
    res.end(fs.readFileSync(target, "utf8").replace("library-shell-", "library-shell-previous-"));
    return;
  }
  if (oldShelf && pathname === "/data/library.json") {
    const shelf = JSON.parse(fs.readFileSync(target, "utf8"));
    shelf.books = [shelf.books.find(book => book.id === "rossetti"), ...shelf.books.filter(book => book.id !== "rossetti").slice(0, 58)];
    res.end(JSON.stringify(shelf));
    return;
  }
  fs.createReadStream(target).pipe(res);
});
const externalBase = process.env.LIBRARY_BASE_URL || "";
if (!externalBase) await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = externalBase || `http://127.0.0.1:${server.address().port}/`;
const vita = base + "#/rossetti/vita-nuova/3/3";
const vitaLibrary = vita + "?sheet=library";
const catalogRows = ".s-library .library-book:not([data-place])";
const launchArgs = ["--no-sandbox"];
if (process.env.LIBRARY_HOST_RESOLVER_RULES) launchArgs.push("--host-resolver-rules=" + process.env.LIBRARY_HOST_RESOLVER_RULES);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", headless: true, args: launchArgs });
const errors = [];
const attachErrors = (page) => {
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
};
const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, name + ".png"), fullPage: false }); };
const closeSheet = async (page) => {
  const close = page.locator("#layers [data-close]:visible").first();
  if (await close.count()) await close.click();
  for (let n = 0; n < 4 && await page.locator("#layers .sheet").count(); n++) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(80);
  }
  await page.waitForSelector("#layers .sheet", { state: "detached" });
};

async function checkVitaSheet(page) {
  await page.waitForSelector('.s-library.mode .shelf-detail[data-tid="rossetti"][data-book="vita-nuova"] .detail-cell[aria-current="true"][data-chapter="3"]');
  assert.equal(page.url(), vitaLibrary);
  assert.equal(await page.locator(catalogRows).count(), catalog.books.length);
  assert.equal(await page.locator(".detail-title").innerText(), "La Vita Nuova");
  assert.match(await page.locator(".detail-note").innerText(), /Dante Gabriel Rossetti/);
  assert.equal(await page.locator(".detail-resume:visible").innerText(), "Continue at part 3 · ¶3");
  assert.equal(await page.locator(".library-book.at").getAttribute("data-tid"), "rossetti");
}

async function checkVitaReader(page) {
  await page.waitForSelector("#layers .sheet", { state: "detached" });
  assert.equal(page.url(), vita);
  const paragraph = page.locator('#reader .v[data-v="3"]:not(.off)').first();
  assert.match(await paragraph.innerText(), /I say that, from that time forward, Love quite governed my soul/);
  const box = await paragraph.boundingBox();
  assert.ok(box.y < page.viewportSize().height && box.y + box.height > 0);
}

async function testShelfUpgrade() {
  oldShelf = true;
  const context = await browser.newContext();
  try {
    const shelf = await context.newPage(), search = await context.newPage();
    for (const tab of [shelf, search]) {
      attachErrors(tab);
      await tab.goto(vitaLibrary, { waitUntil: "networkidle" });
      await tab.waitForFunction(() => !!navigator.serviceWorker.controller);
      assert.equal(await tab.locator(catalogRows).count(), 59);
    }
    await search.locator("#lib-q").fill("Dante");
    oldShelf = false;
    await search.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await shelf.waitForFunction(([selector, size]) => document.querySelectorAll(selector).length === size, [catalogRows, catalog.books.length]);
    await checkVitaSheet(shelf);
    await search.waitForSelector('#notice[data-kind="update"] .n-act');
    assert.equal(await search.locator("#lib-q").inputValue(), "Dante");
    await search.locator("#notice .n-act").click();
    await checkVitaSheet(search);
    await context.setOffline(true);
    await shelf.reload();
    await checkVitaSheet(shelf);
    await shelf.locator(".detail-resume").click();
    await checkVitaReader(shelf);
    console.log(`PASS 59 to ${catalog.books.length} books in two tabs, active filter preserved, update button clickable above the shelf and offline passage reload`);
  } finally {
    oldShelf = false;
    await context.close();
  }
}

try {
  if (!externalBase) await testShelfUpgrade();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: "dark" });
  const page = await context.newPage(); attachErrors(page);
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForSelector(".s-library .library-book");
  const bookIds = await page.locator(".library-book").evaluateAll(cards => cards.map(card => card.dataset.book));
  assert.deepEqual(bookIds.sort(), catalog.books.map(book => book.book).sort());
  assert.equal(new Set(bookIds).size, bookIds.length);
  await page.waitForSelector(".detail-cover img");
  assert.equal(await page.locator(".detail-cover img").evaluate((img) => img.complete && img.naturalWidth > 0), true);
  assert.equal(await page.locator(".detail-title").innerText(), "Notes from Underground");
  assert.equal(await page.locator(".detail-cell").count(), 22);
  await shot(page, "desktop-library");

  await page.locator("#lib-section").selectOption("dark");
  assert.equal(await page.locator(".library-book").count(), groupSize("dark"));
  await page.locator("#lib-section").selectOption("path");
  assert.equal(await page.locator(".library-book").count(), catalog.recommended.length);
  await page.locator("#lib-section").selectOption("all");
  await page.locator("#lib-q").fill("dostoevsky");
  assert.equal(await page.locator(".library-book").count(), catalog.books.filter(book => /dostoevsky/i.test(book.author)).length);
  assert.match(await page.locator(".lb-title").first().innerText(), /Crime and Punishment|Notes from Underground/);
  await page.locator(".library-book[data-book=notes-underground]").click();
  assert.equal(await page.locator(".detail-title").innerText(), "Notes from Underground");
  assert.equal(await page.locator(".detail-cell").count(), 22);
  await page.waitForSelector(".detail-grid .detail-cell");
  await page.waitForSelector(".detail-hint");
  await page.locator("[data-clear]").click();
  assert.equal(await page.locator(".library-book").count(), catalog.books.length);

  await page.locator(".library-book[data-book='vita-nuova']").first().click();
  await page.waitForSelector(".detail-cell");
  assert.equal(await page.locator(".detail-cell").count(), 4);
  await page.locator(".detail-cell[data-chapter='3']").click();
  await page.waitForSelector("#layers .sheet", { state: "detached" });
  await page.waitForSelector("#reader .spread .v[data-v='1']:not(.off)");
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator(".leaf:visible").count(), 2);
  const place = await page.locator(".folio").innerText();
  const latin = page.locator(".leaf:first-child .gloss").first();
  await latin.click();
  const popup = page.locator("dialog.translation[open]");
  assert.equal(await popup.locator(".meaning").innerText(), "Here beginneth the new life.");
  assert.match(await popup.innerText(), /Rossetti · Note 4/);
  assert.equal(await page.locator(".s-verse").count(), 0);
  await shot(page, "desktop-translation");
  await page.keyboard.press("Escape");
  await popup.waitFor({state:"detached"});
  await latin.press("Enter");
  await popup.locator(".x").click();
  assert.equal(await page.locator(".folio").innerText(), place);
  await page.locator(".leaf:first-child .v[data-v='2']").press("Enter");
  await page.locator(".s-verse [data-act='translate']").click();
  assert.equal(await popup.locator(".meaning").count(), 3);
  assert.match(await popup.innerText(), /stronger than I/);
  await popup.locator(".x").click();
  await closeSheet(page);
  const spacing = () => page.locator(".leaf:first-child .v").first().evaluate(row => {
    const text = row.querySelector(".t"), css = getComputedStyle(text);
    return {
      line: parseFloat(css.lineHeight) / parseFloat(css.fontSize),
      gap: row.nextElementSibling.querySelector(".t").getBoundingClientRect().top - text.getBoundingClientRect().bottom
    };
  });
  const relaxed = await spacing();
  assert.ok(relaxed.line > 1.8 && relaxed.gap >= 24);
  await page.locator(".aa").click();
  await page.locator("[data-set='spacing'][data-value='open']").click();
  const open = await spacing();
  assert.ok(open.line > relaxed.line && open.gap > relaxed.gap);
  await page.locator("[data-set='spacing'][data-value='compact']").click();
  const compact = await spacing();
  assert.ok(compact.line < relaxed.line && compact.gap < relaxed.gap);
  await page.locator("[data-set='spacing'][data-value='relaxed']").click();
  await page.locator("[data-set='layout'][data-value='scroll']").click();
  await closeSheet(page);
  await page.waitForSelector("#reader > .chapter .v[data-v='1']");
  await page.evaluate(() => document.fonts.ready);
  const measure = await page.locator("#reader .v .t").first().evaluate((node) => {
    const css = getComputedStyle(node);
    return [parseFloat(css.fontSize), parseFloat(css.lineHeight), node.clientWidth];
  });
  assert.ok(measure[0] >= 19 && measure[1] >= 1.7 * measure[0] && measure[2] <= 33 * measure[0]);
  assert.equal(await page.locator("#reader .v .note-ref").first().innerText(), "4");
  await page.waitForSelector("#layers .sheet", { state: "detached" });
  await shot(page, "desktop-flow");
  await page.locator("#reader .v[data-v='10']").evaluate(row => row.scrollIntoView());
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("library.state"))?.last.verse === 10);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("#reader > .chapter");
  await page.evaluate(() => document.fonts.ready);
  assert.ok(Math.abs((await page.locator(".v[data-v='10']").boundingBox()).y - (await page.locator("#header").boundingBox()).height) < 40);
  await page.locator(".aa").click();
  await page.locator("[data-set='layout'][data-value='pages']").click();
  await closeSheet(page);
  await page.waitForSelector("#reader .spread .v[data-v='10']:not(.off)");
  await page.locator(".aa").click();
  await page.locator("[data-set='layout'][data-value='scroll']").click();
  await closeSheet(page);
  await page.locator("#reader > .chapter .v[data-v='10']").waitFor();
  const restored = await page.locator(".v[data-v='10']").boundingBox();
  assert.ok(restored.y < 940 && restored.y + restored.height > 70, "layout switch lost paragraph 10 at " + restored.y);
  await page.locator(".aa").click();
  await page.locator("[data-set='layout'][data-value='pages']").click();
  await closeSheet(page);
  await page.keyboard.press("Home");
  await page.waitForSelector("#reader .spread .v[data-v='1']:not(.off)");
  await page.waitForSelector("#reader .leaf:first-child .v[data-v='2']:not(.off)");
  await shot(page, "desktop-pages");
  assert.match(await page.locator("#reader").innerText(), /In that part of the book of my memory/);
  assert.ok(await page.locator("#reader .folio").innerText() !== "");
  const folio = await page.locator("#reader .folio").innerText();
  await page.locator("#reader .edge[data-turn='1']").click();
  assert.notEqual(await page.locator("#reader .folio").innerText(), folio, "desktop page control did not turn");
  await shot(page, "desktop-reader");

  await page.locator(".head-tools [data-open='search']").click();
  await page.waitForSelector("#s-q");
  await page.locator("#s-q").fill("Incipit Vita Nova");
  await page.waitForFunction(() => {
    const out = document.querySelector("#s-out");
    return out && !out.querySelector(".progress") && out.textContent.includes("All books") && out.querySelector(".hit");
  });
  assert.ok(await page.locator("#s-out .hit").count() > 0);
  await shot(page, "desktop-search");
  await page.locator("#s-q").fill("scarlet letter");
  await page.waitForFunction(() => document.querySelector("#s-out")?.querySelector(".hit"));
  await page.locator("#s-chips [data-scope='gutenberg']").click();
  await page.waitForSelector("#s-out .gcard");
  assert.equal(await page.locator("#s-out .gcard").count(), 2);
  assert.match(await page.locator("#s-out .gcard .ref").first().innerText(), /The Scarlet Letter/);
  assert.equal(await page.locator("#s-out .gcard .hit").first().getAttribute("href"), "https://www.gutenberg.org/ebooks/33");
  assert.match(await page.locator("#s-out .gcard .gsub").first().innerText(), /Adultery/);
  await shot(page, "desktop-gutenberg-search");
  await page.locator("#s-chips [data-scope='all']").click();
  await page.locator("#s-q").fill("Incipit Vita Nova");
  await page.waitForFunction(() => {
    const out = document.querySelector("#s-out");
    return out && !out.querySelector(".progress") && !out.querySelector(".gcard") && out.textContent.includes("All books") && out.querySelector(".hit");
  });
  await page.locator("#s-out .hit").first().click();
  await page.waitForSelector("#layers .sheet", { state: "detached" });
  assert.match(page.url(), /#\/rossetti\/vita-nuova\/\d+\/\d+/);
  const verse = Number(page.url().match(/\/(\d+)(?:-(\d+))?\??[^/]*$/)?.[1] || page.url().split("/").at(-1));
  const row = page.locator(`#reader .v[data-v='${verse}']`).first();
  await row.click();
  await page.waitForSelector(".s-verse .acts");
  await page.locator(".s-verse [data-colour='1']").click();
  let saved = await page.evaluate(() => JSON.parse(localStorage.getItem("library.state")));
  assert.ok(Object.values(saved.highlights).some((value) => value === 1 || value === "1"));

  await page.locator(".s-verse [data-act='note']").click();
  await page.waitForSelector("#note");
  await page.locator("#note").fill("A note on this passage.");
  await page.locator("[data-save]").click();
  await page.waitForSelector(".s-verse .acts");
  await page.locator(".s-verse [data-act='bookmark']").click();
  saved = await page.evaluate(() => JSON.parse(localStorage.getItem("library.state")));
  assert.ok(Object.values(saved.notes).includes("A note on this passage."));
  assert.ok(Object.keys(saved.bookmarks).length > 0);

  await page.locator(".s-verse [data-act='share']").click();
  await page.waitForSelector(".s-share #share-url");
  assert.match(await page.locator("#share-url").inputValue(), /#\/rossetti\/vita-nuova\//);
  await closeSheet(page);

  await page.locator(".head-title[data-open=library]").click();
  await page.waitForSelector(".s-library .library-book");
  await page.locator("#lib-section").selectOption("marks");
  assert.equal(await page.locator(".library-book[data-place]").first().getAttribute("data-place"), Object.keys(saved.bookmarks)[0]);
  await closeSheet(page);

  await page.evaluate(() => { location.hash = '#/rossetti/vita-nuova/3/3?sheet=saved'; });
  await page.waitForSelector(".s-saved");
  assert.match(await page.locator(".s-saved").innerText(), /A note on this passage./);
  await closeSheet(page);

  await page.locator(".aa[data-open='settings']").click();
  await page.waitForSelector(".s-settings #size");
  await page.locator("[data-set='theme'][data-value='light']").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  await page.locator("#size").evaluate((input) => { input.value = "4"; input.dispatchEvent(new Event("input", { bubbles: true })); });
  assert.equal(await page.locator("html").evaluate((node) => node.style.getPropertyValue("--fs")), "22.5px");
  await page.locator(".s-settings [data-sheet='about-book']").click();
  await page.waitForSelector(".s-about-book");
  assert.equal(await page.locator(".s-about-book a[href*='gutenberg.org']").count() > 0, true);
  assert.equal(await page.locator(".s-about-book a[href*='librivox.org']").count() > 0, true);
  await shot(page, "desktop-about");
  await closeSheet(page);

  await page.goto(base + "#/rossetti/vita-nuova/3/5", { waitUntil: "networkidle" });
  await page.waitForSelector("#reader .v[data-v='5']:not(.off)");
  assert.match(page.url(), /3\/5$/);
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  assert.equal(await page.locator("html").evaluate((node) => node.style.getPropertyValue("--fs")), "22.5px");
  await page.reload({ waitUntil: "networkidle" });
  saved = await page.evaluate(() => JSON.parse(localStorage.getItem("library.state")));
  assert.ok(Object.keys(saved.bookmarks).length > 0);
  assert.ok(Object.values(saved.notes).includes("A note on this passage."));
  await page.goto(vitaLibrary);
  await checkVitaSheet(page);
  await page.locator(".detail-cell[data-chapter='3']").click();
  await checkVitaReader(page);
  await page.goto(base + "#/divine-comedy/divine-comedy/1/1?sheet=library");
  await page.waitForSelector('.shelf-detail[data-book="divine-comedy"] .detail-cell[aria-current="true"]');
  // Change only the hash while the same Library sheet is open.
  await page.goto(vitaLibrary);
  await checkVitaSheet(page);
  await page.reload({ waitUntil: "networkidle" });
  await checkVitaSheet(page);
  await shot(page, "desktop-vita-library");
  await page.locator(".detail-resume").click();
  await checkVitaReader(page);
  await page.goto(vitaLibrary);
  await page.locator("#lib-section").selectOption("recent");
  await page.waitForSelector(".library-book.at[data-place]");
  await page.locator(".detail-cell[data-chapter='4']").click();
  await page.waitForSelector("#layers .sheet", { state: "detached" });
  await page.waitForFunction(() => document.title.includes("Notes"));
  assert.equal(page.url(), base + "#/rossetti/vita-nuova/4");
  console.log("PASS desktop Rossetti part 3, paragraph 3 with Library open, changing books, reloading and resuming");
  await context.close();

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: "dark" });
  const mobile = await mobileContext.newPage(); attachErrors(mobile);
  await mobile.goto(base, { waitUntil: "networkidle" });
  await mobile.waitForSelector(".s-library .library-book");
  await mobile.locator("#lib-section").selectOption("ancient");
  assert.equal(await mobile.locator(".library-book").count(), groupSize("ancient"));
  await mobile.locator("#lib-section").selectOption("all");
  await mobile.locator(".shelf-now button").tap();
  await mobile.locator(".s-chapters [data-chapter='3']").click();
  await mobile.waitForSelector("#reader > .chapter");
  assert.equal(await mobile.locator("#reader .spread").count(), 0);
  assert.equal(await mobile.locator("#bar .place").count(), 3);
  assert.equal(await mobile.locator("#bar .place[data-open='library']").count(), 1);
  assert.equal(await mobile.locator("#bar .place[data-open='search']").count(), 1);
  assert.equal(await mobile.locator("#bar .place[data-open='saved']").count(), 1);
  await mobile.waitForSelector("#layers .sheet", { state: "detached" });
  await shot(mobile, "phone-reader");
  await mobile.locator(".gloss .note-ref").first().tap();
  assert.equal(await mobile.locator("dialog[open] .meaning").innerText(), "Here beginneth the new life.");
  await shot(mobile, "phone-translation");
  await mobile.locator("dialog[open] .x").tap();
  await mobile.locator(".v[data-v='1'] .t").evaluate(node => {
    const range = document.createRange();
    range.setStart(node.firstChild, 0); range.setEnd(node.firstChild, 12);
    getSelection().removeAllRanges(); getSelection().addRange(range);
    Object.defineProperty(window, "Translator", { value: undefined, configurable: true });
  });
  await mobile.locator(".translate-selection").tap();
  const link = await mobile.locator(".translation[open] a").getAttribute("href");
  assert.equal(new URL(link).searchParams.get("text"), "In that part");
  await mobile.locator(".translation[open] .x").tap();
  await mobile.locator("#bar [data-step='1']").click();
  await mobile.waitForFunction(() => document.querySelector(".head-name")?.textContent.includes("Notes"));
  assert.match(await mobile.locator("#reader").innerText(), /1\. Gentile\./);
  await mobile.locator("#reader .v[data-v='1']").first().click();
  await mobile.waitForSelector(".s-verse .acts");
  assert.match(await mobile.locator(".s-verse .hint").innerText(), /paragraph/);
  await shot(mobile, "phone-passage");
  await closeSheet(mobile);
  await mobile.locator(".head-title[data-open='library']").click();
  await mobile.waitForSelector(".s-library .library-grid");
  await mobile.locator(".s-library").evaluate(el => Promise.all(el.getAnimations().map(anim => anim.finished)));
  await shot(mobile, "phone-library");
  await mobile.goto(base + "#/peasant-marey/peasant-marey/1");
  await mobile.locator(".gloss[lang=fr]").first().tap();
  assert.equal(await mobile.locator("dialog[open] .meaning").innerText(), "I hate these bandits!");
  await mobile.locator("dialog[open] .x").tap();
  // Exercise native API integration without installing language packs in CI.
  await mobile.evaluate(() => {
    Object.defineProperty(window, "LanguageDetector", { value: { create: async () => ({
      detect: async () => [{ detectedLanguage: "fr", confidence: .98 }], destroy() {}
    }) } });
    Object.defineProperty(window, "Translator", { value: { create: async options => ({
      translate: async text => options.sourceLanguage + " → " + options.targetLanguage + " " + text, destroy() {}
    }) } });
    const text = document.querySelector(".gloss[lang=fr] i").firstChild;
    const range = document.createRange();
    range.setStart(text, 0); range.setEnd(text, 7);
    getSelection().removeAllRanges(); getSelection().addRange(range);
  });
  await mobile.locator(".translate-selection").tap();
  await mobile.locator("dialog[open] .meaning").getByText("fr → en Je haïs").waitFor();
  assert.equal(await mobile.locator("dialog[open] a").count(), 0);
  await mobile.locator("dialog[open] .x").tap();
  await mobile.goto(vitaLibrary);
  await mobile.waitForSelector('.s-library .shelf-now [data-tid="rossetti"]');
  assert.equal(mobile.url(), vitaLibrary);
  assert.match(await mobile.locator(".shelf-now").innerText(), /Part 3 of 4 · ¶3/);
  await mobile.locator(".shelf-now button").tap();
  await mobile.locator('.s-chapters [data-chapter="3"][aria-current="true"]').tap();
  await checkVitaReader(mobile);
  console.log("PASS mobile Rossetti part 3, paragraph 3 via Library and Contents");
  await mobileContext.close();

  assert.deepEqual(errors, [], "browser console or page errors");
  console.log("PASS desktop offline translations, keyboard, paragraph translation, shelf, 4 parts, spreads/page turn, search, highlight, note, bookmark, share, saved, settings, sources, deep links and reload persistence");
  console.log("PASS mobile translation, external opt-in, mocked native translation, reader, 3-item bottom nav, Notes navigation, passage sheet and shelf");
  if (shots) console.log("screenshots:", shots);
} finally {
  await browser.close();
  if (server.listening) await new Promise((resolve) => server.close(resolve));
}
