// Scripture, fetched a book at a time. tools/build_web.py splits each
// translation into meta.json (everything but the text), one file per book,
// and all.json (the whole translation, for search). The object built here is
// the shape Model.js reads: `chapters` is a sparse array of the right length,
// and a book's slice is filled in the first time the book is opened.
const translations = {};
const loose = new Map();
let catalogPromise = null;

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(url + ": " + response.status);
  return response.json();
}

export function translation(tid) {
  if (!translations[tid]) {
    translations[tid] = getJson("data/" + tid + "/meta.json").then((meta) => {
      meta.chapters = new Array(meta.total);
      meta.pending = {};
      meta.full = false;
      translations[tid].value = meta;
      return meta;
    });
    translations[tid].catch(() => { delete translations[tid]; });
  }
  return translations[tid];
}

// The translation if it is already in memory, without waiting.
export function loaded(tid) {
  return translations[tid] && translations[tid].value || null;
}

// Fill in one book. Resolves false when the translation does not carry it.
export function book(tr, id) {
  if (tr.full) return Promise.resolve(tr.books.some((entry) => entry[0] === id));
  if (!tr.pending[id]) {
    const at = tr.books.findIndex((entry) => entry[0] === id);
    if (at < 0) return Promise.resolve(false);
    tr.pending[id] = getJson("data/" + tr.id + "/" + id + ".json").then((list) => {
      for (let i = 0; i < list.length; i++) tr.chapters[tr.starts[at] + i] = list[i];
      return true;
    });
    tr.pending[id].catch(() => { delete tr.pending[id]; });
  }
  return tr.pending[id];
}

// The whole translation, for search. `progress` hears a share from 0 to 1.
export function all(tr, progress) {
  if (tr.full) return Promise.resolve(tr);
  if (!tr.whole) {
    tr.listeners = [];
    tr.whole = (async () => {
      const response = await fetch("data/" + tr.id + "/all.json");
      if (!response.ok) throw new Error("all.json: " + response.status);
      let text;
      if (response.body && response.body.getReader) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        const parts = [];
        let got = 0;
        for (;;) {
          const step = await reader.read();
          if (step.done) break;
          got += step.value.length;
          parts.push(decoder.decode(step.value, { stream: true }));
          const share = tr.allBytes ? Math.min(1, got / tr.allBytes) : 0;
          tr.listeners.forEach((listener) => listener(share));
        }
        parts.push(decoder.decode());
        text = parts.join("");
      } else {
        text = await response.text();
      }
      tr.chapters = JSON.parse(text).chapters;
      tr.full = true;
      return tr;
    })();
    tr.whole.catch(() => { tr.whole = null; });
  }
  if (progress) tr.listeners.push(progress);
  return tr.whole;
}

// One book of a translation that may not be open at all, for Compare: the
// book file alone, with no meta.json. Resolves to its chapter list, or null.
export function looseBook(tid, id) {
  const tr = loaded(tid);
  if (tr) {
    const at = tr.books.findIndex((entry) => entry[0] === id);
    if (at < 0) return Promise.resolve(null);
    if (tr.full || tr.pending[id]) return book(tr, id).then(() => tr.chapters.slice(tr.starts[at], tr.starts[at] + tr.books[at][3]));
  }
  const key = tid + "/" + id;
  if (!loose.has(key)) {
    loose.set(key, getJson("data/" + key + ".json").catch(() => { loose.delete(key); return null; }));
  }
  return loose.get(key);
}

// Every translation's licence, copyright and sources, in one small file.
export function catalog() {
  if (!catalogPromise) {
    catalogPromise = getJson("data/catalog.json");
    catalogPromise.catch(() => { catalogPromise = null; });
  }
  return catalogPromise;
}

// Rich metadata for the general shelf. Unlike catalog(), this includes every
// edition's cover, parts, source URL and chapter titles.
let libraryPromise = null;
export function library() {
  if (!libraryPromise) {
    libraryPromise = getJson("data/library.json");
    libraryPromise.catch(() => { libraryPromise = null; });
  }
  return libraryPromise;
}

// Search across all local books, fetching whole editions only when the reader
// explicitly asks for a library-wide search. Four small fetches at a time keep
// memory and bandwidth predictable; each loaded edition remains available offline.
let wholeLibrary = null;
export function librarySearchIndex(progress) {
  if (wholeLibrary) return wholeLibrary;
  wholeLibrary = (async () => {
    const shelf = await library();
    const items = shelf.books;
    const total = items.reduce((sum, item) => sum + (item.meta.allBytes || 1), 0);
    const shares = Object.fromEntries(items.map((item) => [item.id, 0]));
    const report = () => {
      if (progress) progress(items.reduce((sum, item) => sum + shares[item.id] * (item.meta.allBytes || 1), 0) / total);
    };
    report();
    const indexes = [];
    const pool = Math.min(4, items.length);
    async function worker(at) {
      for (let i = at; i < items.length; i += pool) {
        const item = items[i];
        const tr = await translation(item.id);
        await all(tr, (share) => { shares[item.id] = share; report(); });
        shares[item.id] = 1; report();
        const rows = M.buildSearchIndex(tr);
        for (const row of rows) {
          row.tid = item.id;
          row.reference = M.referenceLabel(tr, row.book, row.chapter, row.number, row.end);
        }
        indexes.push.apply(indexes, rows);
      }
    }
    await Promise.all(Array.from({ length: pool }, (_, at) => worker(at)));
    return indexes;
  })();
  wholeLibrary.catch(() => { wholeLibrary = null; });
  return wholeLibrary;
}

const M = window.Model;

// Search Project Gutenberg's complete catalogue through the search backend.
// Metadata and links come from the backend; book files stay on gutenberg.org
// until the reader asks for one.
export async function gutenberg(query, page = 1) {
  const url = "/api/gutenberg/search?q=" + encodeURIComponent(query.trim()) + "&page=" + page;
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Project Gutenberg search: " + response.status);
  const payload = await response.json();
  if (!payload || !Array.isArray(payload.results)) throw new Error("Project Gutenberg search: invalid response");
  return payload;
}
