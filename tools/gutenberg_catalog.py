#!/usr/bin/env python3
"""Refresh the D1 catalogue for the Project Gutenberg search backend.

Downloads only Project Gutenberg's public metadata CSV (about 5 MB compressed,
not book texts) and loads title, author, language, subjects and bookshelves
into the sybil-library-gutenberg D1 database.
"""
import argparse
import csv
import gzip
import io
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG_URL = "https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv.gz"
DATABASE = "sybil-library-gutenberg"

SCHEMA = """
DROP TABLE IF EXISTS books_fts;
DROP TABLE IF EXISTS books;
CREATE TABLE books (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT '',
  subjects TEXT NOT NULL DEFAULT '',
  bookshelves TEXT NOT NULL DEFAULT '',
  issued TEXT NOT NULL DEFAULT ''
);
CREATE VIRTUAL TABLE books_fts USING fts5(
  title, author, subjects, bookshelves,
  content='books', content_rowid='id',
  tokenize='unicode61 remove_diacritics 2'
);
CREATE TRIGGER books_ai AFTER INSERT ON books BEGIN
  INSERT INTO books_fts(rowid, title, author, subjects, bookshelves)
  VALUES (new.id, new.title, new.author, new.subjects, new.bookshelves);
END;
"""


def quote(value):
    return "'" + str(value).replace("'", "''") + "'"


def clean(value):
    return " ".join((value or "").split())


def download():
    request = urllib.request.Request(CATALOG_URL, headers={"User-Agent": "sybil-library-catalog/1.0"})
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def build_sql(raw):
    rows, skipped = [], {"audiobooks": 0, "other": 0}
    with gzip.GzipFile(fileobj=io.BytesIO(raw)) as archive:
        reader = csv.DictReader(io.TextIOWrapper(archive, encoding="utf-8", newline=""))
        for row in reader:
            if row["Type"] != "Text":
                skipped["audiobooks" if row["Type"] == "Sound" else "other"] += 1
                continue
            if not row["Text#"].isdigit():
                continue
            rows.append((int(row["Text#"]), clean(row["Title"]), clean(row["Authors"]),
                         clean(row["Language"]), clean(row["Subjects"]),
                         clean(row["Bookshelves"]), clean(row["Issued"])))
    statements = []
    for at in range(0, len(rows), 200):
        values = ",".join("(" + ",".join(quote(value) for value in row) + ")" for row in rows[at:at + 200])
        statements.append("INSERT INTO books (id,title,author,language,subjects,bookshelves,issued) VALUES " + values + ";")
    return "\n".join(statements) + "\n", len(rows), skipped


def wrangler(args, env_file=None):
    command = ["npx", "--yes", "wrangler", *args]
    subprocess.run(command, cwd=ROOT, check=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="load schema and catalogue into remote D1")
    parser.add_argument("--database", default=DATABASE)
    args = parser.parse_args()

    print(f"Fetching {CATALOG_URL}")
    raw = download()
    sql, count, skipped = build_sql(raw)
    work = ROOT / ".wrangler"
    work.mkdir(exist_ok=True)
    schema_path, data_path = work / "gutenberg-schema.sql", work / "gutenberg-books.sql"
    schema_path.write_text(SCHEMA, encoding="utf-8")
    data_path.write_text(sql, encoding="utf-8")
    print(f"{count:,} text editions indexed; skipped {skipped['audiobooks']:,} audiobooks and {skipped['other']:,} other records")
    print(f"Catalogue CSV: {len(raw):,} bytes compressed; SQL: {len(sql):,} bytes")
    if args.apply:
        wrangler(["d1", "execute", args.database, "--remote", "--file", str(schema_path)])
        wrangler(["d1", "execute", args.database, "--remote", "--file", str(data_path)])


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"error: {error}", file=sys.stderr)
        sys.exit(1)
