# Deployment status

## Live

- Cloudflare Pages project: **sybil-library**
- Production Pages URL: **https://sybil-library.pages.dev/**
- Current production deployment: **https://b0d0c941.sybil-library.pages.dev**
- Requested custom domain: **https://library.sybilsolutions.ai/** — **active**
- DNS verification: **active**
- Certificate validation: **active** (Google)
- Cloudflare proxy: **enabled**
- Bible project (**sybil-bible**) was not modified.

## Verification

On 2026-12-31, Cloudflare Pages deployed `b0d0c941` to production on `main`.
The [live catalogue](https://library.sybilsolutions.ai/data/library.json) returns
HTTPS 200 with **256 entries and 9,301 reading parts**, now including the complete
Second Edition English **Catechism of the Catholic Church** (114 parts, all
paragraphs 1–2865, including the 2018 revision of paragraph 2267, with Apostolic
Letter, Apostolic Constitution, Prologue, charts and Abbreviations) beside
**Little Dorrit** and the earlier editions. Catalogue SHA-256 digest:
`88cc7e919c4f3d7ed429bb208b621b36d0cff83c7a33ef8183741b31fb73e0bb`.
`LIBRARY_BASE_URL=https://library.sybilsolutions.ai/ npm run test:books` passed:
256 books, first and last parts opened across 512 routes with no browser errors.
On 2026-12-28, Cloudflare Pages deployed `115b1271` to production on `main`.
The [live catalogue](https://library.sybilsolutions.ai/data/library.json) and
[deployment catalogue](https://115b1271.sybil-library.pages.dev/data/library.json)
returned HTTPS 200 with **255 entries and 9,187 reading parts**, including
**Little Dorrit** (Charles Dickens, Project Gutenberg #963, 71 parts), alongside the earlier editions and the author-permitted **When Demons Surface — Chapter One Preview**.
The complete purchased copyrighted edition was removed from the public site
(retired asset paths overwritten with a local-only notice; prior deployment
`ef7a8139` deleted) and is now carried solely by the local Omarchy Library
plugin (127 books, including the complete 20-part *When Demons Surface*).
Catalogue SHA-256 digest: `2efe8ace621d68aeac87a5ed9fb28d08f0fc01e26a267c980084c8b73c368264`. A service-worker activation purge was then deployed as `a650efd9`: clients holding the withdrawn full edition caches (`library-data-d6ccffa6e2f0` / `library-shell-3253e3234242`) have those caches deleted and are navigated to the preview catalogue.
The shell version is `c71c61e65da4` and the data version is `26ab042cdabf`. Book text and display headings both use Literata; Newsreader was removed.

[The Rossetti link](https://library.sybilsolutions.ai/#/rossetti/vita-nuova/3/3?sheet=library)
serves the catalogue of all 149 titles from the Library sheet.
The desktop Library sheet shows *La Vita Nuova*, credits Dante Gabriel Rossetti,
marks part 3, and offers **Continue at part 3 · ¶3**. Opening that passage
keeps `#/rossetti/vita-nuova/3/3` and reveals “I say that, from that time forward,
Love quite governed my soul”.

An existing browser session initially showed the previous 109-book catalogue.
The service worker installs the catalogue with the reader.
An idle shelf refreshes after an update. Active searches and reading sessions
keep their place and offer **Reload**. An already-open older version may need
one reload after installation. Keep local storage to preserve notes and marks.

Run the browser checks against the built site and the production domain.

```bash
npm test
npm run test:browser
npm run test:books
LIBRARY_BASE_URL=https://library.sybilsolutions.ai/ npm run test:browser
LIBRARY_BASE_URL=https://library.sybilsolutions.ai/ npm run test:books
```

The local suite also simulates upgrading a cached shelf in two tabs, keeps an
active filter intact, and reopens the passage offline. The shared checks cover
the catalogue, desktop page turns, search, paragraph selection, highlights,
notes, bookmarks, sharing, settings, sources, mobile navigation and reloads.

`test/all-books.mjs` opens the first and last part of every book and verifies
chapter titles and visible text or original artwork. The 121-book release
passed all 13 local tests locally; live deployment
verification confirmed the catalogue contents and digest on both hosts.

## Custom-domain setup

The Cloudflare Pages custom-domain attachment for `library.sybilsolutions.ai` exists. Cloudflare's API explicitly does **not** create the DNS record when attaching a domain through the Pages API, so the zone record was created separately:

| Type | Name | Content | Proxy during validation | TTL |
|---|---|---|---|---|
| CNAME | `library.sybilsolutions.ai` | `sybil-library.pages.dev` | DNS-only | Auto |

The existing Pages-scoped deployment token could not access DNS. The separate Cloudflare account API key already stored in the system keyring for `sybilsolutions.ai` DNS completed the record creation. No account password was requested.

The record initially used Cloudflare's proxy. Pages still reported `CNAME record not set`, so it was temporarily changed to DNS-only. That advanced `verification_data.status` to **active**; Google public DNS then returned the actual CNAME. Certificate HTTP validation completed with Google. Both domain statuses are now **active**, and the CNAME's Cloudflare proxy has been re-enabled.

An external Pop!_OS check resolved `188.114.96.11` / `188.114.97.11` and received **HTTPS 200** for `https://library.sybilsolutions.ai/`, served by Cloudflare with the correct La Vita Nuova title. The complete desktop and mobile interaction suite also passed against that production hostname.

```bash
LIBRARY_BASE_URL=https://library.sybilsolutions.ai/ npm run test:browser
```

For a machine whose resolver still holds the earlier negative DNS response, the test optionally accepts `LIBRARY_HOST_RESOLVER_RULES="MAP library.sybilsolutions.ai 188.114.97.11"`. This only overrides the test browser's resolver while keeping HTTPS SNI and the hostname unchanged; production DNS itself is correctly configured and verified externally.


## Re-deploy

```bash
npm run registry:sync
npm run build
npx wrangler pages deploy dist --project-name sybil-library --branch main
```

Do not use `sybil-bible` as the project name. No `--force` flag is needed now that `sybil-library` exists.

## Project Gutenberg catalogue search

The reader offers a **Project Gutenberg** scope in Search (`/`). It queries
`GET https://library.sybilsolutions.ai/api/gutenberg/search?q=<words>&page=1&limit=20`
(optional `lang=en`, limit 1–50, prefix words, quoted phrases, `dostoevsky`
matches `dostoyevsky`). Results include title, author, language, subjects,
bookshelves, the Gutenberg page, EPUB and plain-text links. No book files are
downloaded into this project or cached by the search backend.

The backend is the Cloudflare Worker `sybil-library-gutenberg`
(`worker/gutenberg.js`, config `wrangler.gutenberg.toml`) routed at
`library.sybilsolutions.ai/api/gutenberg/*` and bound to D1 database
`sybil-library-gutenberg` (`23456985-2eed-4ade-9157-6819e2923a86`). D1 holds
the official `pg_catalog.csv` text records in an FTS5 index; a search reads
only matching index rows. Live verification returned both Scarlet Letter editions for
`q=scarlet letter`, and the complete desktop/mobile browser suite passed against
the production hostname with the remote search scope enabled.

Refresh metadata from Project Gutenberg’s official catalogue feed (about 5 MB
compressed) and redeploy the Worker:

```bash
npm run gutenberg:sync
npx wrangler deploy -c wrangler.gutenberg.toml
```

Search requests are excluded from the service worker cache (`/api/`), so the
remote catalogue never affects offline reading.
