# Decentralized hosting

The Library is a static site, so availability does not need GitHub, Cloudflare Pages, or a server-side database. A release is a content-addressed bundle that can be copied, seeded, and verified anywhere.

## Current working release

Built from the current `dist/` (59 books, data version `35aa6fa12bbe`):

- **IPFS CID:** `bafybeiaswvelhrpq53jupq6y3uxpgppba2at2p3pxr3vpljrlezps4hj4q`
- **IPNS name:** `k51qzi5uqu5dga2pd45b7v1kd6l3al8povpshxld683n4jy1zix83124rsmq4f` (key name `sybil-library`)
- **Public gateway:** <https://ipfs.filebase.io/ipfs/bafybeiaswvelhrpq53jupq6y3uxpgppba2at2p3pxr3vpljrlezps4hj4q/>
- **Temporary Tailscale Funnel gateways were disabled after setup.** No inbound gateway ports are published from the home network. Both Kubo nodes are pinned and serve through libp2p relays outbound.
- **BitTorrent:** `release/sybil-library.torrent` (`btih 47ad7d9573ebaf71b9d506c7089b827c03cc12f0`)
- **CAR backup:** `release/sybil-library.car`
- **Manifest / checksums:** `release/manifest.json`, `release/SHA256SUMS`

Before disabling Funnel, both temporary gateways passed the full desktop/mobile
browser suite and all-books route check through this path:
`LIBRARY_BASE_URL=<gateway>/ npm run test:browser`. After disabling Funnel,
public gateway retrieval of both `/ipfs/<CID>` and `/ipns/<name>` still
returns the current release over outbound relay connections.

## How it is put together

### 1. Two independent local pins

| Machine | Role | Kubo container | Persistent blocks |
|---|---|---|---|
| `sero-omarchy` | Primary pin, IPNS publisher (loopback only, relay outbound) | `sybil-library-ipfs` (`ipfs/kubo:v0.43.2`) | `/home/sero/sybil-library-ipfs/data` |
| `spark-2384` | Replica pin (loopback only, relay outbound) | `sybil-library-ipfs` (`ipfs/kubo:v0.43.2`) | `/home/sero/sybil-library-ipfs/data` |

Kubo's swarm, write API and gateway are all published on host loopback only
(`127.0.0.1`). Nodes reach the public DHT and request relays over outbound
connections; no LAN or WAN listener is published by these containers. Docker
restart policy is `unless-stopped`.

Do not re-enable Tailscale Funnel, port forwarding or UPnP on these shared
hosts. Put any future public gateway on a dedicated isolated edge/VPS or an
isolated DMZ VLAN with no route into the LAN. Never expose Kubo's `5001` RPC
port publicly. Do not put SSH keys or client secrets in the release directory.

### 2. Publish a release

```bash
python3 tools/publish_release.py
```

This:

1. writes a SHA-256 manifest and checksums of every file in `dist/`;
2. imports `dist/` into both Kubo nodes with CIDv1, raw leaves, no inline data, so identical content gets the same CID;
3. exports a CAR file into `release/`;
4. republishes the signed IPNS record (`sybil-library`) to the new CID;
5. writes a BitTorrent v1 file with four webseeds (public gateway CID and IPNS URLs; add an isolated edge gateway URL if one exists);
6. writes `release/ipfs.json`.

Optional manifest signing with an SSH key:

```bash
python3 tools/publish_release.py --sign-key ~/.ssh/id_ed25519
```

Readers verify files with:

```bash
cd dist && sha256sum -c ../release/SHA256SUMS
ssh-keygen -Y verify -f release/release-signing-key.pub \
  -I release@sybil.solutions -n sybil-library-release \
  -s release/manifest.json.sig < release/manifest.json
```

### 3. Naming without a hosting provider

IPNS is the mutable, self-authenticated name: the private key lives in the primary Kubo repo and signs each update. Back up that repo directory (or `ipfs key export sybil-library`) with the same care as an SSH key.

For a friendly name later, either:

- publish a DNSLink record at `_dnslink.library.sybilsolutions.ai`: `dnslink=/ipfs/<CID>`; or
- point `library.sybilsolutions.ai` at a gateway/proxy that resolves `/ipns/<IPNS-key>/`.

DNSLink still depends on whoever operates DNS unless DNS is signed/moved to independent nameservers; the CID/IPNS/Torrent links continue working if DNS does not. ENS/Handshake are optional extra names, not required for content availability.

### 4. Resilience boundary

The release artifact has no GitHub or Cloudflare Pages runtime dependency. Both IPFS nodes are currently inside the same home network/public WAN, so a home WAN outage removes both local gateways. Public IPFS gateways, cached browsers/PWAs, the CAR file, and the Torrent cover that for readers who already know the CID or have a copy.

For stronger availability add any one of these:

- an offsite IPFS pin (a friend's node, another server in a different network, or a paid pinning service) using `sybil-library.car`;
- a seedbox/NAS seeding `release/sybil-library.torrent`;
- a Tor onion service serving the same read-only gateway;
- another static mirror under a separate DNS name.

Never rely on one account, registrar, or host. Keep `release/manifest.json`, `SHA256SUMS`, `sybil-library.car`, `.torrent`, and a backup of the IPNS key off the primary machine.

## Torrents

`release/sybil-library.torrent` covers the complete `dist/` tree with webseed URLs. It is for the site bundle itself; book source repositories and reproducible-build inputs should be archived separately if they need to be preserved.

For participation in a larger preservation swarm (for example the Anna's Archive magnet list reached over Tor at `f2fug37tqtqynbsjoyzryr6m6342pit4jo2je2jgthfusyc5ci5b52qd.onion/git/torrents-magnets`), use the preservation qBittorrent client on a machine with an explicit disk budget, a VPN with port forwarding/kill switch, conservative connection limits, and rotating rarest-first storage. Do not expose qBittorrent's WebUI directly to the internet.
