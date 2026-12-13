# Resultats du lot OP/ED v2 (branche orpheline, donnees seulement)

Ecrite par le workflow `.github/workflows/oped-lot.yml` (un passage enchaine le suivant, 12 machines).
Code : branche `oped-lot`. Rien ici ne se deploie (`vercel.json` : `deploymentEnabled: false`).

- `catalogue.json` : la liste des animes (saisons, coordonnees frembed, slug anizone).
- `catalogue/<mal>.jsonl` : une ligne par (episode, langue) traite, en ajout seul ; la DERNIERE ligne d'un episode fait foi. Lignes compactes (`lot.py --compact`).
- Etat : `python -m eval.status --rebuild` sur une copie locale, ou les tickets `lot-oped` du depot.

Repris le 02/12/2026 des 171 animes faits sur le PC de Luc (lot du 03/10 au 10/10), sans l'archive son (H:).

Repare le 13/12/2026 (`eval.repare`) : 5 601 lignes ajoutees pour rouvrir de fausses absences (faux 404 de la famille vidmoly, ancien domaine anime-sama.to). Les `lecteur_en_pause` ecrits avant cette date ne valent rien : le lot les relit comme du travail a faire. Etat d'avant : etiquette `oped-data-avant-reparation`.
