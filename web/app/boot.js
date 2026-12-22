// Before first paint: prevent a theme flash and preload the requested book.
(function () {
  var root = document.documentElement, want = "system", state = {};
  try { want = (JSON.parse(localStorage.getItem("library.settings")) || {}).theme || "system"; } catch (e) {}
  try { state = JSON.parse(localStorage.getItem("library.state")) || {}; } catch (e) {}
  if (want === "light" || want === "dark") {
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) metas[i].content = want === "light" ? "#f4efe4" : "#0f0e0c";
  } else want = window.matchMedia && matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  root.dataset.theme = want;
  if (window.matchMedia && matchMedia("(min-width: 640px) and (min-height: 480px)").matches) root.classList.add("desk");
  var rawHash = location.hash || "";
  if (/^#\/?(library|search|saved)(\/|$|\?)/i.test(rawHash)) return;
  var at = /^#\/([a-z0-9-]+)\/([a-z0-9-]+)(\/|$)/.exec(rawHash) || [], ok = /^[a-z0-9-]+$/;
  var tid = at[1] || state.translation || "rossetti", book = at[2] || (state.last || {}).book || "vita-nuova";
  if (!ok.test(tid) || !ok.test(book)) return;
  ["meta", book].forEach(function (name) {
    var link = document.createElement("link");
    link.rel = "preload"; link.as = "fetch"; link.crossOrigin = "anonymous";
    link.href = "data/" + tid + "/" + name + ".json";
    document.head.appendChild(link);
  });
})();
