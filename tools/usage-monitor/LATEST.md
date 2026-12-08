# Usage Monitor — 2026-12-07

_Generated 2026-12-07T19:44:04.485Z_

## ⚠️ Flags
- Only **1 Upstash DB** on the account → dev & prod likely share it (see DEVLOG 2026-07-30).

## Upstash — daily commands
> DBs on account: **1** — dev (Preview) & prod SHARE this DB; the number below mixes both.

- DB: `aniscroll-cache`
- Today: **14,364** (+1,163 +9%) vs yesterday
- 7-day avg/day: **12,064**
- Projected month: **361,920** / 500,000 cap — **72%**

## Redis keyspace census (where the load comes from)
- DBSIZE: **7,949** | scanned: 7,947 keys

| prefix | keys | % | Δ vs prev |
|---|---:|---:|---:|
| `anime:` | 3,959 | 49.8% | (+173 +5%) |
| `fentry:` | 1,305 | 16.4% | (+597 +84%) |
| `tr:` | 1,067 | 13.4% | (+311 +41%) |
| `tone:` | 949 | 11.9% | (+332 +54%) |
| `episode:` | 374 | 4.7% | (+24 +7%) |
| `jikan:` | 138 | 1.7% | (+38 +38%) |
| `ftree:` | 82 | 1.0% | (+45 +122%) |
| `anilist:` | 59 | 0.7% | (+57 +2850%) |
| `avail:` | 7 | 0.1% | (-4 -36%) |
| `asSlug:` | 1 | 0.0% | — |
| `bingo-season:` | 1 | 0.0% | (=) |
| `catalog:` | 1 | 0.0% | — |
| `frembed:` | 1 | 0.0% | (=) |
| `index_server_v3:` | 1 | 0.0% | (=) |
| `new_schedule:` | 1 | 0.0% | (=) |
| `recent-episode-v3:` | 1 | 0.0% | (=) |

<details><summary>Top 2-segment namespaces</summary>

| namespace | keys |
|---|---:|
| `anime:v6` | 3,959 |
| `tr:fr` | 1,027 |
| `tone:v1` | 949 |
| `fentry:v2.6` | 871 |
| `fentry:v1.6` | 434 |
| `episode:v12` | 374 |
| `jikan:eps` | 138 |
| `ftree:v6` | 65 |
| `anilist:resp` | 55 |
| `ftree:v5` | 17 |
| `tr:de` | 8 |
| `tr:es` | 8 |
| `tr:it` | 8 |
| `tr:nl` | 8 |
| `tr:pt` | 8 |

</details>

## Turso — rows read
- Period 2026-12-01 → 2027-01-01 (plan `starter`): **21,952,558** / 500,000,000 read — **4%**, projected **17%** at period end

| database | rows read on 2026-12-06 | rows written |
|---|---:|---:|
| `aniscroll-cache` | 2,127,028 | 64,296 |
| `aniscroll-fanarts` | 382,026 | 9,072 |
| `aniscroll-admin` | 1,060 | 1,022 |
| `aniscroll-users` | 4,102 | 232 |

## Vercel — recent deployments
> _no VERCEL_TOKEN — deployment correlation unavailable_
