# Usage Monitor — 2026-11-29

_Generated 2026-11-29T15:37:39.591Z_

## Upstash — daily commands
> _skipped: Upstash mgmt 401 on /v2/redis/databases: {"error":"Unauthorized"}_

## Redis keyspace census (where the load comes from)
- DBSIZE: **4,883** | scanned: 4,805 keys

| prefix | keys | % | Δ vs prev |
|---|---:|---:|---:|
| `anime:` | 4,102 | 85.4% | (+210 +5%) |
| `episode:` | 346 | 7.2% | (+49 +16%) |
| `tr:` | 256 | 5.3% | (+1 +0%) |
| `ftree:` | 54 | 1.1% | (+42 +350%) |
| `anilist:` | 19 | 0.4% | (+15 +375%) |
| `avail:` | 15 | 0.3% | (+10 +200%) |
| `w2g:` | 6 | 0.1% | — |
| `asSlug:` | 3 | 0.1% | — |
| `bingo-season:` | 1 | 0.0% | (=) |
| `frembed:` | 1 | 0.0% | (=) |
| `index_server_v3:` | 1 | 0.0% | — |
| `recent-episode-v3:` | 1 | 0.0% | — |

<details><summary>Top 2-segment namespaces</summary>

| namespace | keys |
|---|---:|
| `anime:v6` | 4,102 |
| `episode:v12` | 346 |
| `tr:fr` | 256 |
| `ftree:v5` | 54 |
| `anilist:resp` | 14 |
| `avail:v6` | 11 |
| `w2g:room` | 5 |
| `anilist:list` | 4 |
| `avail:v5` | 4 |
| `asSlug:v1` | 3 |
| `anilist:health` | 1 |
| `bingo-season:v1` | 1 |
| `frembed:base` | 1 |
| `recent-episode-v3:1` | 1 |
| `w2g:chat` | 1 |

</details>

## Turso — rows read
- Period 2026-11-01 → 2026-12-01 (plan `starter`): **129,651,475** / 500,000,000 read — **26%**, projected **27%** at period end

| database | rows read on 2026-11-28 | rows written |
|---|---:|---:|
| `aniscroll-cache` | 1,214,096 | 64,480 |
| `aniscroll-fanarts` | 2,381,304 | 13,487 |
| `aniscroll-admin` | 759 | 88 |
| `aniscroll-users` | 6,770 | 316 |

## Vercel — recent deployments
> _no VERCEL_TOKEN — deployment correlation unavailable_
