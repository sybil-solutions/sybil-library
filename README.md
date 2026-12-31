# Library

**https://library.sybilsolutions.ai/** — a quiet, installable reader for complete books, based on the navigation and reading UI of Bible.sybilsolutions.ai.

The collection contains **256 complete English editions** and **9301 reading parts**, including the complete Second Edition English *Catechism of the Catholic Church*, Dante Alighieri’s *La Vita Nuova* and *The Divine Comedy*, Dostoevsky, Tolstoy, Chekhov, Gogol, Turgenev and Pushkin from Project Gutenberg, Blake’s original illustrated works, Kafka’s public-domain Ian Johnston stories, ancient religious classics, public-domain novels from Verne and Dickens through Wells, Lovecraft and Poe, and dark literature. See [SOURCE-STATUS.md](SOURCE-STATUS.md) for reading-list coverage and permissions-limited works that are not uploaded, and [LICENSES.md](LICENSES.md) for every imported book’s edition and licence.

## What works

- The Bible reader’s desktop spreads, page turns, mobile flow, swipe gestures, keyboard controls and bottom navigation.
- 126 independently addressable books and 3470 original reading parts—not excerpts or summaries.
- Source block quotes set apart with Markdown-style quote rules, plus italics, stronger weights and small caps where the editions use them.
- Real source covers, inline artwork, all 27 *Marriage of Heaven and Hell* plates, Blake’s engraved title page plus 21 *Job* illustrations, and local text/images for offline reading.
- Browse covers or a list, filter by title or author, and sort by title, author or length. Separate shelves hold recent reads, bookmarks, the reading path and themed collections.
- Continue reading from a book’s contents, view sources and edition details, or search the whole library, a book or a part.
- Search Project Gutenberg’s full catalogue of 78,572 books by title, author, subject or bookshelf through the online search backend, then open its EPUB, plain text or Gutenberg page. Book files are never bulk-downloaded.
- Six highlight colours, bookmarks and notes, shared passage links, native sharing and direct-link copying, and saved-place restoration.
- Light/dark/systems themes, five text sizes and reduced-motion support.
- Independent `library.*` local-storage keys. The Bible project’s data is never read or written.
- No account, analytics, remote font service, social backend or protected modern replacement texts. Online Project Gutenberg catalogue search is optional; offline reading uses only local files.

## Project layout

```
Model.js                   shared reader engine with generated registry catalogue tail
web/                      reader UI, app source, fonts, icons and local synced content
worker/gutenberg.js       Project Gutenberg search Worker (/api/gutenberg/search)
tools/sync_registry.py    download and verify the pinned registry release
tools/build_web.py        static site -> dist/
tools/gutenberg_catalog.py Project Gutenberg catalogue -> D1 search index
test/                     runtime, catalogue and browser checks
dist/                     generated deployable site
registry.lock.json        pinned registry release tag and asset digests
wrangler.toml             sybil-library Cloudflare Pages project
wrangler.gutenberg.toml   search Worker route, D1 binding and database
```

Book metadata, importer converters, rights audits and release generation live in
[`sybil-solutions/library-registry`](https://github.com/sybil-solutions/library-registry).
This repository renders the pinned registry release; book texts and covers are
materialized into ignored `web/data/` and `web/assets/{covers,books}/` paths.

## Build

```bash
npm run registry:sync
npm run build
```
