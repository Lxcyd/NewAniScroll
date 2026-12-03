# Usage Monitor — 2026-12-03

_Generated 2026-12-03T07:32:03.817Z_

## Upstash — daily commands
> _skipped: Upstash mgmt 401 on /v2/redis/databases: {"error":"Unauthorized"}_

## Redis keyspace census (where the load comes from)
- DBSIZE: **4,565** | scanned: 4,560 keys

| prefix | keys | % | Δ vs prev |
|---|---:|---:|---:|
| `anime:` | 3,976 | 87.2% | (-86 -2%) |
| `episode:` | 335 | 7.3% | (-4 -1%) |
| `tr:` | 227 | 5.0% | (-26 -10%) |
| `avail:` | 9 | 0.2% | (-2 -18%) |
| `anilist:` | 6 | 0.1% | (+3 +100%) |
| `asSlug:` | 1 | 0.0% | — |
| `bingo-season:` | 1 | 0.0% | (=) |
| `discover:` | 1 | 0.0% | — |
| `frembed:` | 1 | 0.0% | (=) |
| `ftree:` | 1 | 0.0% | (-6 -86%) |
| `index_server_v3:` | 1 | 0.0% | — |
| `new_schedule:` | 1 | 0.0% | (=) |

<details><summary>Top 2-segment namespaces</summary>

| namespace | keys |
|---|---:|
| `anime:v6` | 3,976 |
| `episode:v12` | 335 |
| `tr:fr` | 227 |
| `avail:v6` | 9 |
| `anilist:resp` | 4 |
| `anilist:list` | 2 |
| `asSlug:v1` | 1 |
| `bingo-season:v1` | 1 |
| `discover:v2` | 1 |
| `frembed:base` | 1 |
| `ftree:v5` | 1 |

</details>

## Turso — rows read
- Period 2026-12-01 → 2027-01-01 (plan `starter`): **7,333,163** / 500,000,000 read — **1%**, projected **36%** at period end

| database | rows read on 2026-12-02 | rows written |
|---|---:|---:|
| `aniscroll-cache` | 5,560,581 | 6,601 |
| `aniscroll-fanarts` | 395,648 | 8,143 |
| `aniscroll-admin` | 712 | 22 |
| `aniscroll-users` | 1,104 | 62 |

## Vercel — recent deployments
> _no VERCEL_TOKEN — deployment correlation unavailable_
