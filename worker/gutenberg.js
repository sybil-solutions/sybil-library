// Project Gutenberg catalogue search for library.sybilsolutions.ai.
// Search runs against the official pg_catalog.csv metadata indexed in D1 FTS5;
// book texts stay on gutenberg.org and are linked on demand.

const MAX_TOKENS = 8;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

function json(value, status = 200, headers = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": status === 200 ? "public, max-age=60" : "no-store",
      ...headers,
    },
  });
}

function clean(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function list(value) {
  return clean(value).split(";").map((part) => part.trim()).filter(Boolean);
}

function author(value) {
  const names = [];
  for (const raw of String(value || "").split(";")) {
    if (/\[(?:Illustrator|Engraver|Editor|Translator|Contributor)\]/i.test(raw)) continue;
    const cleanRaw = raw.replace(/\[[^\]]*\]/g, "").trim();
    const parts = cleanRaw.split(",").map((part) => part.trim()).filter(Boolean);
    if (!parts.length) continue;
    const name = parts.length >= 2 && !/^\d/.test(parts[1]) && !/^(graf|librarian)$/i.test(parts[1])
      ? parts[1] + " " + parts[0]
      : parts.length >= 2 && parts[2] && !/^\d/.test(parts[2])
        ? parts[2] + " " + parts[0]
        : parts.length >= 2 && parts.some((part) => /^\d/.test(part))
          ? parts.filter((part) => !/^\d/.test(part))[0]
          : cleanRaw;
    if (name && !names.includes(name)) names.push(name);
    if (names.length === 4) break;
  }
  return names.join("; ");
}

// FTS5 expression over user words. Every word must match; a trailing * allows
// title and author prefixes. Quoted input is matched as one exact phrase.
function expression(input) {
  const raw = clean(input).slice(0, 120);
  if (!raw) return { query: "", mode: "" };
  const phrase = raw.match(/^["“](.+?)["”]$/);
  if (phrase) {
    const tokens = phrase[1].match(/[\p{L}\p{N}]+/gu) || [];
    if (!tokens.length) return { query: "", mode: "" };
    return { query: '"' + tokens.slice(0, MAX_TOKENS).join(" ") + '"', mode: "phrase" };
  }
  const tokens = (raw.match(/[\p{L}\p{N}]+/gu) || []).slice(0, MAX_TOKENS);
  if (!tokens.length) return { query: "", mode: "" };
  const variants = {
    dostoevsky: ["dostoyevsky"],
    dostoyevsky: ["dostoevsky"],
    tolstoi: ["tolstoy"],
    tolstoy: ["tolstoi"],
  };
  const terms = tokens.map((token) => {
    const lower = token.toLowerCase();
    return [token, ...(variants[lower] || [])].map((word) => '"' + word + '"*').reduce((left, right) => left ? `(${left} OR ${right})` : right, "");
  });
  return { query: terms.join(" AND "), mode: "all" };
}

function book(row) {
  const id = Number(row.id);
  return {
    id,
    title: clean(row.title),
    author: author(row.author),
    language: clean(row.language),
    subjects: list(row.subjects),
    bookshelves: list(row.bookshelves),
    issued: clean(row.issued),
    url: `https://www.gutenberg.org/ebooks/${id}`,
    htmlUrl: `https://www.gutenberg.org/ebooks/${id}.html.images`,
    epubUrl: `https://www.gutenberg.org/ebooks/${id}.epub3.images`,
    textUrl: `https://www.gutenberg.org/cache/epub/${id}/pg${id}.txt`,
    coverUrl: `https://www.gutenberg.org/cache/epub/${id}/pg${id}.cover.small.jpg`,
  };
}

async function search(url, env) {
  const term = expression(url.searchParams.get("q") || "");
  if (!term.query) return json({ error: "A search word is required." }, 400);
  const lang = clean(url.searchParams.get("lang") || "").toLowerCase();
  if (lang && !/^[a-z]{2,3}(?:,[a-z]{2,3}){0,5}$/.test(lang)) {
    return json({ error: "lang must be comma-separated language codes." }, 400);
  }
  const languages = lang ? lang.split(",") : [];
  const requestedLimit = Number(url.searchParams.get("limit") || DEFAULT_LIMIT);
  const limit = Number.isFinite(requestedLimit)
    ? Math.max(1, Math.min(MAX_LIMIT, Math.floor(requestedLimit)))
    : DEFAULT_LIMIT;
  const requestedPage = Number(url.searchParams.get("page") || 1);
  const page = Number.isFinite(requestedPage) ? Math.max(1, Math.min(200, Math.floor(requestedPage))) : 1;
  const offset = (page - 1) * limit;

  const where = ["books_fts MATCH ?"];
  const filter = [];
  if (languages.length) {
    where.push(`b.language IN (${languages.map(() => "?").join(",")})`);
    filter.push(...languages);
  }
  const clause = where.join(" AND ");
  const params = [term.query, ...filter];

  const [countRow, rows] = await env.DB.batch([
    env.DB.prepare(
      `SELECT count(*) AS total FROM books_fts JOIN books b ON b.id = books_fts.rowid WHERE ${clause}`,
    ).bind(...params),
    env.DB.prepare(
      `SELECT b.id, b.title, b.author, b.language, b.subjects, b.bookshelves, b.issued
       FROM books_fts JOIN books b ON b.id = books_fts.rowid
       WHERE ${clause}
       ORDER BY bm25(books_fts, 10.0, 6.0, 2.0, 1.0), b.id
       LIMIT ? OFFSET ?`,
    ).bind(...params, limit, offset),
  ]);
  const total = Number(countRow.results?.[0]?.total || 0);
  return json({
    query: clean(url.searchParams.get("q") || ""),
    mode: term.mode,
    language: languages,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
    total,
    results: (rows.results || []).map(book),
    source: "https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv",
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/gutenberg/search") return json({ error: "Not found." }, 404);
    if (request.method !== "GET") return json({ error: "Method not allowed." }, 405, { Allow: "GET" });
    try {
      return await search(url, env);
    } catch (error) {
      console.error("gutenberg search failed", error);
      return json({ error: "Project Gutenberg search is unavailable." }, 502);
    }
  },
};
