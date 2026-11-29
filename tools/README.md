# tools/ — outils qui vivent à côté du site

Rien ici n'est importé par l'application. Plusieurs workflows (lancés depuis
`main`, code lu sur `dev`) et des scripts appellent ces dossiers **par chemin** :
avant d'en déplacer un, chercher son chemin dans `.github/workflows/` et dans le
reste du dépôt.

| Dossier | Contenu | Appelé par |
| --- | --- | --- |
| `anilist/`, `anilist-feed/` | catalogue AniList, import du fil des comptes inactifs | workflows `anilist-catalog`, `badges-rattrapage` |
| `anime-sama/`, `voir-anime/` | copie et parité des lecteurs | `anime-sama-parite` |
| `anizone/` | remplissage anizone | `anizone-seed` |
| `badges/` | génération du catalogue, contrôle, rattrapage, sceau | `badges-rattrapage`, à la main |
| `opening-detector/`, `-v2/` | détection OP/ED (v2 lit encore des fichiers de v1) | à la main |
| `ost-resolver/` | recherche des musiques | `resolve-anime-bgm`, `resolve-oped-youtube` |
| `wallhaven/` | catalogue des fonds : `catalogue` → `etiquette` → `attribuer` | `wallhaven` |
| `turso/` | coût exact des requêtes et usage des bases | `query-cost`, scripts |
| `quota-guard/` | garde-fous du quota Vercel | `vercel.json`, réglages Claude |
| `vercel/`, `vercel-migration/` | deux comptes Vercel ; procédure de migration | à la main |
| `cloudflare/`, `infra-health/`, `usage-monitor/`, `stats/` | règles, santé, relevés | workflows, à la main |
| `browser-check/` | contrôles dans un vrai Chrome | à la main |
| `release/` | outils de mise en production | à la main |
| `anime-moments/`, `cache/`, `graphify-guard/`, `profile-layout-backup/`, `redis/`, `season-audit/`, `smoke/` | diagnostics ponctuels | à la main |
