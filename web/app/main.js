// Start: appearance, the saved route or library shelf, install and offline.
import { M, state, applyAppearance } from "./core.js";
import { view, render, hashFor, openSheet, redrawLayer, refreshChapter } from "./app.js";
import { watchInstall, watchWorker } from "./pwa.js";

applyAppearance();

if (location.hash.length < 3) {
  const last = state.last || {};
  const place = {
    tid: "rossetti",
    book: M.canonBook(last.book) ? last.book : "vita-nuova",
    chapter: last.chapter || 3,
    verse: last.verse || 0
  };
  const firstVisit = !last.at && !(state.recent || []).length;
  history.replaceState({ n: 0 }, "", hashFor(place, firstVisit ? "library" : "", {}));
} else if (!history.state) {
  history.replaceState({ n: 0 }, "", location.href);
}
render();

watchInstall(
  () => { if (view.route && view.route.sheet === "settings") redrawLayer(); },
  () => openSheet("settings").then(() => {
    const row = document.getElementById("install");
    if (row) row.scrollIntoView({ block: "start" });
  })
);

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  const controller = navigator.serviceWorker.controller;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
      .then(registration => watchWorker(registration, controller)).catch(() => {});
    if (controller) return;
    navigator.serviceWorker.ready.then(() => setTimeout(() => {
      performance.getEntriesByType("resource").map((entry) => entry.name)
        .filter((url) => url.includes("/data/") && !url.includes("all.json"))
        .forEach((url) => { fetch(url).catch(() => {}); });
    }, 600)).catch(() => {});
  });
}
