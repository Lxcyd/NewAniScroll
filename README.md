# Resultats du lot OP/ED v2 (branche orpheline, donnees seulement)

Ecrite par le workflow `.github/workflows/oped-lot.yml` (toutes les 6 h, 6 tranches).
Code : branche `oped-lot`. Rien ici ne se deploie (`vercel.json` : `deploymentEnabled: false`).

- `catalogue.json` : la liste des animes (saisons, coordonnees frembed, slug anizone).
- `catalogue/<mal>.jsonl` : une ligne par (episode, langue) traite, en ajout seul ; la DERNIERE ligne d'un episode fait foi. Lignes compactes (`lot.py --compact`).
- Etat : `python -m eval.status --rebuild` sur une copie locale, ou les tickets `lot-oped` du depot.

Repris le 02/12/2026 des 171 animes faits sur le PC de Luc (lot du 03/10 au 10/10), sans l'archive son (H:).
