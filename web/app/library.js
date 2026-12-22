// Browse the catalogue without moving the open book. Only the view and sort
// preferences persist. A return from Contents restores the current search.
import { M, $, $$, esc, icon, state, settings, activity, saveSettings, whenLabel } from "./core.js";
import { view, go, openSheet, closeSheets, backSheet, translationForBook } from "./app.js";
import { desktop } from "./pages.js";
import { library as loadShelf } from "./data.js";

let returning = null;
const labels = { existential: "Modern classics", ancient: "Ancient & sacred", dark: "Dark literature", classics: "Public-domain classics" };
const sortNames = { curated: "Library order", title: "Title A–Z", author: "Author A–Z", length: "Shortest first" };
const fold = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const byTitle = book => fold(book.title).replace(/^(the|an?) /, "");
const compare = (a, b) => a.localeCompare(b, "en", { numeric: true });
const countLabel = (n, term) => n + " " + term + (n === 1 ? "" : "s");
const close = () => '<button class="x" type="button" aria-label="Close" data-close>' + icon("close", 21) + "</button>";
const bookAttrs = book => 'data-book="' + esc(book.book) + '" data-tid="' + esc(book.id) + '"';

function paragraphLabel() {
  return view.verse ? " · ¶" + view.verse + (view.end > view.verse ? "–" + view.end : "") : "";
}

function cover(book) {
  const face = book.cover
    ? '<img src="' + esc(book.cover) + '" loading="lazy" decoding="async" alt="">'
    : '<span class="cover-label">' + icon("shelf", 24) + esc(book.title) + '</span>';
  return '<span class="book-cover" aria-hidden="true">' + face + '</span>';
}

function bookCard(book, recent) {
  const current = book.book === view.book;
  const meta = recent ? "Part " + recent.chapter + " · " + whenLabel(recent.at)
    : [book.written, countLabel(book.parts, "part")].filter(Boolean).join(" · ");
  return '<button type="button" class="library-book" ' + bookAttrs(book) + (current ? ' aria-current="true"' : '') + '>' +
    cover(book) + '<span class="lb-copy"><span class="lb-title">' + esc(book.title) + '</span>' +
    '<span class="lb-author">' + esc(book.author) + '</span></span><span class="lb-meta">' + esc(meta) + '</span>' +
    icon("right", 17) + '</button>';
}

function bookmarkRow({ book, key, chapter, verse }) {
  const part = book.chapterTitles[chapter - 1] || "Part " + chapter;
  const detail = (part === book.title ? "Part " + chapter : part) + " · ¶" + verse;
  return '<button class="library-book" type="button" data-place="' + esc(key) + '">' + cover(book) +
    '<span class="lb-copy"><span class="lb-title">' + esc(book.title) + '</span><span class="lb-author">' +
    esc(detail) + '</span></span><span class="lb-meta">' + esc(whenLabel(state.bookmarks[key])) + '</span>' + icon("right", 17) + '</button>';
}

export function library(body) {
  const previous = returning;
  returning = null;
  if (desktop()) return libraryDesk(body, previous);
  returning = null;
  let section = previous?.section || "all";
  let sort = Object.hasOwn(sortNames, settings.shelfSort) ? settings.shelfSort : "curated";
  let layout = settings.shelfView === "list" ? "list" : "covers";
  let shelves;
  body.innerHTML = '<div class="shelf-brand">' + icon("shelf", 30, 1.4) + '<h2>Library</h2></div>' +
    '<nav class="shelf-nav" aria-label="Bookshelves"></nav><div class="shelf-now"></div>' +
    '<div class="field shelf-search">' + icon("search", 18) +
    '<input type="search" id="lib-q" placeholder="Search by title or author" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" aria-label="Search by title, author or reference">' +
    '<button type="button" data-clear class="clear" hidden aria-label="Clear search">' + icon("close", 17) + '</button></div>' + close() +
    '<div class="shelf-toolbar"><div class="shelf-name"><h3></h3>' + icon("down", 18) +
    '<select aria-label="Choose a shelf" id="lib-section"></select></div><span class="shelf-count" aria-live="polite"></span>' +
    '<label class="shelf-sort">' + icon("sort", 17) + '<span></span>' + icon("down", 13) +
    '<select id="lib-sort" aria-label="Sort books">' + Object.entries(sortNames).map(([id, name]) =>
      '<option value="' + id + '">' + name + '</option>').join("") + '</select></label>' +
    '<div class="shelf-views" role="group" aria-label="Display books">' +
    '<button type="button" data-layout="covers" aria-label="Cover grid" title="Cover grid">' + icon("tiles", 17) + '</button>' +
    '<button type="button" data-layout="list" aria-label="List view" title="List view">' + icon("rows", 18) + '</button></div></div>' +
    '<div id="lib-list" tabindex="0" aria-label="Books" data-nopull><p class="quiet">Opening the library…</p></div>';
  const list = $("#lib-list", body), input = $("#lib-q", body), menu = $("#lib-section", body);
  const order = $("#lib-sort", body), nav = $(".shelf-nav", body);
  input.value = previous?.query || "";
  order.value = sort;

  function draw() {
    if (!shelves) return;
    const shelf = shelves.find(s => s.id === section) || shelves[0];
    const query = fold(input.value);
    const marks = shelf.id === "marks", sortable = !["marks", "recent", "path"].includes(shelf.id);
    const rows = shelf.books.filter(item => {
      const book = marks ? item.book : item;
      const words = fold([book.title, book.author, book.book].join(" "));
      return !query || query.split(" ").every(word => words.includes(word));
    });
    if (sortable && sort !== "curated") {
      rows.sort((a, b) => {
        if (sort === "author") return compare(a.author, b.author) || compare(byTitle(a), byTitle(b));
        if (sort === "length") return a.words - b.words;
        return compare(byTitle(a), byTitle(b));
      });
    }
    menu.value = shelf.id;
    $(".shelf-name h3", body).textContent = shelf.name;
    $(".shelf-count", body).textContent = query ? countLabel(rows.length, "result") : "";
    $(".shelf-sort", body).hidden = !sortable;
    $(".shelf-sort span", body).textContent = sortNames[sort];
    $(".shelf-views", body).hidden = marks;
    $("[data-clear]", body).hidden = !input.value;
    for (const btn of $$("[data-shelf]", nav)) btn.setAttribute("aria-pressed", btn.dataset.shelf === shelf.id);
    for (const btn of $$("[data-layout]", body)) btn.setAttribute("aria-pressed", btn.dataset.layout === layout);
    const cards = marks ? rows.map(bookmarkRow) : rows.map(book => bookCard(book,
      section === "recent" && state.recent.find(item => item.book === book.book)));
    const empty = query ? "No matches on this shelf." : marks ? "Bookmark a passage to find it here." : "Books you open will appear here.";
    list.innerHTML = cards.length ? '<div class="library-grid ' + (marks ? "list" : layout) + '">' + cards.join("") + '</div>' :
      '<div class="shelf-empty">' + icon(marks ? "bookmark" : "search", 26) + '<p>' + empty + '</p>' +
      '<button data-reset type="button">' + (query && section !== "all" ? "Search all books" : "Show all books") + '</button></div>';
    list.scrollTop = 0;
  }

  loadShelf().then(shelf => {
    const books = new Map(shelf.books.map(book => [book.book, book]));
    const lookup = ids => [...new Set(ids)].map(id => books.get(id)).filter(Boolean);
    const marks = Object.keys(state.bookmarks).sort((a, b) => state.bookmarks[b] - state.bookmarks[a]).map(key => {
      const [id, chapter, verse] = key.split(":");
      return { book: books.get(id), key, chapter: +chapter, verse: +verse };
    }).filter(row => row.book);
    shelves = [
      { id: "all", name: "All books", icon: "books", books: lookup([...shelf.recommended, ...M.CANON.map(b => b.id), ...books.keys()]) },
      { id: "recent", name: "Recently read", icon: "clock", books: lookup(state.recent.map(item => item.book)) },
      { id: "marks", name: "Bookmarks", icon: "bookmark", books: marks },
      { id: "path", name: "Reading path", icon: "star", books: lookup(shelf.recommended) },
      ...shelf.groups.map(group => ({ id: group.id, name: labels[group.id] || group.title,
        books: shelf.books.filter(book => book.groupId === group.id).sort((a, b) => a.rank - b.rank) }))
    ];
    nav.innerHTML = shelves.map(s => (s.id === "path" ? '<div class="eyebrow">Collections</div>' : "") +
      '<button type="button" data-shelf="' + esc(s.id) + '">' + (s.icon ? icon(s.icon, 18) : '<i></i>') +
      '<span>' + esc(s.name) + '</span><small>' + s.books.length + '</small></button>').join("");
    menu.innerHTML = shelves.map(s => '<option value="' + esc(s.id) + '">' + esc(s.name) + ' (' + s.books.length + ')</option>').join("");
    const current = books.get(view.book);
    if (current) $(".shelf-now", body).innerHTML = '<button type="button" ' + bookAttrs(current) + '>' +
      cover(current) + '<span><span class="eyebrow">Now reading</span><strong>' + esc(current.title) +
      '</strong><small>Part ' + view.chapter + ' of ' + current.parts + paragraphLabel() + ' · Contents</small></span>' + icon("right", 16) + '</button>';
    draw();
    if (previous) list.scrollTop = previous.top;
  }).catch(() => { list.innerHTML = '<p class="quiet">The library could not be loaded. Try again when you are online.</p>'; });

  function choose(id) {
    section = id;
    input.value = "";
    draw();
  }
  input.oninput = draw;
  menu.onchange = () => choose(menu.value);
  order.onchange = () => { settings.shelfSort = sort = order.value; saveSettings(); draw(); };
  input.onkeydown = event => {
    if (event.key === "Escape" && input.value) { event.stopPropagation(); input.value = ""; draw(); return; }
    if (event.key !== "Enter") return;
    const ref = M.parseReference(input.value, view.book, view.tr);
    if (ref && /\d/.test(input.value)) return go({ book: ref.book, chapter: ref.chapter, verse: ref.verse, end: ref.end });
    $(".library-book", list)?.click();
  };
  body.onclick = event => {
    const btn = event.target.closest("button");
    if (!btn) return;
    const d = btn.dataset;
    if ("close" in d) return closeSheets();
    if ("clear" in d) { input.value = ""; draw(); input.focus(); return; }
    if ("reset" in d) { if (section === "all") input.value = ""; section = "all"; draw(); return; }
    if (d.shelf) return choose(d.shelf);
    if (d.layout) { settings.shelfView = layout = d.layout; saveSettings(); draw(); return; }
    if (d.place) {
      const [book, chapter, verse] = d.place.split(":");
      return go({ book, chapter: +chapter, verse: +verse });
    }
    if (d.book) {
      returning = { section, query: input.value, top: list.scrollTop };
      openSheet("chapters", { book: d.book, tid: d.tid });
    }
  };
}

// Desktop follows Library.qml: a filter field, one grouped catalogue on the
// left, and the selected book's reading-part grid on the right.
function libraryDesk(body, previous) {
  let section = previous?.section || "all";
  let query = previous?.query || "";
  // A passage link takes precedence over the first recent or curated row.
  let cursorId = previous?.cursor || (view.verse ? view.book : "");
  let raw = null, groups = [], shelves = [];
  body.innerHTML =
    '<div class="field shelf-search"><input type="search" id="lib-q" placeholder="Filter by title or author · Title 12 opens a reading part" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" aria-label="Filter by title or author">' +
    '<button type="button" data-clear class="clear" hidden aria-label="Clear search">' + icon("close", 17) + '</button></div>' +
    '<div class="shelf-plugin-split"><div class="shelf-plugin-list" id="lib-list" tabindex="0" aria-label="Books"></div>' +
    '<div class="shelf-detail"><div class="detail-eyebrow eyebrow"></div><h2 class="detail-title"></h2><p class="detail-note"></p>' +
    '<span class="detail-cover"></span><button type="button" class="detail-resume" hidden></button>' +
    '<div class="detail-grid" tabindex="0"></div><div class="detail-hint"></div></div></div>';
  const list = $("#lib-list", body), detail = $(".shelf-detail", body), input = $("#lib-q", body);
  input.value = query;
  const clean = text => String(text || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const tokens = () => clean(query).split(/\s+/).filter(Boolean);
  const bookHay = book => clean([book.title, book.author, book.book, book.translator].join(" "));
  const byRank = (a, b) => (a.rank || 0) - (b.rank || 0);

  function placeItem(recent) {
    const book = raw.books.find(b => b.book === recent.book);
    if (!book) return null;
    const part = book.chapterTitles?.[recent.chapter - 1];
    return { ...book, place: { book: book.book, tid: book.id, chapter: recent.chapter, verse: recent.verse || 0 },
      placeKey: book.book + ':' + recent.chapter + ':' + (recent.verse || 0),
      placeName: part && part !== book.title ? book.title + " · " + part : book.title,
      placeNote: recent.note || "" };
  }

  function catalog() {
    const words = tokens();
    if (words.length) {
      return raw.groups.map(group => ({
        title: group.title,
        books: raw.books.filter(b => b.groupId === group.id && words.every(w => bookHay(b).includes(w))).sort(byRank)
      })).filter(g => g.books.length);
    }
    if (section === "all") {
      const list = [];
      if (state.recent.length) list.push({ title: "Continue reading",
        books: state.recent.slice(0, 4).map((entry, at) => placeItem({ ...entry, note: at === 0 ? "where you left off" : "" })).filter(Boolean) });
      if (Object.keys(state.bookmarks).length) list.push({ title: "Bookmarks",
        books: Object.keys(state.bookmarks).sort((a, b) => state.bookmarks[b] - state.bookmarks[a]).slice(0, 5)
          .map(key => { const [book, chapter, verse] = key.split(":"); return placeItem({ book, chapter: +chapter, verse: +verse }); }).filter(Boolean) });
      return list.concat(raw.groups.map(group => ({ title: group.title,
        books: raw.books.filter(b => b.groupId === group.id).sort(byRank) })));
    }
    if (section === "path") {
      const ids = raw.recommended || [];
      return [{ title: "Reading path", books: ids.map(id => raw.books.find(b => b.id === id || b.book === id)).filter(Boolean) }];
    }
    if (section === "recent") {
      return [{ title: "Continue reading", books: state.recent.slice(0, 4).map((entry, at) =>
        placeItem({ ...entry, note: at === 0 ? "where you left off" : "" })).filter(Boolean) }];
    }
    if (section === "marks") {
      return [{ title: "Bookmarks", books: Object.keys(state.bookmarks).sort((a, b) => state.bookmarks[b] - state.bookmarks[a]).slice(0, 5)
        .map(key => { const [book, chapter, verse] = key.split(":"); return placeItem({ book, chapter: +chapter, verse: +verse }); }).filter(Boolean) }];
    }
    const shelf = shelves.find(item => item.id === section);
    return [{ title: shelf ? shelf.name : section, books: raw.books.filter(b => shelf && shelf.books.some(item => item.book === b.book)).sort(byRank) }];
  }

  function currentEntry() {
    if (!cursorId) return null;
    if (cursorId.startsWith("place:")) {
      const key = cursorId.slice(6);
      return groups.reduce((found, group) => found || group.books.find(b => b.placeKey === key), null);
    }
    return findBook(cursorId);
  }
  function findBook(id) { return groups.reduce((found, group) => found || group.books.find(b => b.book === id && !b.place), null); }

  function drawDetail() {
    let book = currentEntry();
    if (!book) {
      book = groups.find(g => g.books.length)?.books[0];
      cursorId = book ? (book.place ? "place:" + book.placeKey : book.book) : "";
    }
    if (!book) {
      detail.hidden = true;
      return;
    }
    detail.hidden = false;
    detail.dataset.book = book.book;
    detail.dataset.tid = book.id;
    const groupTitle = raw.groups.find(g => g.id === book.groupId)?.title || book.group || "";
    $(".detail-eyebrow", detail).textContent = groupTitle;
    $(".detail-title", detail).textContent = book.title;
    const count = book.parts === 1 ? "One reading part" : book.parts.toLocaleString("en-US") + " reading parts";
    const credit = book.translator !== book.author ? book.translator : "";
    $(".detail-note", detail).textContent = [book.author, credit, book.written, count].filter(Boolean).join(" · ");
    const resume = $(".detail-resume", detail);
    resume.hidden = book.book !== view.book || !view.verse || !!book.place;
    resume.textContent = "Continue at part " + view.chapter + paragraphLabel();
    const coverEl = $(".detail-cover", detail);
    coverEl.innerHTML = book.cover ? '<img src="' + esc(book.cover) + '" alt="" loading="lazy" decoding="async">' : "";
    const grid = $(".detail-grid", detail);
    let cells = "";
    for (let n = 1; n <= book.parts; n++) {
      const reading = book.book === view.book && n === view.chapter;
      const read = activity.seen.includes(book.book + ":" + n);
      cells += '<button type="button" class="cell detail-cell' + (reading ? " here reading" : read ? " read" : "") +
        '" data-chapter="' + n + '"' + (reading ? ' aria-current="true"' : "") + '>' + n + '</button>';
    }
    grid.innerHTML = cells;
    $(".detail-hint", detail).textContent = book.parts > 1 ? "↵ open · type a number · Esc books" : "↵ open · Esc close";
    for (const row of $$(".library-book", list)) {
      const key = row.dataset.place ? "place:" + row.dataset.place : row.dataset.book;
      const at = key === cursorId;
      row.classList.toggle("at", at);
      row.setAttribute("tabindex", at ? "0" : "-1");
    }
  }

  function draw() {
    if (!raw) return;
    groups = catalog();
    let html = "";
    for (const group of groups) {
      html += '<div class="plugin-group"><span>' + esc(group.title) + '</span><small>' +
        esc(section === "recent" || section === "marks" || query ? "" : group.books.length || "") + '</small></div>';
      html += group.books.map(book => {
        const reading = book.book === view.book && !book.place;
        const attrs = book.place
          ? 'data-book="' + esc(book.book) + '" data-tid="' + esc(book.id) + '" data-place="' + esc(book.placeKey) + '"'
          : bookAttrs(book);
        return '<button type="button" class="library-book plugin-row' + (reading ? " reading" : "") + '" ' + attrs +
          (reading ? ' aria-current="true"' : "") + '><span class="lb-title">' + esc(book.place ? book.placeName : book.title) +
          '</span><small>' + esc(book.place ? book.placeNote : countLabel(book.parts, "part")) + '</small></button>';
      }).join("");
    }
    if (!html) html = '<p class="plugin-empty">No book is called “' + esc(query.trim()) + '”.</p>';
    list.innerHTML = html;
    input.closest(".shelf-search").querySelector("[data-clear]").hidden = !input.value;
    drawDetail();
  }

  function move(delta) {
    const rows = $$(".library-book", list);
    if (!rows.length) return;
    let at = rows.findIndex(row => (row.dataset.place ? "place:" + row.dataset.place : row.dataset.book) === cursorId);
    at = Math.max(0, Math.min(rows.length - 1, (at < 0 ? 0 : at) + delta));
    const chosen = rows[at];
    cursorId = chosen.dataset.place ? "place:" + chosen.dataset.place : chosen.dataset.book;
    drawDetail();
    rows[at].scrollIntoView({ block: "nearest" });
  }

  input.oninput = () => { query = input.value; draw(); };
  input.onkeydown = event => {
    if (event.key === "Escape" && input.value) { event.stopPropagation(); query = ""; input.value = ""; draw(); return; }
    if (event.key === "ArrowDown") { event.preventDefault(); move(1); return; }
    if (event.key === "ArrowUp") { event.preventDefault(); move(-1); return; }
    if (event.key !== "Enter") return;
    const typed = query.trim().match(/^(.*\D)\s*(\d+)\s*$/);
    if (typed) {
      const wanted = clean(typed[1].trim()), number = parseInt(typed[2], 10);
      const book = raw.books.find(b => clean(b.title) === wanted || clean(b.book) === wanted || clean(b.author) === wanted);
      if (book && number >= 1 && number <= book.parts) return go({ book: book.book, tid: book.id, chapter: number });
    }
    const book = currentEntry();
    if (book?.place) return go({ tid: book.id, book: book.book, chapter: book.place.chapter, verse: book.place.verse });
    if (book) goBook(book);
  };
  function goBook(book) {
    if (book.parts < 2) return go({ tid: book.id, book: book.book, chapter: 1 });
    cursorId = book.book;
    drawDetail();
    $(".detail-grid", detail).focus();
  }
  body.onclick = event => {
    const btn = event.target.closest("button");
    if (!btn) return;
    if ("clear" in btn.dataset) { query = input.value = ""; draw(); input.focus(); return; }
    if (btn.matches(".detail-resume")) return closeSheets();
    const cell = btn.closest(".detail-cell");
    if (cell) {
      const book = currentEntry(), chapter = +cell.dataset.chapter;
      if (!book) return;
      if (book.place?.chapter === chapter) return go(book.place);
      if (book.book === view.book && chapter === view.chapter && view.verse) return closeSheets();
      return go({ tid: book.id, book: book.book, chapter });
    }
    const row = btn.closest(".library-book");
    if (row) {
      cursorId = row.dataset.place ? "place:" + row.dataset.place : row.dataset.book;
      const book = currentEntry();
      drawDetail();
      if (book?.place) return go({ tid: book.id, book: book.book, chapter: book.place.chapter, verse: book.place.verse });
      if (book && book.parts < 2) goBook(book);
    }
  };

  loadShelf().then(shelf => {
    raw = shelf;
    const allBooks = raw.books;
    shelves = [
      { id: "all", name: "All books", books: allBooks },
      { id: "recent", name: "Recently read", books: state.recent.map(r => raw.books.find(b => b.book === r.book)).filter(Boolean) },
      { id: "marks", name: "Bookmarks", books: allBooks.filter(b => Object.keys(state.bookmarks).some(k => k.startsWith(b.book + ":"))) },
      { id: "path", name: "Reading path", books: (raw.recommended || []).map(id => raw.books.find(b => b.book === id)).filter(Boolean) },
      ...raw.groups.map(group => ({ id: group.id, name: group.title,
        books: raw.books.filter(b => b.groupId === group.id).sort(byRank) }))
    ];
    // The shelf menu sits on top of the mode title, as in the plugin.
    const title = $(".mode-title .head-name", $("#header"));
    if (title && !$("#lib-section", title)) {
      title.innerHTML += '<select aria-label="Choose a shelf" id="lib-section"></select>';
      const menu = $("#lib-section", title);
      menu.innerHTML = shelves.map(s => '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>').join("");
      menu.value = section;
      menu.onchange = () => { section = menu.value; query = input.value = ""; draw(); list.scrollTop = 0; };
    }
    draw();
    if (previous?.top) list.scrollTop = previous.top;
    else if (view.verse) $(".library-book.at", list)?.scrollIntoView({ block: "nearest" });
  }).catch(() => { list.innerHTML = '<p class="quiet">The library could not be loaded. Try again when you are online.</p>'; });

  return { cleanup() { if (!["library", "chapters"].includes(view.route.sheet)) returning = null; } };
}

function description(text) {
  if (!text) return "";
  const paragraph = '<p class="toc-description">' + esc(text) + '</p>';
  return text.length <= 280 ? paragraph :
    '<details class="toc-about"><summary>About this book</summary>' + paragraph + '</details>';
}

export function chapters(body, route) {
  const id = M.canonBook(route.params.book) ? route.params.book : view.book;
  const tid = route.params.tid || translationForBook(id);
  body.innerHTML = '<div class="toc-nav"><button type="button" class="back" data-back>' + icon("left", 18) +
    'Library</button>' + close() + '</div><div class="toc-body"><p class="quiet">Opening contents…</p></div>';
  const content = $(".toc-body", body);
  loadShelf().then(shelf => {
    const entry = shelf.books.find(book => book.id === tid && book.book === id);
    if (!entry) { content.textContent = "This edition could not be found."; return; }
    const current = id === view.book;
    const recent = state.recent.find(item => item.book === id);
    let cells = "";
    for (let n = 1; n <= entry.parts; n++) {
      const here = current && n === view.chapter;
      const read = activity.seen.includes(id + ":" + n);
      const name = entry.chapterTitles[n - 1] || "Part " + n;
      cells += '<button type="button" class="cell part' + (here ? " here" : "") + '" data-chapter="' + n + '"' +
        (here ? ' aria-current="true"' : "") + '><span class="toc-number">' + String(n).padStart(2, "0") + '</span><span>' +
        esc(name) + '</span>' + (here ? '<small>Current</small>' : read ? icon("check", 17) : icon("right", 16)) + '</button>';
    }
    const at = M.canonIndex(id), prev = M.CANON[at - 1], next = M.CANON[at + 1];
    const neighbour = (book, forward) => book ? '<button type="button" data-book="' + book.id + '" data-tid="' + book.edition + '">' +
      (forward ? "" : icon("left", 16)) + esc(book.name) + (forward ? icon("right", 16) : "") + '</button>' : '<span></span>';
    content.innerHTML = '<div class="toc-intro">' + cover(entry) + '<div><div class="eyebrow">' + esc(entry.written) +
      '</div><h2>' + esc(entry.title) + '</h2><p>' + esc(entry.author) + '</p>' +
      '<button type="button" class="toc-start" data-start>' + (current ? "Back to book" : recent ? "Continue reading" : "Start reading") +
      icon("arrow", 17) + '</button></div></div>' +
      description(entry.description) +
      '<div class="toc-heading"><h3>Contents</h3>' + countLabel(entry.parts, "part") + '</div>' +
      '<div class="parts-grid">' + cells + '</div>' +
      (entry.editionNote ? '<p class="quiet">' + esc(entry.editionNote) + '</p>' : "") +
      '<div class="toc-neighbours">' + neighbour(prev, false) + neighbour(next, true) + '</div>';
  }).catch(() => { content.textContent = "Unable to load the contents. Please try again."; });
  body.onclick = event => {
    const btn = event.target.closest("button");
    if (!btn) return;
    const d = btn.dataset;
    if ("close" in d) return closeSheets();
    if ("back" in d) return backSheet("library");
    if ("start" in d) {
      if (id === view.book) return closeSheets();
      const last = state.recent.find(item => item.book === id);
      return go({ tid, book: id, chapter: last?.chapter || 1, verse: last?.verse || 0 });
    }
    if (d.chapter) {
      if (id === view.book && +d.chapter === view.chapter && view.verse) return closeSheets();
      return go({ tid, book: id, chapter: +d.chapter });
    }
    if (d.book) openSheet("chapters", { book: d.book, tid: d.tid }, { replace: true });
  };
  return { cleanup() { if (!["library", "chapters"].includes(view.route.sheet)) returning = null; } };
}
