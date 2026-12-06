# Usage Monitor — 2026-12-06

_Generated 2026-12-06T15:43:24.404Z_

## ⚠️ Flags
- Only **1 Upstash DB** on the account → dev & prod likely share it (see DEVLOG 2026-07-30).

## Upstash — daily commands
> DBs on account: **1** — dev (Preview) & prod SHARE this DB; the number below mixes both.

- DB: `aniscroll-cache`
- Today: **898** (-17,185 -95%) vs yesterday
- 7-day avg/day: **7,081**
- Projected month: **212,430** / 500,000 cap — **42%**

## Redis keyspace census (where the load comes from)
- DBSIZE: **6,372** | scanned: 6,372 keys

| prefix | keys | % | Δ vs prev |
|---|---:|---:|---:|
| `anime:` | 3,786 | 59.4% | (+82 +2%) |
| `tr:` | 756 | 11.9% | (+162 +27%) |
| `fentry:` | 708 | 11.1% | (+86 +14%) |
| `tone:` | 617 | 9.7% | (+281 +84%) |
| `episode:` | 350 | 5.5% | (+4 +1%) |
| `jikan:` | 100 | 1.6% | (+11 +12%) |
| `ftree:` | 37 | 0.6% | (-22 -37%) |
| `avail:` | 11 | 0.2% | (+7 +175%) |
| `anilist:` | 2 | 0.0% | (-56 -97%) |
| `bingo-season:` | 1 | 0.0% | (=) |
| `frembed:` | 1 | 0.0% | (=) |
| `index_server_v3:` | 1 | 0.0% | (=) |
| `new_schedule:` | 1 | 0.0% | (=) |
| `recent-episode-v3:` | 1 | 0.0% | (=) |

<details><summary>Top 2-segment namespaces</summary>

| namespace | keys |
|---|---:|
| `anime:v6` | 3,786 |
| `tr:fr` | 716 |
| `fentry:v1.6` | 708 |
| `tone:v1` | 617 |
| `episode:v12` | 350 |
| `jikan:eps` | 100 |
| `ftree:v6` | 36 |
| `avail:v6` | 11 |
| `tr:de` | 8 |
| `tr:es` | 8 |
| `tr:it` | 8 |
| `tr:nl` | 8 |
| `tr:pt` | 8 |
| `anilist:list` | 1 |
| `anilist:resp` | 1 |

</details>

## Turso — rows read
- Period 2026-12-01 → 2027-01-01 (plan `starter`): **18,334,552** / 500,000,000 read — **4%**, projected **33%** at period end

| database | rows read on 2026-12-05 | rows written |
|---|---:|---:|
| `aniscroll-cache` | 2,954,806 | 323,672 |
| `aniscroll-fanarts` | 2,715,749 | 27,288 |
| `aniscroll-admin` | 1,049 | 1,204 |
| `aniscroll-users` | 3,435 | 294 |

## Vercel — recent deployments
> _no VERCEL_TOKEN — deployment correlation unavailable_
