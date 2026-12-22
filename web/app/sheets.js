// Library shelves, part navigation, full-text search, passage tools, settings
// and source information. Layout and controls follow the original Bible UI.
import { M, $, $$, esc, icon, state, settings, activity, save, saveSettings, mutateMark, applyAppearance, toast, copyText, whenLabel, SIZES } from "./core.js";
import { library, chapters } from "./library.js";
import { translatePassage } from "./translate.js";
import { paged } from "./pages.js";
import * as data from "./data.js";
import { view, go, openSheet, closeSheets, backSheet, silent, translationForBook, selection, selectionLabel, selectionText, refreshChapter, redrawLayer, linkTo, here } from "./app.js";
import { installKind, install } from "./pwa.js";

function title(text, sub, back) {
  return '<div class="sheet-title"><div>' +
    (back ? '<button type="button" class="back" data-back>' + icon("left", 18) + esc(back) + "</button>" : "") +
    "<h2>" + esc(text) + "</h2>" + (sub ? "<p>" + esc(sub) + "</p>" : "") + "</div>" +
    '<button type="button" class="x" data-close aria-label="Close">' + icon("close", 20) + "</button></div>";
}
function chip(label, on, attrs) {
  return '<button type="button" class="chip' + (on ? " on" : "") + '" aria-pressed="' + (on ? "true" : "false") + '" ' + (attrs || "") + ">" + esc(label) + "</button>";
}
function seg(name, items, current) {
  return '<div class="seg" role="group">' + items.map((item) => '<button type="button" data-set="' + name + '" data-value="' + item[0] +
    '" aria-pressed="' + (item[0] === current ? "true" : "false") + '">' + esc(item[1]) + "</button>").join("") + "</div>";
}
function toggle(name, on, label) {
  return '<button type="button" class="toggle" role="switch" data-toggle="' + name + '" aria-checked="' + (on ? "true" : "false") + '" aria-label="' + esc(label) + '"></button>';
}
function plural(count, word) { return count + " " + word + (count === 1 ? "" : "s"); }
const EXTERNAL = ' target="_blank" rel="noopener"';

function hero(tr) {
  const id = view.book, title = M.bookName(tr, id), subtitle = id === "vita-nuova" ? "The New Life" : "";
  return '<div class="book-hero">' + (tr.cover ? '<img src="' + esc(tr.cover) + '" alt="Source edition cover for ' + esc(title) + '" width="260" height="390">' : "") +
    '<div><div class="eyebrow">' + esc(tr.group || "Complete books") + '</div><h3>' + esc(title) + "</h3>" + (subtitle ? '<div class="original">' + esc(subtitle) + "</div>" : "") +
    '<p class="byline">' + esc(tr.author || "") + '</p><p class="edition">' + esc((tr.translator ? tr.translator + " · " : "") + (tr.published || "")) + "</p>" +
    '<p class="synopsis">' + esc(tr.description || "") + "</p></div></div>";
}

// ================================================================ Search
function referenceIn(query, tr) {
  const text = query.trim();
  if (!text) return null;
  if (!/\d/.test(text) && !M.exactBook(text.toLowerCase().replace(/\./g, " "), tr)) return null;
  if (/^[\d\s:.-]+$/.test(text) && !/^\d+(:\d+(-\d+)?)?$/.test(text.replace(/\s+/g, ""))) return null;
  return M.parseReference(text, view.book, tr);
}
async function passageText(book, chapter, verse) {
  try {
    const tr = await data.translation(translationForBook(book));
    await data.book(tr, book);
    const row = M.verseData(tr, book, chapter, verse || M.chapterVerses(tr, book, chapter)[0][0]);
    return row ? M.plainText(row) : "";
  } catch (error) { return ""; }
}

function search(body, route) {
  const tr = view.tr;
  const SCOPES = ["all", "book", "part", "gutenberg"];
  let query = route.params.q || "", scope = SCOPES.includes(route.params.in) ? route.params.in : "all", words = route.params.words === "1", limit = 60, remotePage = 1, run = 0, timer = 0;
  body.innerHTML = '<div class="search-top"><label class="field">' + icon("search", 18) +
    '<input type="search" id="s-q" placeholder="Words or a reference" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search" aria-label="Search">' +
    '<button type="button" class="clear" data-clear aria-label="Clear">' + icon("close", 16) + "</button></label>" +
    '<button type="button" class="cancel" data-close>Cancel</button></div><div class="chips" id="s-chips" hidden></div><div class="pad" id="s-out" style="padding-top: 18px"></div>';
  const input = $("#s-q", body), out = $("#s-out", body), chips = $("#s-chips", body);
  input.value = query;

  function remember() {
    const text = query.trim();
    if (!text) return;
    state.searches = [text].concat(state.searches.filter((item) => item !== text)).slice(0, 6);
    save();
  }
  function card(place, primary) {
    return '<button type="button" class="card' + (primary ? " primary" : "") + '" style="margin-top: 8px" data-go="' + place.book + ":" + place.chapter + ":" + (place.verse || 0) + ":" + (place.end || 0) + '">' +
      '<span><span class="ref">' + esc(M.referenceLabel(tr, place.book, place.chapter, place.verse || undefined, place.end || undefined)) + '</span><span class="txt" data-text="' + place.book + '"></span></span>' + icon("arrow", 18) + "</button>";
  }
  function idle() {
    chips.hidden = true;
    const tip = (code, what) => '<div class="tip"><code>' + code + "</code><span>" + what + "</span></div>";
    out.innerHTML = (state.searches.length ? '<div class="eyebrow">Recent</div>' + state.searches.map((item) =>
        '<button type="button" class="past" data-past="' + esc(item) + '">' + icon("clock", 16) + "<span>" + esc(item) + "</span></button>").join("") : "") +
      '<div class="eyebrow" style="margin-top: ' + (state.searches.length ? 20 : 0) + 'px">How search reads what you type</div>' +
      tip("la vita 3:12", "a reading part and paragraph") + tip("love beatrice", "every word must appear") +
      tip("“new life”", "an exact phrase") + tip("-death", "leave a word out");
  }
  function goTo(ref) {
    chips.hidden = true;
    out.innerHTML = '<div class="eyebrow">Go to</div>' + card(ref, true) +
      '<button type="button" class="past" style="margin-top: 16px" data-words>' + icon("search", 16) + "<span>Search the text for “" + esc(query.trim()) + "”</span></button>";
    passageText(ref.book, ref.chapter, ref.verse).then((text) => {
      const node = $("[data-text]", out);
      if (node) node.textContent = text || "Open this reading part.";
    });
  }
  function scopes() {
    chips.hidden = false;
    chips.innerHTML = chip("All books", scope === "all", 'data-scope="all"') + chip("This book", scope === "book", 'data-scope="book"') +
      chip(M.partTitle(tr, view.book, view.chapter), scope === "part", 'data-scope="part"') +
      chip("Project Gutenberg", scope === "gutenberg", 'data-scope="gutenberg"');
  }
  async function findGutenberg() {
    const mine = run;
    scopes();
    out.innerHTML = '<div class="progress"><div class="eyebrow">Searching Project Gutenberg catalogue…</div><div class="track"><div class="fill" style="width: 35%"></div></div>' +
      '<p class="quiet">Searching titles, authors, subjects and bookshelves. Books stay on gutenberg.org until opened.</p></div>';
    try {
      const result = await data.gutenberg(query, remotePage);
      if (mine !== run) return;
      const rows = result.results.map((hit) => {
        const meta = [hit.author || "Project Gutenberg", hit.language && hit.language !== "en" ? hit.language.toUpperCase() : ""].filter(Boolean).join(" · ");
        const subject = hit.subjects && hit.subjects[0] ? '<span class="gsub">' + esc(hit.subjects[0]) + "</span>" : "";
        return '<div class="gcard"><a class="hit" href="' + esc(hit.url) + '" target="_blank" rel="noopener">' +
          '<span class="ref">' + esc(hit.title) + '</span><span class="snip">' + esc(meta) + "</span>" + subject + "</a>" +
          '<div class="glinks"><a class="btn" href="' + esc(hit.epubUrl) + '" target="_blank" rel="noopener">EPUB</a>' +
          '<a class="btn" href="' + esc(hit.textUrl) + '" target="_blank" rel="noopener">Plain text</a>' +
          '<span>Project Gutenberg #' + hit.id + "</span></div></div>";
      }).join("");
      const nav = result.pages > 1
        ? '<div class="gpager"><button type="button" class="more" data-gpage="-1"' + (result.page <= 1 ? " disabled" : "") + '>Previous</button>' +
          '<span class="eyebrow">Page ' + result.page + " of " + result.pages + '</span><button type="button" class="more" data-gpage="1"' +
          (result.page >= result.pages ? " disabled" : "") + '>Next</button></div>' : "";
      out.innerHTML = '<div style="display: flex; justify-content: space-between; gap: 10px"><div class="eyebrow">' +
        (result.total >= 1000 ? "1,000+" : result.total.toLocaleString("en-US")) + " " + (result.total === 1 ? "book" : "books") +
        '</div><div class="eyebrow">Project Gutenberg catalogue</div></div>' +
        (rows || '<p class="quiet">No Project Gutenberg books match that search.</p>') +
        (result.total > result.limit ? '<p class="quiet">Showing ' + ((result.page - 1) * result.limit + 1) + "–" +
          Math.min(result.total, result.page * result.limit) + " of " + result.total.toLocaleString("en-US") + ".</p>" : "") + nav;
    } catch (error) {
      if (mine === run) out.innerHTML = '<p class="quiet">Project Gutenberg search could not be reached. Try again when you are online.</p>';
    }
  }
  async function find() {
    const mine = run;
    scopes();
    const progress = (share, what) => {
      if (mine !== run) return;
      out.innerHTML = '<div class="progress"><div class="eyebrow">Loading ' + esc(what) + ' · <span id="s-pct">' + Math.round(share * 100) + '</span>%</div><div class="track"><div class="fill" style="width: ' + Math.round(share * 100) + '%"></div></div>' +
        '<p class="quiet">Each complete edition is fetched once, then kept on this device.</p></div>';
    };
    async function currentIndex() {
      if (!tr.full) await data.all(tr, (share) => progress(share, "this edition for search"));
      if (!tr.index) tr.index = M.buildSearchIndex(tr);
      return scope === "part" ? tr.index.filter((row) => row.book === view.book && row.chapter === view.chapter) : tr.index;
    }
    function show(index, wholeLibrary) {
      const CAP = 1000;
      const hits = M.search(index, query, { accent: "#eb4034" }, CAP, tr);
      const parsed = M.normalizeSearch(query);
      const column = scope === "all" && wholeLibrary ? "All books" : (scope === "part" ? M.partTitle(tr, view.book, view.chapter) : "This book");
      out.innerHTML = '<div style="display: flex; justify-content: space-between; gap: 10px"><div class="eyebrow">' + (hits.length >= CAP ? CAP + "+" : hits.length) + " " + (hits.length === 1 ? "passage" : "passages") +
        (parsed.tokens.length > 1 ? " · every word" : "") + '</div><div class="eyebrow">' + esc(column) + '</div></div>' +
        (hits.length ? hits.slice(0, limit).map((hit) => '<button type="button" class="hit" data-go="' + hit.book + ":" + hit.chapter + ":" + hit.number + ":" + (hit.end || 0) + '"><span class="ref">' +
          esc(hit.reference) + '</span><span class="snip">' + hit.snippet + "</span></button>").join("") +
          (hits.length > limit ? '<button type="button" class="more" data-more>Show more</button>' : "")
          : '<p class="quiet">Nothing in ' + esc(column) + " has " + (parsed.tokens.length > 1 ? "all of those words" : "that word") + ".</p>");
    }
    try {
      if (scope === "all") {
        // Return the open book first; merge the wider library once it arrives.
        const whole = data.librarySearchIndex((share) => progress(share, "all books for search"));
        show(await currentIndex(), false);
        if (mine !== run) return;
        show(await whole, true);
      } else show(await currentIndex(), true);
    } catch (error) {
      if (mine === run) out.innerHTML = '<p class="quiet">The text could not be loaded for search. Try again when you are online.</p>';
    }
  }
  function draw() {
    run++;
    $("[data-clear]", body).style.visibility = query ? "visible" : "hidden";
    if (!query.trim()) return idle();
    const ref = words || scope === "gutenberg" ? null : referenceIn(query, tr);
    if (ref) return goTo(ref);
    if (scope !== "gutenberg" && M.normalizeSearch(query).tokens.join("").length < 2) {
      chips.hidden = true; out.innerHTML = '<p class="quiet">Keep typing.</p>'; return;
    }
    if (scope === "gutenberg") {
      if (query.trim().length < 2) { chips.hidden = true; out.innerHTML = '<p class="quiet">Keep typing.</p>'; return; }
      return findGutenberg();
    }
    find();
  }
  function changed() {
    silent({ q: query, in: scope === "all" ? "" : scope, words: words ? "1" : "" });
    draw();
  }
  input.addEventListener("input", () => {
    query = input.value; words = false; limit = 60; remotePage = 1;
    clearTimeout(timer); timer = setTimeout(changed, 220);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    clearTimeout(timer); changed();
    const first = $("[data-go]", out);
    if (first && $(".card.primary", out)) first.click(); else input.blur();
  });
  body.onclick = (event) => {
    const target = event.target;
    if (target.closest("[data-close]")) return closeSheets();
    if (target.closest("[data-clear]")) { query = ""; input.value = ""; words = false; changed(); input.focus(); return; }
    if (target.closest("[data-words]")) { words = true; changed(); return; }
    if (target.closest("[data-more]")) { limit += 120; draw(); return; }
    const gpage = target.closest("[data-gpage]");
    if (gpage) { remotePage = Math.max(1, remotePage + Number(gpage.dataset.gpage)); draw(); return; }
    const scopeChip = target.closest("[data-scope]");
    if (scopeChip) { scope = scopeChip.dataset.scope; limit = 60; remotePage = 1; changed(); return; }
    const past = target.closest("[data-past]");
    if (past) { query = past.dataset.past; input.value = query; words = false; changed(); return; }
    const hit = target.closest("[data-go]");
    if (hit) {
      const part = hit.dataset.go.split(":");
      remember();
      go({ book: part[0], chapter: +part[1], verse: +part[2], end: +part[3] || +part[2] });
    }
  };
  draw();
  if (!query) setTimeout(() => input.focus({ preventScroll: true }), 60);
  return { cleanup: () => clearTimeout(timer) };
}

// ================================================================ Passage tools
const COLOURS = ["#e5c07b", "#98c379", "#61afef", "#c678dd", "#e06c75", "#d19a66"];
const COLOUR_NAMES = ["Yellow", "Green", "Blue", "Purple", "Red", "Orange"];
function keysOf(numbers) { return numbers.map((n) => M.verseKey(view.book, view.chapter, n)); }

function verse(body) {
  function draw() {
    const numbers = selection(), keys = keysOf(numbers);
    if (!numbers.length) return;
    const shared = keys.every((key) => state.highlights[key] === state.highlights[keys[0]]) ? state.highlights[keys[0]] || 0 : 0;
    const marked = !!state.bookmarks[keys[0]], note = state.notes[keys[0]] || "";
    const act = (name, label, on) => '<button type="button" class="act' + (on ? " on" : "") + '" data-act="' + name + '">' + icon(name, 22) + "<span>" + label + "</span></button>";
    body.innerHTML = '<div class="vs-head"><div><b>' + esc(selectionLabel(numbers)) + '</b><span class="eyebrow">Rossetti</span></div>' +
      '<button type="button" class="x" data-close aria-label="Close">' + icon("close", 20) + "</button></div>" +
      '<div class="dots">' + COLOURS.map((colour, at) => '<button type="button" class="dot' + (shared === at + 1 ? " on" : "") + '" data-colour="' + (at + 1) + '" aria-label="Highlight ' + COLOUR_NAMES[at] +
        '" aria-pressed="' + (shared === at + 1) + '"><span style="background: ' + colour + '"></span></button>').join("") +
      '<button type="button" class="dot" data-colour="0" aria-label="Clear highlight">' + icon("clear", 26, 1.3) + "</button></div>" +
      '<div class="acts">' + act("note", "Note", !!note) + act("translate", "Translate") + act("share", "Share") + act("copy", "Copy") + act("bookmark", marked ? "Saved" : "Bookmark", marked) + "</div>" +
      (note ? '<button type="button" class="notepeek" data-act="note">' + esc(note) + "</button>" : "") +
      '<div class="hint">Tap another paragraph to extend the selection</div>';
  }
  body.onclick = (event) => {
    const target = event.target, numbers = selection(), keys = keysOf(numbers), v = { v: numbers.join(",") };
    if (target.closest("[data-close]")) return closeSheets();
    const dot = target.closest("[data-colour]");
    if (dot) {
      const colour = +dot.dataset.colour;
      const all = keys.every((key) => state.highlights[key] === colour);
      keys.forEach((key) => mutateMark("highlights", key, (!colour || all) ? 0 : colour));
      refreshChapter(); draw(); return;
    }
    const act = target.closest("[data-act]");
    if (!act) return;
    const name = act.dataset.act;
    if (name === "translate") return translatePassage(selectionText(numbers), view.tr, numbers);
    if (name === "note" || name === "share") return openSheet(name, v);
    if (name === "copy") {
      return copyText(selectionText(numbers) + "\n— " + selectionLabel(numbers) + " (Dante Gabriel Rossetti, 1899)")
        .then((ok) => toast(ok ? "Copied " + selectionLabel(numbers) : "Could not copy"));
    }
    if (name === "bookmark") {
      mutateMark("bookmarks", keys[0], state.bookmarks[keys[0]] ? 0 : Date.now());
      refreshChapter(); draw();
      toast(state.bookmarks[keys[0]] ? "Bookmarked " + selectionLabel([numbers[0]]) : "Bookmark removed");
    }
  };
  draw();
  return { update: draw };
}

function note(body) {
  const numbers = selection(), key = keysOf(numbers)[0], had = state.notes[key] || "";
  if (!key) return;
  body.innerHTML = title("Note", "", "Passage") + '<div class="pad"><div class="eyebrow" style="margin-top: 8px">' + esc(selectionLabel([numbers[0]])) + " · one note a passage</div>" +
    '<p class="quote">' + esc(selectionText([numbers[0]])) + "</p>" +
    '<textarea class="note-area" id="note" placeholder="What this passage says to you" aria-label="Note"></textarea>' +
    '<div class="btns"><button type="button" class="btn solid" data-save>Save note</button>' + (had ? '<div><button type="button" class="btn" data-remove>Delete note</button></div>' : "") + "</div></div>";
  const area = $("#note", body); area.value = had;
  const done = (text) => {
    mutateMark("notes", key, text); refreshChapter();
    toast(text ? "Note saved" : "Note removed");
    backSheet("verse", { v: numbers.join(",") });
  };
  body.onclick = (event) => {
    const target = event.target;
    if (target.closest("[data-close]")) return closeSheets();
    if (target.closest("[data-back]")) return backSheet("verse", { v: numbers.join(",") });
    if (target.closest("[data-save]")) return done(area.value.trim());
    if (target.closest("[data-remove]")) return done("");
  };
  setTimeout(() => area.focus({ preventScroll: true }), 80);
}

function share(body) {
  const numbers = selection();
  if (!numbers.length) return;
  const ref = selectionLabel(numbers), text = selectionText(numbers);
  const place = Object.assign(here(), { verse: numbers[0], end: numbers[numbers.length - 1] });
  const url = linkTo(place);
  body.innerHTML = title("Share passage", ref, "Passage") + '<div class="pad"><p class="quote">' + esc(text) + '</p>' +
    '<label class="eyebrow" style="display:block; margin-top:20px" for="share-url">Direct link</label><input id="share-url" class="share-url" readonly value="' + esc(url) + '" aria-label="Direct link">' +
    '<div class="btns"><button type="button" class="btn solid" data-share>Share</button><div><button type="button" class="btn" data-copy-text>Copy text</button><button type="button" class="btn" data-copy-link>Copy link</button></div></div></div>';
  body.onclick = async (event) => {
    const target = event.target;
    if (target.closest("[data-close]")) return closeSheets();
    if (target.closest("[data-back]")) return backSheet("verse", { v: numbers.join(",") });
    if (target.closest("[data-copy-text]")) return copyText(text + "\n— " + ref).then((ok) => toast(ok ? "Passage copied" : "Could not copy"));
    if (target.closest("[data-copy-link]")) return copyText(url).then((ok) => toast(ok ? "Link copied" : "Could not copy"));
    if (target.closest("[data-share]")) {
      if (navigator.share) {
        try { await navigator.share({ title: ref, text: text + "\n— " + ref, url }); return; } catch (error) { if (error && error.name === "AbortError") return; }
      }
      copyText(text + "\n— " + ref + "\n" + url).then((ok) => toast(ok ? "Passage and link copied" : "Sharing is unavailable here"));
    }
  };
}

function saved(body) {
  const entries = Object.keys(state.bookmarks).map((key) => ({ key, at: state.bookmarks[key], type: "Bookmark" }))
    .concat(Object.keys(state.notes).filter((key) => state.notes[key]).map((key) => ({ key, at: state.bookmarks[key] || 0, type: "Note" })))
    .sort((a, b) => b.at - a.at);
  const cards = entries.map((entry) => {
    const part = entry.key.split(":"), label = M.referenceLabel(view.tr, part[0], +part[1], +part[2]);
    const note = state.notes[entry.key] || "";
    return '<button type="button" class="hit" data-go="' + esc(entry.key) + '"><span class="ref">' + esc(label) + '</span><span class="snip">' +
      esc(note || (entry.type === "Bookmark" ? "Saved passage · open to read" : "Note")) + '</span><span class="eyebrow" style="display:block; margin-top:6px">' + entry.type + "</span></button>";
  }).join("");
  body.innerHTML = title("Saved", "Bookmarks and notes stay in this browser, on this device.") + '<div class="pad" id="saved-list">' +
    (cards || '<div class="empty">No saved passages yet.<br>Select a paragraph in the reader, then tap Bookmark or add a note.</div>') + "</div>";
  body.onclick = (event) => {
    if (event.target.closest("[data-close]")) return closeSheets();
    const hit = event.target.closest("[data-go]");
    if (!hit) return;
    const part = hit.dataset.go.split(":");
    go({ book: part[0], chapter: +part[1], verse: +part[2], end: +part[2] });
  };
}

// ================================================================ Book and settings
function installRow(row, value) {
  const kind = installKind();
  if (!kind) return "";
  const share = '<span class="inl">' + icon("share", 14) + "</span>";
  return '<div class="eyebrow" id="install" style="margin: 14px 0 0">App</div>' + (
    kind === "prompt" ? row("Install app", "Opens on its own, and reads offline", value("Install"), true, 'data-install=""') :
    kind === "ios" ? row("Add to Home Screen", "Tap Share " + share + " in the browser, then “Add to Home Screen”. It opens on its own, and reads offline.", "", true) :
    row("Add to Dock", "In Safari’s menu bar, choose File → Add to Dock. It opens on its own, and reads offline.", "", true));
}

function settingsSheet(body) {
  const row = (label, sub, right, last, attrs) => "<" + (attrs ? "button type=\"button\" " + attrs : "div") + ' class="srow' + (last ? " last" : "") + '"><span><b>' + label + "</b>" + (sub ? "<small>" + sub + "</small>" : "") + "</span>" + right + "</" + (attrs ? "button" : "div") + ">";
  const value = (text) => '<span class="val">' + esc(text) + icon("right", 16) + "</span>";
  const size = Math.max(0, SIZES.indexOf(Number(state.fontSize)));
  const seen = M.activityView(activity, new Date());
  const reading = seen.empty ? "Private. Dates and reading parts only." : plural(seen.chapters, "part") + " read. Private: dates and parts only.";
  body.innerHTML = title("Settings", "Make the page yours. Everything stays on this device.") + '<div class="pad set">' +
    '<div class="eyebrow">Appearance</div>' + seg("theme", [["light", "Light"], ["dark", "Dark"], ["system", "System"]], settings.theme) +
    '<div class="layout-setting"><div class="eyebrow">Reading layout</div>' + seg("layout", [["pages", "Pages"], ["scroll", "Scroll"]], settings.layout) + "</div>" +
    '<div class="eyebrow" style="margin: 20px 0 2px">Text size</div><div class="size"><span>A</span><input type="range" id="size" min="0" max="' + (SIZES.length - 1) + '" step="1" value="' + size + '" aria-label="Text size" style="--at: ' + size / (SIZES.length - 1) * 100 + '%"><span>A</span></div>' +
    '<div class="eyebrow">Text spacing</div>' + seg("spacing", [["compact", "Compact"], ["relaxed", "Relaxed"], ["open", "Open"]], settings.spacing) +
    '<div class="eyebrow" style="margin: 20px 0 2px">Motion</div>' + row("Reduce motion", "Follows the device. No page slide.", '<div style="width: 150px; flex: none">' + seg("motion", [["auto", "Auto"], ["on", "On"], ["off", "Off"]], settings.motion) + "</div>", true) +
    '<div class="eyebrow" style="margin: 10px 0 0">Reading</div>' + row("Reading activity", reading, toggle("tracking", state.tracking, "Reading activity"), true) +
    installRow(row, value) +
    '<div class="eyebrow" style="margin: 14px 0 0">About</div>' + row("This edition", view.tr ? view.tr.source + " · complete English text" : "Text and source", value(""), false, 'data-sheet="about-book"') +
    row("Sources and licences", "The text, its source and the typefaces", value(""), true, 'data-sheet="licences"') + "</div>";
  const range = $("#size", body);
  range.addEventListener("input", () => {
    state.fontSize = SIZES[+range.value];
    range.style.setProperty("--at", +range.value / (SIZES.length - 1) * 100 + "%");
    save(); applyAppearance();
  });
  body.onclick = (event) => {
    const target = event.target;
    if (target.closest("[data-close]")) return closeSheets();
    const sheet = target.closest("[data-sheet]");
    if (sheet) return openSheet(sheet.dataset.sheet);
    if (target.closest("[data-install]")) return install().then((ok) => { if (ok) toast("Installed"); });
    const set = target.closest("[data-set]"), flip = target.closest("[data-toggle]");
    if (set) {
      settings[set.dataset.set] = set.dataset.value;
      saveSettings(); applyAppearance(); redrawLayer();
    } else if (flip) {
      state.tracking = !state.tracking; save(); redrawLayer();
    }
  };
}

function aboutBook(body) {
  const tr = view.tr, id = view.book;
  const sourceLink = tr.sourceUrl ? '<a class="btn" href="' + esc(tr.sourceUrl) + '"' + EXTERNAL + '>Original source' + icon("external", 15) + "</a>" : "";
  const audioLink = tr.audioUrl ? '<a class="btn" href="' + esc(tr.audioUrl) + '"' + EXTERNAL + '>LibriVox' + icon("audio", 16) + "</a>" : "";
  body.innerHTML = title(M.bookName(tr, id), tr.author + (tr.published ? " · " + tr.published : ""), "Settings") + '<div class="pad about-book">' + hero(tr) +
    '<div class="btns"><button type="button" class="btn solid" data-read>Read the complete text</button><div>' + sourceLink + audioLink + "</div></div>" +
    '<div class="lic"><b>About this edition</b><p>' + esc(tr.copyright) + '</p><p>' + esc(tr.editionNote || "A complete English reading edition from " + (tr.source || "the named source") + ". Reading paragraph numbers are navigation aids; the source text is unchanged.") + "</p></div>" +
    (tr.audioUrl ? '<div class="lic"><b>Listen</b><p>The matching public-domain English audiobook is read by Mary J for LibriVox. It uses eleven listening sections; this reader preserves the edition’s own four-part structure.</p></div>' : "") + "</div>";
  body.onclick = (event) => {
    if (event.target.closest("[data-close]")) return closeSheets();
    if (event.target.closest("[data-back]")) return backSheet("settings");
    if (event.target.closest("[data-read]")) go({ book: id, chapter: id === "vita-nuova" ? 3 : 1 });
  };
}

function licences(body) {
  body.innerHTML = title("Sources and licences", "Every imported book’s source, translator and reuse terms.", "Settings") +
    '<div class="pad"><p class="prose" style="margin: 14px 0 0">Books are stored locally with their original structure and real source assets. The full collection notices are in <a href="LICENSES.md" target="_blank" rel="noopener">LICENSES.md</a>. For the requested list, see <a href="SOURCE-STATUS.md" target="_blank" rel="noopener">the source and rights report</a>.</p><div id="lic-list"><p class="quiet">Loading sources…</p></div>' +
    '<div class="lic"><b>Typefaces</b><p>Literata © 2022 The Literata Project Authors. Inter © 2016 The Inter Project Authors. JetBrains Mono © 2020 The JetBrains Mono Project Authors. All under the SIL Open Font License 1.1 and served from this site.</p></div>' +
    '<div class="lic"><b>Reader</b><p>Navigation, pagination and reader interactions are adapted from Bible for Omarchy. The Library has separate local storage and does not change the Bible site or its data.</p></div>' +
    '<p class="prose" style="margin-top: 16px">Bookmarks and notes stay on this device. Opening Google Translate shares the selected text with Google. There is no account and no analytics.</p></div>';
  data.library().then((shelf) => {
    $("#lic-list", body).innerHTML = shelf.books.map((entry) => '<div class="lic"><b><span>' + esc(entry.title) + '</span><code>' + esc(entry.written) + '</code></b>' +
      '<span class="l">' + esc(entry.license) + "</span><p>" + esc(entry.author + (entry.translator ? " · " + entry.translator : "")) + "</p>" +
      (entry.copyright ? "<p>" + esc(entry.copyright) + "</p>" : "") +
      (entry.sourceUrl ? '<ul><li><span>' + esc(entry.source) + '</span> · <a href="' + esc(entry.sourceUrl) + '" target="_blank" rel="noopener">Original edition</a></li></ul>' : "") + "</div>").join("");
  }).catch(() => { $("#lic-list", body).innerHTML = '<p class="quiet">The source list could not be loaded. See LICENSES.md.</p>'; });
  body.onclick = (event) => {
    if (event.target.closest("[data-close]")) return closeSheets();
    if (event.target.closest("[data-back]")) return backSheet("settings");
  };
}

const KEYS = [
  ["Pages", [["Space → l PgDn", "Next page, then the next part"], ["⇧Space ← h PgUp", "Previous page"], ["Home  End", "First and last page"], ["[  ]", "Previous, next part"], ["{  }", "Previous, next book"]]],
  ["Finding", [["c  g", "Library of books"], ["/", "Search, or go to a reference"], ["?", "These keys"], ["Esc", "Back, then close"]]],
  ["A passage", [["j k ↓ ↑", "Next, previous paragraph"], ["1–6  0", "Highlight · clear it"], ["b", "Bookmark"], ["n", "Write a note"], ["y  ↵", "Copy with its reference"], ["i", "Share"]]],
  ["The page", [["+  −", "Larger, smaller text"], ["Wheel · page edges", "Turn a desktop page"], ["Swipe", "Change page or reading part"]]]
];
function keysSheet(body) {
  const groups = paged() ? KEYS : [
    ["Scrolling", [["Space  PgDn", "Scroll down"], ["⇧Space  PgUp", "Scroll up"], ["Home  End", "Beginning and end of this part"], ["←  →  h  l  [  ]", "Previous, next part"], ["{  }", "Previous, next book"]]],
    KEYS[1], ["A passage", [["j k", "Next, previous paragraph"], ...KEYS[2][1].slice(1)]],
    ["The page", [KEYS[3][1][0], ["Swipe", "Change reading part"]]]
  ];
  body.innerHTML = title("Keys", "Keyboard shortcuts for reading and marking passages.") + '<div class="pad keys">' +
    groups.map((group) => '<div class="eyebrow">' + group[0] + "</div>" + group[1].map((row) => '<div class="tip"><code>' + esc(row[0]) + "</code><span>" + esc(row[1]) + "</span></div>").join("")).join("") + "</div>";
  body.onclick = (event) => { if (event.target.closest("[data-close]")) closeSheets(); };
}

export const SHEETS = {
  keys: { render: keysSheet },
  library: { render: library },
  chapters: { render: chapters },
  search: { render: search, keepFocus: true },
  verse: { render: verse, fit: true, keepFocus: true },
  note: { render: note, keepFocus: true },
  share: { render: share },
  saved: { render: saved },
  settings: { render: settingsSheet },
  "about-book": { render: aboutBook },
  licences: { render: licences }
};
