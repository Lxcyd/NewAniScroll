# Usage Monitor — 2026-12-02

_Generated 2026-12-02T02:43:45.669Z_

## Upstash — daily commands
> _skipped: Upstash mgmt 401 on /v2/redis/databases: {"error":"Unauthorized"}_

## Redis keyspace census (where the load comes from)
- DBSIZE: **4,678** | scanned: 4,678 keys

| prefix | keys | % | Δ vs prev |
|---|---:|---:|---:|
| `anime:` | 4,062 | 86.8% | (-107 -3%) |
| `episode:` | 339 | 7.2% | (-6 -2%) |
| `tr:` | 253 | 5.4% | (-11 -4%) |
| `avail:` | 11 | 0.2% | (+10 +1000%) |
| `ftree:` | 7 | 0.1% | (-2 -22%) |
| `anilist:` | 3 | 0.1% | (-27 -90%) |
| `bingo-season:` | 1 | 0.0% | (=) |
| `frembed:` | 1 | 0.0% | (=) |
| `new_schedule:` | 1 | 0.0% | (=) |

<details><summary>Top 2-segment namespaces</summary>

| namespace | keys |
|---|---:|
| `anime:v6` | 4,062 |
| `episode:v12` | 339 |
| `tr:fr` | 253 |
| `avail:v6` | 11 |
| `ftree:v5` | 7 |
| `anilist:list` | 2 |
| `anilist:resp` | 1 |
| `bingo-season:v1` | 1 |
| `frembed:base` | 1 |

</details>

## Turso — rows read
- Period 2026-12-01 → 2027-01-01 (plan `starter`): **865,653** / 500,000,000 read — **0%**, projected **5%** at period end

| database | rows read on 2026-12-01 | rows written |
|---|---:|---:|
| `aniscroll-cache` | 755,074 | 37,135 |
| `aniscroll-fanarts` | 108,416 | 5,392 |
| `aniscroll-admin` | 16 | 11 |
| `aniscroll-users` | 763 | 101 |

## Vercel — recent deployments
> _no VERCEL_TOKEN — deployment correlation unavailable_
