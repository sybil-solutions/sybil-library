// The shell includes the catalogue and its matching model. Books are cached
// on first read. A failed install leaves the previous offline shell intact.
const SHELL = "__SHELL__";
const SHELL_CACHE = "library-shell-__VERSION__";
const DATA_CACHE = "library-data-__DATA__";
const FONT_CACHE = "library-fonts-1";
const KEEP = [SHELL_CACHE, DATA_CACHE, FONT_CACHE];
const ROOT = new URL("./", self.location.href).pathname;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: "reload" }))))
      // Older readers hid their update button behind the Library sheet.
      // Make the next navigation current even with another tab still open.
      .then(() => self.skipWaiting())
  );
});

// The page decides whether it can refresh now, using its current hash and UI.
// Exception: clients that still hold the withdrawn full purchased edition must
// be purged immediately, since its offline cache still contains copyrighted
// text that is no longer served publicly.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then(async (keys) => {
        const heldWithdrawn = keys.includes("library-data-d6ccffa6e2f0") || keys.includes("library-shell-3253e3234242");
        await Promise.all(keys.filter((key) => key.startsWith("library-") && !KEEP.includes(key)).map((key) => caches.delete(key)));
        await self.clients.claim();
        if (heldWithdrawn) {
          const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
          await Promise.all(clients.map((client) => client.navigate ? client.navigate(ROOT).catch(() => {}) : null));
        }
      })
  );
});

async function cacheFirst(cacheName, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.status === 200) cache.put(request, response.clone());
  return response;
}

// A shell file comes from the cache, the app's own page among them, so it
// opens with no network at all. Anything else of ours goes to the network.
async function shell(request) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  try {
    return await fetch(request);
  } catch (error) {
    // Offline, any other address of ours leads to the app (the address keeps its #).
    if (request.mode === "navigate") return Response.redirect(ROOT, 302);
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (request.headers.has("Authorization") || request.headers.has("X-Sync-Key")) return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    // Never cache API responses or host-managed paths.
    if (url.pathname === "/api" || url.pathname.startsWith("/api/") || url.pathname.startsWith("/cdn-cgi/")) return;
    if (!url.pathname.startsWith(ROOT)) return;
    if (url.pathname === ROOT + "data/library.json") event.respondWith(shell(request));
    else if (url.pathname.startsWith(ROOT + "data/")) event.respondWith(cacheFirst(DATA_CACHE, request));
    else event.respondWith(shell(request));
  } else if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    // The Noto faces for the other scripts, kept so those translations read offline.
    event.respondWith(cacheFirst(FONT_CACHE, request));
  }
  // All book content and fonts are local to this site. Other origins are untouched.
});
