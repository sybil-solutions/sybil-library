#!/usr/bin/env python3
"""Download and verify the pinned library registry release into web/."""
import argparse
import hashlib
import json
import os
import shutil
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MARKER = "// ---- Library edition -------------------------------------------------------"
RUNTIME_DIRS = ("data", "assets/covers", "assets/books")
RUNTIME_FILES = ("assets/cover.jpg",)
DOC_FILES = ("LICENSES.md", "SOURCE-STATUS.md")


def load_lock():
    return json.loads((ROOT / "registry.lock.json").read_text(encoding="utf-8"))


def fetch(url, timeout=180):
    request = urllib.request.Request(url, headers={"User-Agent": "sybil-library-registry-sync/1.0"})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def asset_bytes(name, lock, release_dir):
    expected = lock["assets"][name]
    if release_dir:
        data = (release_dir / name).read_bytes()
    else:
        url = f"https://github.com/{lock['repository']}/releases/download/{lock['version']}/{name}?sha={expected['sha256'][:12]}"
        data = fetch(url)
    if len(data) != expected["bytes"] or digest(data) != expected["sha256"]:
        raise SystemExit(f"{name}: sha256/size does not match registry.lock.json")
    return data


def sync(release_dir=None, content_dir=None):
    lock = load_lock()
    model_tail = asset_bytes("model-tail.js", lock, release_dir).decode("utf-8")
    docs = {name: asset_bytes(name, lock, release_dir) for name in DOC_FILES}
    expected_manifest = lock["assets"]["manifest.json"]
    manifest_raw = asset_bytes("manifest.json", lock, release_dir)
    manifest = json.loads(manifest_raw.decode("utf-8"))
    if manifest["archive"]["sha256"] != lock["assets"]["library-content.tar.gz"]["sha256"]:
        raise SystemExit("manifest archive digest disagrees with registry.lock.json")

    with tempfile.TemporaryDirectory(prefix="library-registry-") as temp:
        temp = Path(temp)
        if content_dir:
            source_root = Path(content_dir)
            if not source_root.is_dir():
                raise SystemExit(f"content dir missing: {source_root}")
            # Confirm a staged content directory matches a previously built manifest.
            for entry in manifest["files"]:
                path = source_root / entry["path"]
                if not path.is_file():
                    raise SystemExit(f"content staging missing {entry['path']}")
                if path.stat().st_size != entry["bytes"] or digest(path.read_bytes()) != entry["sha256"]:
                    raise SystemExit(f"content staging differs for {entry['path']}")
        else:
            archive_bytes = asset_bytes("library-content.tar.gz", lock, release_dir)
            archive = temp / "library-content.tar.gz"
            archive.write_bytes(archive_bytes)
            source_root = temp / "content"
            source_root.mkdir()
            with tarfile.open(archive, "r:gz") as tar:
                for member in tar.getmembers():
                    target = (source_root / member.name).resolve()
                    if not str(target).startswith(str(source_root.resolve()) + os.sep):
                        raise SystemExit(f"unsafe archive path {member.name}")
                tar.extractall(source_root, filter="data")
            for entry in manifest["files"]:
                path = source_root / entry["path"]
                if not path.is_file():
                    raise SystemExit(f"release missing {entry['path']}")
                if path.stat().st_size != entry["bytes"] or digest(path.read_bytes()) != entry["sha256"]:
                    raise SystemExit(f"release file differs from manifest: {entry['path']}")

        model_path = ROOT / "Model.js"
        original = model_path.read_text(encoding="utf-8")
        prefix = original[:original.index(MARKER)] if MARKER in original else original
        if not model_tail.startswith(MARKER):
            raise SystemExit("model-tail.js does not start with the library marker")
        stage = Path(tempfile.mkdtemp(dir=ROOT, prefix=".registry-stage-"))
        backup = Path(tempfile.mkdtemp(dir=ROOT, prefix=".registry-backup-"))
        applied = []
        try:
            for rel in RUNTIME_DIRS:
                staged = stage / rel
                staged.parent.mkdir(parents=True, exist_ok=True)
                shutil.copytree(source_root / rel, staged)
            for rel in RUNTIME_FILES:
                staged = stage / rel
                staged.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source_root / rel, staged)
            (stage / "Model.js").write_text(prefix + model_tail, encoding="utf-8")
            for name, data in docs.items():
                (stage / name).write_bytes(data)
            targets = [(stage / rel, ROOT / "web" / rel) for rel in (*RUNTIME_DIRS, *RUNTIME_FILES)]
            targets += [(stage / "Model.js", ROOT / "Model.js")]
            targets += [(stage / name, ROOT / name) for name in DOC_FILES]
            for staged, target in targets:
                held = None
                if target.exists():
                    held = backup / target.relative_to(ROOT)
                    held.parent.mkdir(parents=True, exist_ok=True)
                    os.replace(target, held)
                target.parent.mkdir(parents=True, exist_ok=True)
                os.replace(staged, target)
                applied.append((target, held))
        except BaseException:
            for target, held in reversed(applied):
                if target.exists():
                    if target.is_dir(): shutil.rmtree(target)
                    else: target.unlink()
                if held is not None:
                    os.replace(held, target)
            raise
        finally:
            shutil.rmtree(stage, ignore_errors=True)
            shutil.rmtree(backup, ignore_errors=True)
    version = (ROOT / "web/data/version.txt").read_text().strip()
    print(f"synced {lock['version']}: {manifest['books']} books, {manifest['parts']} parts, data {version}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--release-dir", type=Path, help="use local registry release assets instead of GitHub")
    parser.add_argument("--content-dir", type=Path, help="use a verified staged content directory instead of the archive")
    args = parser.parse_args()
    sync(args.release_dir, args.content_dir)


if __name__ == "__main__":
    main()
