# tools/ — tout ce qui tourne à côté du site

Rien ici n'est importé par l'application. Tout se lance **depuis la racine du
dépôt** (les scripts lisent `.env.local` et écrivent dans `tools/out/`, chemins
relatifs au cwd) :

```bash
node tools/<dossier>/<script>.mjs
node --env-file=.env.local tools/oped/import-oped-skips.mjs …
```

Plusieurs workflows (lancés depuis `main`, code lu sur `dev`) appellent ces
dossiers **par chemin** : avant d'en déplacer un, chercher son chemin dans
`.github/workflows/` et dans le reste du dépôt, et livrer le déplacement sur
`main` en même temps que sur `dev`.

`scripts/` a été fondu ici le 29/11/2026 : un seul dossier d'outils.

## Contrôles lancés par la CI

| Dossier | Contenu | Appelé par |
| --- | --- | --- |
| `checks/` | registre des lecteurs, historique AniList, points de reprise | `build-test` |

## Données et caches du site

| Dossier | Contenu | Appelé par |
| --- | --- | --- |
| `cache/` | caches Redis/Upstash et Turso : `refresh-cache`, `warm-cache`, `warm-images`, `warm-pages`, `refresh-fribb`, `refresh-characters` (puis `distribution`), purges des saisons, test de panne Redis | workflows de cache, à la main |
| `anilist/` | catalogue AniList ; `feed-backfill` = fil des comptes liés inactifs | `anilist-catalog`, `badges-rattrapage` |
| `fanarts/` | pipeline fanarts (récupération, classification WD14) | `refresh-fanarts` |
| `wallhaven/`, `fonds/` | catalogue des fonds (`catalogue` → `etiquette` → `attribuer`), fonds animés | `wallhaven`, à la main |
| `music/`, `ost-resolver/` | musiques des profils et des animes | `resolve-anime-bgm`, `resolve-oped-youtube` |
| `mydublist/` | quels animes sont doublés | workflow |
| `badges/` | génération du catalogue, contrôle, rattrapage, sceau | `badges-rattrapage`, à la main |
| `stats/` | instantané des chiffres du site | `stats-site` |

## Lecteurs

| Dossier | Contenu | Appelé par |
| --- | --- | --- |
| `player-map/` | table `player_map` Turso : seed, vérification, purge, réparation | `warm-player-map` |
| `anime-sama/`, `voir-anime/`, `frembed/`, `anizone/` | copie, parité et remplissage des lecteurs | `anime-sama-parite`, `anizone-seed`, `sync-frembed-catalog` |
| `runtimes/` | durées des épisodes | à la main |

## Détection OP/ED

| Dossier | Contenu | Appelé par |
| --- | --- | --- |
| `opening-detector/`, `opening-detector-v2/` | détection OP/ED (v2 lit encore des fichiers de v1, le site aussi) | à la main |
| `oped/` | export/import des timings entre le détecteur et Turso ; `lib/opedPlausibility.mjs` = garde-fous partagés | à la main |

## Infra, coûts et diagnostics

| Dossier | Contenu | Appelé par |
| --- | --- | --- |
| `turso/` | coût exact des requêtes et usage des bases | `query-cost`, scripts |
| `quota-guard/` | garde-fous du quota Vercel | `vercel.json`, réglages Claude |
| `vercel/` | deux comptes Vercel ; `migration/` = procédure de migration | à la main |
| `cloudflare/`, `infra-health/`, `usage-monitor/` | règles, santé, relevés | workflows, à la main |
| `release/` | outils de mise en production | à la main |
| `browser-check/` | contrôles dans un vrai Chrome | à la main |
| `audit/` | audits (lecteurs, panneaux de langue, faux visiteurs) | à la main |
| `gen/`, `discord-frames/` | générateurs d'assets statiques (stickers, mots-clés emoji, cadres) | à la main |
| `anime-moments/`, `graphify-guard/`, `season-audit/`, `smoke/` | diagnostics ponctuels | à la main |
| `out/` | sorties de run, **git-ignoré**, rien à conserver | — |
