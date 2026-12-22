// Shared state, appearance and controls for the Library reader. The storage
// keys are deliberately independent from Bible for Omarchy.
export const M = window.Model;
export const esc = M.esc;
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

function read(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value && typeof value === "object" ? Object.assign(fallback, value) : fallback;
  } catch (error) { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (error) { return false; }
}

export const SIZES = [15, 16.5, 18, 20, 22.5];
export const state = read("library.state", {
  version: 1, translation: "rossetti", home: "rossetti",
  last: { book: "vita-nuova", chapter: 3, verse: 0 },
  highlights: {}, bookmarks: {}, notes: {}, fontSize: 18, tracking: true, recent: [], searches: []
});
for (const key of ["highlights", "bookmarks", "notes"]) if (!state[key] || typeof state[key] !== "object") state[key] = {};
for (const key of ["recent", "searches"]) if (!Array.isArray(state[key])) state[key] = [];
export const settings = read("library.settings", {
  theme: "system", layout: "pages", spacing: "relaxed", motion: "auto", visits: 0, installHint: false
});
export const activity = read("library.activity", { version: 1, days: {}, seen: [], books: [] });
for (const key of ["seen", "books"]) if (!Array.isArray(activity[key])) activity[key] = [];
if (!activity.days || typeof activity.days !== "object") activity.days = {};

export const save = () => write("library.state", state);
export const saveSettings = () => write("library.settings", settings);
export const saveActivity = () => write("library.activity", activity);

export function mutateMark(bucket, key, value) {
  if (value) state[bucket][key] = value;
  else delete state[bucket][key];
  save();
}

export function mutatePlace(book, chapter, verse) {
  const at = Date.now();
  state.last = { book, chapter, verse: verse || 0, at };
  const item = { book, chapter, verse: verse || 0, at };
  state.recent = [item].concat(state.recent.filter((old) => !(old.book === book && old.chapter === chapter))).slice(0, 16);
  save();
}

export function mutatePrefs(changes) {
  Object.assign(state, changes);
  save();
}

export function recordChapter(book, chapter) {
  if (!state.tracking) return;
  const key = book + ":" + chapter;
  if (!M.validChapterKey(key)) return;
  const day = M.dateKey(new Date());
  const entry = Object.assign({ c: 0, k: [] }, activity.days[day] || {});
  if (!Array.isArray(entry.k)) entry.k = [];
  if (!entry.k.includes(key)) entry.k.push(key);
  entry.c = entry.k.length;
  activity.days[day] = entry;
  if (!activity.seen.includes(key)) activity.seen.push(key);
  if (!activity.books.includes(book)) activity.books.push(book);
  saveActivity();
}

const lightQuery = window.matchMedia("(prefers-color-scheme: light)");
const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
export function isStill() {
  return settings.motion === "on" || (settings.motion !== "off" && motionQuery.matches);
}
export function isLight() { return document.documentElement.dataset.theme === "light"; }
const appearanceListeners = [];
export function onAppearance(callback) { appearanceListeners.push(callback); }
export function applyAppearance() {
  const root = document.documentElement;
  const theme = settings.theme === "light" || settings.theme === "dark" ? settings.theme : (lightQuery.matches ? "light" : "dark");
  root.dataset.theme = theme;
  root.dataset.spacing = settings.spacing;
  $$('meta[name="theme-color"]').forEach((meta) => {
    const light = settings.theme === "light" || (settings.theme !== "dark" && /light/.test(meta.media));
    meta.content = light ? "#f4efe4" : "#0f0e0c";
  });
  root.style.setProperty("--fs", (Number(state.fontSize) || 18) + "px");
  root.classList.toggle("still", isStill());
  appearanceListeners.forEach((callback) => callback());
}
lightQuery.addEventListener("change", applyAppearance);
motionQuery.addEventListener("change", applyAppearance);

export function isPlain() { return false; }
export function needScript() {}
export function langOf() { return "en"; }
export function pillHtml(tid) {
  return '<span class="pill"><span class="lang">English</span><span class="sep">·</span><span class="abbr">' + esc(M.translationAbbrev(tid) || "EN") + '</span>' + icon("down", 11) + "</span>";
}

const STAR = "M12 3Q13.7 10.3 19.2 12Q13.7 13.7 12 21Q10.3 13.7 4.8 12Q10.3 10.3 12 3z";
const PATHS = {
  shelf: '<path d="M12 6C9 3.8 5.3 3.4 2 4v14c3.5-.6 7-.1 10 2 3-2.1 6.5-2.6 10-2V4c-3.3-.6-7-.2-10 2zm0 0v14M5 7.5l4 .8m6 0 4-.8"/>',
  books: '<path d="M3 4v16M7 4v16M11 7v13m3-16 6 16"/>',
  tiles: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  rows: '<path d="M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5"/>',
  sort: '<path d="M3 7l4-4 4 4M7 3v18m6-4 4 4 4-4M17 3v18"/>',
  translate: '<path d="M3 5h12M9 2v3M5 8c1 3 3.5 6 6 7M13 5c-.6 5-4 9-10 12M12 21l4.5-11h1L22 21M14 17h6"/>',
  star: '<path d="' + STAR + '" fill="currentColor" stroke="none"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/>',
  book: '<path d="M5 4.5h10.5A2.5 2.5 0 0 1 18 7v12.5H7.5A2.5 2.5 0 0 1 5 17z"/><path d="M5 17a2.5 2.5 0 0 1 2.5-2.5H18"/>',
  left: '<path d="M14.5 6l-6 6 6 6"/>', right: '<path d="M9.5 6l6 6-6 6"/>', down: '<path d="M6 9.5l6 6 6-6"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  bookmark: '<path d="M7 4.5h10v15l-5-3.6-5 3.6z"/>',
  note: '<path d="M4.5 19.5l1-4L16 5l3 3L8.5 18.5z"/><path d="M14 7l3 3"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
  share: '<path d="M12 15V4"/><path d="M8 7.5l4-4 4 4"/><path d="M7.5 11h-2v9h13v-9h-2"/>',
  clear: '<circle cx="12" cy="12" r="8"/><path d="M6.5 17.5l11-11"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  image: '<rect x="4.5" y="5.5" width="15" height="13" rx="2"/><path d="M4.5 15.5l4-4 3.5 3.5 2.5-2.5 5 5"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  keys: '<rect x="3.5" y="6.5" width="17" height="11" rx="2"/><path d="M7 10h.01M10.3 10h.01M13.7 10h.01M17 10h.01M7 13.9h.01M17 13.9h.01M10 13.9h4"/>',
  back: '<path d="M5 5.5v5h5"/><path d="M5.6 10.5A7 7 0 1 1 5 13.5"/>',
  minus: '<path d="M6.5 12h11"/>', plus: '<path d="M6.5 12h11M12 6.5v11"/>',
  external: '<path d="M13 5h6v6M19 5l-9 9"/><path d="M17 13v6H5V7h6"/>',
  audio: '<path d="M5 10v4h3l4 3V7l-4 3z"/><path d="M15 9a4 4 0 0 1 0 6M17 6a8 8 0 0 1 0 12"/>',
  fullscreen: '<path d="M9 4H4v5M15 4h5v5M20 15v5h-5M4 15v5h5"/>',
  collapse: '<path d="M4 9h5V4M20 9h-5V4M15 20v-5h5M9 20v-5H4"/>' 
};
export function icon(name, size = 22, stroke = 1.6) {
  return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + stroke +
    '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (PATHS[name] || PATHS.book) + "</svg>";
}

let toastTimer = 0;
export function toast(text) {
  const node = $("#toast");
  node.textContent = text;
  node.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("show"), 2200);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (error) { /* older or insecure context */ }
  try {
    const area = document.createElement("textarea");
    area.value = text; area.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(area); area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch (error) { return false; }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export function whenLabel(time) {
  if (!time) return "";
  const then = new Date(time), today = M.dayStart(new Date());
  const days = Math.round((today - M.dayStart(then)) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return DAYS[then.getDay()];
  return then.getDate() + " " + MONTHS[then.getMonth()];
}
