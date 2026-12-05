# Usage Monitor — 2026-12-05

_Generated 2026-12-05T15:41:26.020Z_

## ⚠️ Flags
- Only **1 Upstash DB** on the account → dev & prod likely share it (see DEVLOG 2026-07-30).
- Key prefix `tr:` **doubled** (237 → 594) — possible key-explosion or a cache-key bump.

## Upstash — daily commands
> DBs on account: **1** — dev (Preview) & prod SHARE this DB; the number below mixes both.

- DB: `aniscroll-cache`
- Today: **2,443** (-8,050 -77%) vs yesterday
- 7-day avg/day: **4,498**
- Projected month: **134,940** / 500,000 cap — **27%**

## Redis keyspace census (where the load comes from)
- DBSIZE: **5,821** | scanned: 5,820 keys

| prefix | keys | % | Δ vs prev |
|---|---:|---:|---:|
| `anime:` | 3,704 | 63.6% | (+73 +2%) |
| `fentry:` | 622 | 10.7% | — |
| `tr:` | 594 | 10.2% | (+357 +151%) |
| `episode:` | 346 | 5.9% | (+12 +4%) |
| `tone:` | 336 | 5.8% | (+314 +1427%) |
| `jikan:` | 89 | 1.5% | (+42 +89%) |
| `ftree:` | 59 | 1.0% | (+22 +59%) |
| `anilist:` | 58 | 1.0% | (+47 +427%) |
| `avail:` | 4 | 0.1% | (-13 -76%) |
| `src:` | 3 | 0.1% | — |
| `bingo-season:` | 1 | 0.0% | (=) |
| `frembed:` | 1 | 0.0% | (=) |
| `index_server_v3:` | 1 | 0.0% | (=) |
| `new_schedule:` | 1 | 0.0% | (=) |
| `recent-episode-v3:` | 1 | 0.0% | — |

<details><summary>Top 2-segment namespaces</summary>

| namespace | keys |
|---|---:|
| `anime:v6` | 3,704 |
| `fentry:v1.6` | 620 |
| `tr:fr` | 554 |
| `episode:v12` | 346 |
| `tone:v1` | 336 |
| `jikan:eps` | 89 |
| `anilist:resp` | 57 |
| `ftree:v6` | 52 |
| `tr:de` | 8 |
| `tr:es` | 8 |
| `tr:it` | 8 |
| `tr:nl` | 8 |
| `tr:pt` | 8 |
| `ftree:v5` | 7 |
| `avail:v6` | 4 |

</details>

## Turso — rows read
- Period 2026-12-01 → 2027-01-01 (plan `starter`): **13,472,736** / 500,000,000 read — **3%**, projected **17%** at period end

| database | rows read on 2026-12-04 | rows written |
|---|---:|---:|
| `aniscroll-cache` | 1,600,458 | 88,584 |
| `aniscroll-fanarts` | 1,042,740 | 23,546 |
| `aniscroll-admin` | 51,834 | 234 |
| `aniscroll-users` | 2,906 | 262 |

## Vercel — recent deployments
> _no VERCEL_TOKEN — deployment correlation unavailable_
