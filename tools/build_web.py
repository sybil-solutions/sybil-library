#!/usr/bin/env python3
"""Build the deployable Library site into dist/ without framework tooling."""
import hashlib
import json
import os
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
DIST = ROOT / "dist"


def wrap_model():
    source = (ROOT / "Model.js").read_text(encoding="utf-8")
    names = sorted(set(re.findall(r"^(?:function|var)\s+([A-Za-z_$][\w$]*)", source, re.M)))
    exports = ", ".join(f"{name}: {name}" for name in names)
    return "// Generated from Model.js. Do not edit.\nwindow.Model = (function() {\n" + source + "\nreturn { " + exports + " };\n})();\n"


def build():
    if DIST.exists():
        shutil.rmtree(DIST)
    shutil.copytree(WEB, DIST, ignore=shutil.ignore_patterns("sw.js", ".DS_Store"))
    (DIST / "lib").mkdir(exist_ok=True)
    (DIST / "lib" / "model.js").write_text(wrap_model(), encoding="utf-8")
    for name in ("LICENSE", "LICENSES.md", "SOURCE-STATUS.md"):
        if (ROOT / name).exists():
            shutil.copyfile(ROOT / name, DIST / name)

    page = DIST / "index.html"
    css = (DIST / "style.css").read_text(encoding="utf-8")
    html = page.read_text(encoding="utf-8")
    link = '<link rel="stylesheet" href="style.css">'
    if link not in html or "</style" in css:
        raise SystemExit("index.html: stylesheet link missing or unsafe")
    page.write_text(html.replace(link, "<style>\n" + css + "</style>"), encoding="utf-8")
    (DIST / "style.css").unlink()

    # Install the shelf index atomically with the model that resolves its routes.
    catalog = "data/library.json"
    shell, digest = ["./", catalog], hashlib.sha256((DIST / catalog).read_bytes())
    for folder, dirs, files in os.walk(DIST):
        dirs[:] = sorted(d for d in dirs if not (Path(folder) == DIST and d == "data"))
        for name in sorted(files):
            path = Path(folder) / name
            rel = path.relative_to(DIST).as_posix()
            if rel in {"sw.js", "_headers"} or name.endswith(".txt"):
                continue
            digest.update(rel.encode() + path.read_bytes())
            shell.append(rel)
    worker = (WEB / "sw.js").read_text(encoding="utf-8")
    data_stamp = DIST / "data" / "version.txt"
    data_version = data_stamp.read_text().strip() if data_stamp.exists() else "0"
    worker = (worker.replace('"__SHELL__"', json.dumps(shell))
                    .replace("__VERSION__", digest.hexdigest()[:12])
                    .replace("__DATA__", data_version))
    (DIST / "sw.js").write_text(worker, encoding="utf-8")
    print(f"built {len(shell)} shell files in {DIST}; app {digest.hexdigest()[:12]}, data {data_version}")


if __name__ == "__main__":
    build()
