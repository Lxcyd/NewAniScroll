# Usage Monitor — 2026-11-28

_Generated 2026-11-28T15:36:11.495Z_

## Upstash — daily commands
> _skipped: Upstash mgmt 401 on /v2/redis/databases: {"error":"Unauthorized"}_

## Redis keyspace census (where the load comes from)
- DBSIZE: **4,467** | scanned: 4,467 keys

| prefix | keys | % | Δ vs prev |
|---|---:|---:|---:|
| `anime:` | 3,892 | 87.1% | (+11 +0%) |
| `episode:` | 297 | 6.6% | (+2 +1%) |
| `tr:` | 255 | 5.7% | (-7 -3%) |
| `ftree:` | 12 | 0.3% | (-23 -66%) |
| `avail:` | 5 | 0.1% | (-6 -55%) |
| `anilist:` | 4 | 0.1% | (=) |
| `bingo-season:` | 1 | 0.0% | (=) |
| `frembed:` | 1 | 0.0% | (=) |

<details><summary>Top 2-segment namespaces</summary>

| namespace | keys |
|---|---:|
| `anime:v6` | 3,892 |
| `episode:v12` | 297 |
| `tr:fr` | 255 |
| `ftree:v5` | 12 |
| `anilist:list` | 3 |
| `avail:v5` | 3 |
| `avail:v6` | 2 |
| `anilist:resp` | 1 |
| `bingo-season:v1` | 1 |
| `frembed:base` | 1 |

</details>

## Vercel — recent deployments
> _no VERCEL_TOKEN — deployment correlation unavailable_
