# Usage Monitor — 2026-11-30

_Generated 2026-11-30T19:20:36.020Z_

## Upstash — daily commands
> _skipped: Upstash mgmt 401 on /v2/redis/databases: {"error":"Unauthorized"}_

## Redis keyspace census (where the load comes from)
- DBSIZE: **4,822** | scanned: 4,821 keys

| prefix | keys | % | Δ vs prev |
|---|---:|---:|---:|
| `anime:` | 4,169 | 86.5% | (+67 +2%) |
| `episode:` | 345 | 7.2% | (-1 0%) |
| `tr:` | 264 | 5.5% | (+8 +3%) |
| `anilist:` | 30 | 0.6% | (+11 +58%) |
| `ftree:` | 9 | 0.2% | (-45 -83%) |
| `avail:` | 1 | 0.0% | (-14 -93%) |
| `bingo-season:` | 1 | 0.0% | (=) |
| `frembed:` | 1 | 0.0% | (=) |
| `new_schedule:` | 1 | 0.0% | — |

<details><summary>Top 2-segment namespaces</summary>

| namespace | keys |
|---|---:|
| `anime:v6` | 4,169 |
| `episode:v12` | 345 |
| `tr:fr` | 264 |
| `anilist:resp` | 27 |
| `ftree:v5` | 9 |
| `anilist:list` | 3 |
| `avail:v6` | 1 |
| `bingo-season:v1` | 1 |
| `frembed:base` | 1 |

</details>

## Turso — rows read
- Period 2026-11-01 → 2026-12-01 (plan `starter`): **131,764,405** / 500,000,000 read — **26%**, projected **27%** at period end

| database | rows read on 2026-11-29 | rows written |
|---|---:|---:|
| `aniscroll-cache` | 1,787,465 | 50,103 |
| `aniscroll-fanarts` | 866,463 | 25,969 |
| `aniscroll-admin` | 1,156 | 368 |
| `aniscroll-users` | 10,133 | 1,099 |

## Vercel — recent deployments
> _no VERCEL_TOKEN — deployment correlation unavailable_
