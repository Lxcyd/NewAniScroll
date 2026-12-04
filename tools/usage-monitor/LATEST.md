# Usage Monitor — 2026-12-04

_Generated 2026-12-04T14:55:43.709Z_

## Upstash — daily commands
> _skipped: Upstash mgmt 401 on /v2/redis/databases: {"error":"Unauthorized"}_

## Redis keyspace census (where the load comes from)
- DBSIZE: **4,340** | scanned: 4,340 keys

| prefix | keys | % | Δ vs prev |
|---|---:|---:|---:|
| `anime:` | 3,631 | 83.7% | (-345 -9%) |
| `episode:` | 334 | 7.7% | (-1 0%) |
| `tr:` | 237 | 5.5% | (+10 +4%) |
| `jikan:` | 47 | 1.1% | — |
| `ftree:` | 37 | 0.9% | (+36 +3600%) |
| `tone:` | 22 | 0.5% | — |
| `avail:` | 17 | 0.4% | (+8 +89%) |
| `anilist:` | 11 | 0.3% | (+5 +83%) |
| `bingo-season:` | 1 | 0.0% | (=) |
| `frembed:` | 1 | 0.0% | (=) |
| `index_server_v3:` | 1 | 0.0% | (=) |
| `new_schedule:` | 1 | 0.0% | (=) |

<details><summary>Top 2-segment namespaces</summary>

| namespace | keys |
|---|---:|
| `anime:v6` | 3,631 |
| `episode:v12` | 334 |
| `tr:fr` | 237 |
| `jikan:eps` | 47 |
| `ftree:v5` | 37 |
| `tone:v1` | 22 |
| `avail:v6` | 17 |
| `anilist:resp` | 9 |
| `anilist:list` | 2 |
| `bingo-season:v1` | 1 |
| `frembed:base` | 1 |

</details>

## Turso — rows read
- Period 2026-12-01 → 2027-01-01 (plan `starter`): **9,745,837** / 500,000,000 read — **2%**, projected **13%** at period end

| database | rows read on 2026-12-03 | rows written |
|---|---:|---:|
| `aniscroll-cache` | 1,144,229 | 63,557 |
| `aniscroll-fanarts` | 810,834 | 10,930 |
| `aniscroll-admin` | 52,470 | 126 |
| `aniscroll-users` | 15,504 | 170 |

## Vercel — recent deployments
> _no VERCEL_TOKEN — deployment correlation unavailable_
