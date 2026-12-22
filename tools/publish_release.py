#!/usr/bin/env python3
"""Create a signed release manifest, pin dist/ on two IPFS nodes, publish
IPNS, export a CAR backup, and build a BitTorrent v1 file with webseeds.

This never touches Cloudflare, GitHub or DNS. The resulting release/ directory
is portable: keep copies anywhere, or hand the CID/torrent to another pinner.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shlex
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
RELEASE = ROOT / "release"
CONTAINER = os.environ.get("SYBIL_IPFS_CONTAINER", "sybil-library-ipfs")
PRIMARY_PATH = os.environ.get("SYBIL_IPFS_PRIMARY_PATH", "~/sybil-library-ipfs/staging/site")
KEY_NAME = os.environ.get("SYBIL_IPNS_KEY", "sybil-library")
PRIMARY_GATEWAY = os.environ.get("SYBIL_PRIMARY_GATEWAY", "")
REPLICA_GATEWAY = os.environ.get("SYBIL_REPLICA_GATEWAY", "")
PUBLIC_GATEWAY = os.environ.get("SYBIL_PUBLIC_GATEWAY", "https://ipfs.filebase.io")
TRACKERS = [
    "udp://tracker.opentrackr.org:1337/announce",
    "udp://open.demonii.com:1337/announce",
    "udp://tracker.torrent.eu.org:451/announce",
    "https://tracker.gbitt.info:443/announce",
]


def run(command, shell=False, capture=False):
    return subprocess.run(command, shell=shell, check=True, text=True,
                          capture_output=capture)


def ssh(host, command, capture=False):
    args = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", host, command]
    return run(args, capture=capture)


def files():
    return sorted(path for path in DIST.rglob("*") if path.is_file())


def manifest():
    entries, sums, total = {}, [], 0
    for path in files():
        rel = path.relative_to(DIST).as_posix()
        data = path.read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        entries[rel] = {"sha256": digest, "bytes": len(data)}
        sums.append(f"{digest}  {rel}")
        total += len(data)
    version_file = DIST / "data/version.txt"
    version = version_file.read_text().strip() if version_file.exists() else "unknown"
    out = {
        "name": "sybil-library",
        "version": version,
        "created_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "bytes": total,
        "file_count": len(entries),
        "files": entries,
    }
    (RELEASE / "manifest.json").write_text(json.dumps(out, indent=2, sort_keys=True) + "\n")
    (RELEASE / "SHA256SUMS").write_text("\n".join(sums) + "\n")
    return out


def upload_to_ipfs(primary):
    run(f"tar -C {shlex.quote(str(DIST))} -cf - . | ssh -o BatchMode=yes {shlex.quote(primary)} "
        f"'rm -rf {PRIMARY_PATH} && mkdir -p {PRIMARY_PATH} && tar -C {PRIMARY_PATH} -xf -'",
        shell=True)
    ssh(primary, f"docker exec {CONTAINER} rm -rf /site")
    ssh(primary, f"docker cp {PRIMARY_PATH} {CONTAINER}:/site")
    result = ssh(
        primary,
        f"docker exec {CONTAINER} ipfs add -Q --cid-version=1 --raw-leaves "
        f"--chunker=size-1048576 --pin=true -r /site",
        capture=True,
    )
    cid = result.stdout.strip().splitlines()[-1]
    if not cid.startswith("bafy"):
        raise RuntimeError(f"unexpected CID from primary: {cid!r}")
    return cid


def export_and_replicate(cid, primary, replica):
    car = RELEASE / "sybil-library.car"
    with car.open("wb") as output:
        subprocess.run(
            ["ssh", "-o", "BatchMode=yes", primary,
             f"docker exec {CONTAINER} ipfs dag export {cid}"],
            check=True, stdout=output,
        )
    if replica:
        with car.open("rb") as source:
            subprocess.run(
                ["ssh", "-o", "BatchMode=yes", replica,
                 f"docker exec -i {CONTAINER} ipfs dag import --pin-roots=true"],
                check=True, stdin=source,
            )
    return car


def publish_ipns(cid, primary, key):
    if not key:
        return ""
    ssh(primary, f"docker exec {CONTAINER} ipfs name publish --key={key} --quieter /ipfs/{cid}")
    key_id = ssh(primary, f"docker exec {CONTAINER} ipfs key list -l | awk '$2==\"{key}\" {{print $1}}'", capture=True).stdout.strip()
    if not key_id:
        raise RuntimeError(f"IPNS key not found: {key}")
    return key_id


def bencode(value):
    if isinstance(value, int):
        return f"i{value}e".encode()
    if isinstance(value, bytes):
        return str(len(value)).encode() + b":" + value
    if isinstance(value, str):
        return bencode(value.encode())
    if isinstance(value, list):
        return b"l" + b"".join(bencode(item) for item in value) + b"e"
    if isinstance(value, dict):
        return b"d" + b"".join(bencode(key) + bencode(value[key]) for key in sorted(value)) + b"e"
    raise TypeError(type(value))


def torrent(cid, ipns):
    paths = [(path, path.relative_to(DIST).as_posix()) for path in files()]
    piece_length = 262144
    pieces, chunk, held = [], bytearray(), 0
    for path, rel in paths:
        data = path.read_bytes()
        at = 0
        while at < len(data):
            take = min(piece_length - held, len(data) - at)
            chunk += data[at:at + take]
            held += take
            at += take
            if held == piece_length:
                pieces.append(hashlib.sha1(chunk).digest())
                chunk, held = bytearray(), 0
    if held:
        pieces.append(hashlib.sha1(chunk).digest())
    webseeds = [f"{PUBLIC_GATEWAY}/ipfs/{cid}/"]
    if PRIMARY_GATEWAY:
        webseeds.append(f"{PRIMARY_GATEWAY}/ipfs/{cid}/")
    if REPLICA_GATEWAY:
        webseeds.append(f"{REPLICA_GATEWAY}/ipfs/{cid}/")
    if ipns:
        webseeds.append(f"{PUBLIC_GATEWAY}/ipns/{ipns}/")
    info = {
        "name": "sybil-library",
        "piece length": piece_length,
        "pieces": b"".join(pieces),
        "files": [
            {"length": path.stat().st_size, "path": rel.split("/")}
            for path, rel in paths
        ],
    }
    root = {
        "info": info,
        "comment": f"Sybil Library static release · content /ipfs/{cid}",
        "created by": "Sybil Library tools/publish_release.py",
        "creation date": int(datetime.now(timezone.utc).timestamp()),
        "announce": TRACKERS[0],
        "announce-list": [[tracker] for tracker in TRACKERS],
        "url-list": webseeds,
    }
    encoded_info = bencode(info)
    info_hash = hashlib.sha1(encoded_info).hexdigest()
    (RELEASE / "sybil-library.torrent").write_bytes(bencode(root))
    magnet_trackers = "".join("&tr=" + quote(tracker, safe="") for tracker in TRACKERS)
    magnet_seeds = "".join("&ws=" + quote(url, safe="") for url in webseeds)
    magnet = f"magnet:?xt=urn:btih:{info_hash}&dn=Sybil%20Library{magnet_trackers}{magnet_seeds}"
    return {"info_hash": info_hash, "magnet": magnet, "file": "release/sybil-library.torrent",
            "piece_length": piece_length, "pieces": len(pieces), "webseeds": webseeds}


def sign(key):
    if not key:
        return
    ssh_key = str(Path(key).expanduser())
    sig = RELEASE / "manifest.json.sig"
    with (RELEASE / "manifest.json").open("rb") as source, sig.open("wb") as target:
        subprocess.run(["ssh-keygen", "-Y", "sign", "-f", ssh_key, "-n", "sybil-library-release"],
                       check=True, stdin=source, stdout=target, stderr=subprocess.DEVNULL)
    pub = RELEASE / "release-signing-key.pub"
    result = subprocess.run(["ssh-keygen", "-y", "-f", ssh_key], check=True, capture_output=True, text=True)
    pub.write_text(result.stdout)
    print(f"Signed manifest with {ssh_key}; public key in {pub.name}")


def main():
    global RELEASE
    parser = argparse.ArgumentParser()
    parser.add_argument("--primary", default=os.environ.get("SYBIL_PRIMARY_HOST", "sero-omarchy"))
    parser.add_argument("--replica", default=os.environ.get("SYBIL_REPLICA_HOST", "spark-2384"))
    parser.add_argument("--key", default=KEY_NAME, help="IPNS key name (empty to skip)")
    parser.add_argument("--sign-key", default="", help="SSH private key used to sign manifest.json")
    parser.add_argument("--out", default=str(RELEASE))
    args = parser.parse_args()
    RELEASE = Path(args.out).expanduser()
    if RELEASE.exists():
        for name in ("manifest.json", "manifest.json.sig", "SHA256SUMS", "sybil-library.car",
                     "sybil-library.torrent", "ipfs.json"):
            (RELEASE / name).unlink(missing_ok=True)
    RELEASE.mkdir(parents=True, exist_ok=True)

    details = manifest()
    print(f"manifest: {details['file_count']} files, {details['bytes']:,} bytes, data {details['version']}")
    cid = upload_to_ipfs(args.primary)
    print(f"IPFS CID: {cid}")
    car = export_and_replicate(cid, args.primary, args.replica)
    print(f"CAR: {car.name} ({car.stat().st_size:,} bytes)")
    ipns = publish_ipns(cid, args.primary, args.key) if args.key else ""
    if ipns:
        print(f"IPNS key: {ipns}")
    metadata = torrent(cid, ipns)
    ipfs_info = {
        "cid": cid,
        "ipns": ipns,
        "car": car.name,
        "primary_node": args.primary,
        "replica_node": args.replica,
        "gateways": {
            "primary": f"{PRIMARY_GATEWAY}/ipfs/{cid}/" if PRIMARY_GATEWAY else "",
            "replica": f"{REPLICA_GATEWAY}/ipfs/{cid}/" if REPLICA_GATEWAY else "",
            "public": f"{PUBLIC_GATEWAY}/ipfs/{cid}/",
            "dnslink": f"{PUBLIC_GATEWAY}/ipns/library.sybilsolutions.ai/" if ipns else "",
        },
        "torrent": metadata,
        "created_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
    }
    (RELEASE / "ipfs.json").write_text(json.dumps(ipfs_info, indent=2) + "\n")
    sign(args.sign_key)
    print(f"torrent: {metadata['file']} · btih {metadata['info_hash']}")
    if PRIMARY_GATEWAY: print(f"gateway: {ipfs_info['gateways']['primary']}")
    if REPLICA_GATEWAY: print(f"gateway: {ipfs_info['gateways']['replica']}")
    print(f"magnet: {metadata['magnet']}")


if __name__ == "__main__":
    main()
