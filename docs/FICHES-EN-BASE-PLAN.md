# Toutes les fiches en base, à jour : plan du 07/12/2026

Demande de Luc : chaque fiche anime doit pouvoir s'afficher **sans appel
externe**. Tout est en base : infos AniList, liens TMDB, mesures. Une
modification chez AniList ou TMDB (image, synopsis, suite ajoutée) doit arriver
presque aussitôt, pas un mois plus tard. Les sources se classent ainsi :
**AniList d'abord** (images, relations, synopsis), puis **TMDB** pour les logos,
les fonds et les images d'épisodes. Contraintes : des liens et pas d'images,
des données compressées, un coût Turso viable.

Tout ce qui suit a été mesuré le 07/12, sauf mention contraire.

## 1. Où on en est

| Fait | Mesure |
| --- | --- |
| Titres en base (table `anime`) | 22 868 |
| Préchargeables, 300 tirés au hasard | **12 / 300** |
| … dont sans liens TMDB | 247 |
| … dont sans copie MAL (Jikan injoignable) | 36 |
| … dont copie AniList incomplète | 3 |
| Copies MAL qui sont des marques « réessayer » | 9 459 / 10 466 |
| Coût Turso d'une fiche construite | 9 à 430 lignes (One Piece : 428, dont 417 de fanarts) |
| Taille de `anime.data` | ~24,5 Ko par titre, 250 Mo au total |
| Même chose compressée (brotli) | ~4,8 Ko par titre (÷ 5,1) |

**Pourquoi des fiches manquaient, alors que les titres sont bien en base :**
1. **Liens TMDB.** Ils n'étaient copiés qu'à la première visite d'un titre et
   expirent au bout de 30 jours. Le parcours de tout le catalogue est en
   cours (`tools/cache/warm-fiches.ts`). Seuls des liens sont copiés.
2. **MAL / Jikan.** Il bloquait le préchargement. Corrigé le 07/12 : la fiche
   part sans.
3. **Copies AniList réallégées.** La page de lecture réécrivait une version
   légère par-dessus la copie complète. Corrigé le 07/12 (`upsertAnime`
   protège les champs de la fiche).
4. **Tâche de nuit sur main.** Elle utilisait encore l'ancienne requête
   allégée. PR #36 ouverte.

**Correction d'une erreur de ma part :** j'avais estimé ~2 000 lignes Turso par
fiche. Cette estimation venait du compteur d'usage global, décalé et pollué par
d'autres lectures. Chaque requête, mesurée une par une, donne 9 à 430 lignes.

## 2. Les sources, par priorité

| Donnée | Source | Rangée où |
| --- | --- | --- |
| Titre, synopsis, couverture, bannière, relations, tags, studios, recommandations, épisodes, diffusion | **AniList** | `anime.data` |
| Personnages | AniList | `anime_characters` |
| Synopsis traduit (fr) | Google, depuis le synopsis AniList | `synopsis_tr` |
| Logo, fond | TMDB | `tmdb_images_cache` (base fanarts) |
| Images d'épisodes | TMDB, logique inchangée | `tmdb_stills_cache` |
| Mesure de la bannière (basse définition ?) | téléchargement de 64 Ko | `tmdb_images_cache` |
| Arbre de franchise, saisons | calculés depuis les copies AniList | `season_cache` |
| Fanarts | fanart.tv | `anime_fanarts` |
| Titre français, âge conseillé, synopsis de secours | MAL (Jikan) | `season_cache` |

**Décidé le 08/12 : Jikan n'est plus jamais attendu.** Le retirer tout à fait
ferait perdre deux lignes affichées, le titre français (lecteurs fr) et l'âge
conseillé : AniList n'a ni l'un ni l'autre. Donc la fiche lit leur copie
Turso, et un titre sans copie part sans ces deux lignes. La copie se fait
après la réponse (`MAL_WAIT_MS = 0`, lib/anime/ficheProps.ts). Le synopsis
MAL ne sert que si AniList n'en a aucun. L'onglet Scores garde Jikan.

## 3. Rester à jour : ce que permettent AniList et TMDB

### AniList

- `Page(media(sort: UPDATED_AT_DESC))` liste les animes par date de dernière
  modification, 50 par requête, 1 point chacune.
- **Mais cette date bouge aussi pour les statistiques** (popularité, notes) :
  ~2 000 animes « modifiés » en 6 minutes, 5 000 en 4 heures. Elle ne suffit
  donc pas à elle seule. Elle dit quoi relire, pas ce qui a changé.
- Relire coûte peu : `id_in` prend 50 titres pour 1 point, avec la requête
  complète de la fiche (lot de 50 vérifié le 05/12). **Tout le catalogue = ~460
  requêtes**, soit ~15 minutes du débit autorisé (30 par minute).
- Pour savoir ce qui a vraiment changé : une **empreinte** (hash) des champs
  affichés, statistiques exclues, rangée dans une colonne. Une ligne n'est
  réécrite que si l'empreinte change. Ça évite des écritures inutiles et des
  vidages de cache inutiles.

### TMDB

- `/tv/changes` et `/movie/changes` listent les fiches modifiées sur 24 h
  (2 858 séries et 10 939 films ce jour, 100 par page), avec une date de
  début réglable.
- `/tv/{id}/changes` dit quels champs ont changé (`images`, `season`…).
- On croise avec nos titres via `fribb_map`, qui donne l'id TMDB de chaque
  anime. Seuls les nôtres sont relus.

### Fréquences proposées

| Quoi | Fréquence | Coût |
| --- | --- | --- |
| AniList : titres modifiés récemment | toutes les 10 min | 1-5 req. + relecture des titres touchés |
| AniList : titres en diffusion, top 500 de popularité | toutes les heures | ~30 requêtes |
| AniList : tout le catalogue (filet de sécurité) | chaque nuit | ~460 requêtes |
| TMDB : liste des modifications | toutes les heures | ~140 requêtes, puis seulement nos titres |
| Liens TMDB : renouvellement complet | chaque semaine | mêmes fonctions que la fiche |

Une suite ou une nouvelle relation (le cas le plus important) apparaît dans les
modifications AniList. Elle est donc prise en compte en ~10 minutes.

### Où ça tourne (08/12 : pas de VM Oracle, décision Luc)

Trois couches, sans serveur à nous :
1. **À la visite (fait le 08/12).** La page sert la copie, et si elle est
   périmée (1 h en diffusion, 1 j à venir, 30 j terminé) relit AniList après
   la réponse. Le visiteur suivant a la version à jour. C'est ce qui couvre les
   titres qu'on regarde, donc ceux qui comptent.
2. **Chaque nuit, tout le catalogue** : refresh-cache sur main (PR #36), puis
   warm-fiches pour TMDB.
3. **Le surveillant** (écrit le 08/12, `tools/veille/`, voir ci-dessous).

### Le surveillant tel qu'il est fait (08/12)

- **Déclenchement** : le Worker Cloudflare `aniscroll-veille` (worker-veille/,
  séparé du proxy vidéo) lance la tâche GitHub `veille.yml` toutes les 10 min
  par `workflow_dispatch`. L'horaire GitHub de la tâche (chaque heure) n'est
  qu'un filet.
- **Pas le flux `updatedAt`** : mesuré le 08/12, le titre le plus récent datait
  de 56 min et 400 titres étaient « modifiés » en 43 s (recalcul de
  statistiques par lots). Le surveillant RELIT donc par rotation :
  - les nouveaux titres (tri par id) — une suite est un nouveau titre, ses
    relations désignent la saison d'avant, relue dans le même passage ;
  - les titres chauds (2 028 : en diffusion, à venir, top 1000) toutes les
    heures ;
  - tout le reste une fois par jour.
- **Empreinte** des champs affichés, statistiques exclues. Bruit mesuré :
  **0 sur 400 titres** relus à 10 min d'écart.
- **L'état** (empreinte, statut, popularité, date de relecture, ids liés)
  vit dans un fichier gardé par actions/cache (950 Ko, 136 Ko compressé), pas
  dans Turso : un passage ne lit aucune ligne pour comparer.
- **Un titre changé** : ligne réécrite, page et fiches Redis supprimées, page
  /en /fr et fiche purgées chez Cloudflare (préfixes, trois hôtes). Relations
  changées : toute la franchise (arbre Redis), avec arbre, saisons et films.
- **TMDB toutes les 3 h** : `/tv|movie/changes` croisé avec nos titres (carte
  tirée des copies TMDB, refaite chaque semaine), puis `/{id}/changes` pour
  savoir QUELS champs : `images` → logo/fond refaits, purgés s'ils changent ;
  `season` → images d'épisodes effacées. TMDB ne date qu'au jour près : une
  fiche n'est retraitée que 6 h après la précédente. Essai du 08/12 : 123 de
  nos fiches listées, 2 logos/fonds changés, 144 listes d'épisodes à refaire.
- **Cloudflare limite les purges** (100 préfixes par requête, peu de requêtes
  par minute) : le surplus est gardé dans l'état et repris au passage suivant.
  Piste : un en-tête `Cache-Tag` par titre sur les réponses du site, une seule
  purge par titre au lieu de neuf préfixes.

## 4. Faire suivre une modification jusqu'au visiteur

Une modification passe par trois copies :
1. **Turso** : la ligne réécrite (empreinte changée).
2. **Redis** : la fiche bâtie (`fentry:…:<lang>:<id>`) est supprimée.
3. **Cloudflare** : l'URL `/api/v2/fiche/<id>?lang=…` et la page `/fr|en/anime/<id>`
   sont purgées. Le jeton `CF_PURGE_TOKEN` existe déjà.

Sans ces étapes 2 et 3, une fiche reste jusqu'à 24 h dans les caches. Ce
vidage ne touche que les titres modifiés, quelques dizaines par heure.

## 5. Le stockage

- **Liens seulement.** C'est déjà le cas partout : TMDB, fanarts et AniList
  rangent des URL. Aucune image n'est en base.
- **Compresser `anime.data`** (brotli, ÷ 5) : 250 Mo → ~50 Mo. Les champs
  que le SQL filtre ou trie restent en colonnes (popularité, statut, saison…).
  Le test « copie allégée » de la tâche ne lirait plus le JSON : il lirait une
  colonne `forme` (version de la requête qui a écrit la ligne).
- **Retirer de `anime.data` ce qui est en double ou jamais affiché :**
  - `characters` (8,3 Ko par titre), déjà dans `anime_characters` ;
  - `streamingEpisodes` (2,7 Ko), que la page retire elle-même.
- Une ligne par titre, comme aujourd'hui. Pas de nouvelles lignes, sauf
  l'empreinte (une colonne).

## 6. Le coût Turso

Mesuré le 08/12 avec `queryCost` :

| Poste | Lignes lues | Par mois |
| --- | --- | --- |
| Fiche construite (cache Redis manqué) | 9-430, ~50 en moyenne estimée | dépend du trafic, inchangé |
| Surveillant : comparer | 0 (état hors de Turso) | 0 |
| Surveillant : écrire un titre changé | 1 | quelques milliers |
| Surveillant : relations changées (saisons) | 6 par titre de la franchise | faible |
| Premier tour (état neuf : 23 000 titres réécrits) | 1 par titre, une fois | 23 000 + 23 000 pour l'état |
| TMDB : carte hebdomadaire (base fanarts) | ~23 000 | ~0,1 M |
| TMDB : titres touchés (~280 par passage, 8 passages/j) | ~5 par titre | ~0,35 M |
| Passage de nuit refresh-cache, warm-fiches | inchangés | ~2,7 M |
| **Total ajouté par le surveillant** | | **< 0,5 M sur 500 M** |

Le poste le plus lourd reste les fanarts d'une fiche (jusqu'à 417 lignes pour
One Piece). Premier levier si le coût montait : les charger après l'ouverture.

## 7. Le chargement d'une page

- **Aujourd'hui :** la page n'utilise la copie que si elle est « fraîche »
  (1 h pour une série en cours, 30 jours sinon). Sinon elle attend d'abord
  AniList (330-580 ms, ou son délai maximal s'il est en panne).
- **Fait le 08/12 (décision Luc) :** quand une copie complète existe, la page
  la sert toujours ; périmée, elle est relue après la réponse
  (lib/anime/refreshCopy.ts : ligne Turso, page Redis, fiches préchargées
  oubliées). Cache court (5 min) sur une page servie périmée. Un titre jamais
  vu reste le seul appel direct.
- Conséquence : une panne AniList ne ralentit plus rien.

## 8. Les étapes, dans l'ordre

Chaque étape se vérifie avant de passer à la suivante.

1. **Finir le remplissage.**
   - Parcours TMDB en cours.
   - PR #36 fusionnée, pour que la tâche de nuit fasse des copies complètes.
   - Vérification : 300 titres au hasard → 300 préchargeables.
2. **Retirer Jikan de la fiche** (décision Luc). Vérification : fiche identique,
   moins d'appels.
3. **Empreinte et colonne `forme`.**
   - Migration en lots, en mesurant le coût sur ~10 titres d'abord (règle des
     20 M).
   - Vérification : le test SQL « allégée » ne lit plus le JSON.
4. **Surveillant sur la VM Oracle** : AniList toutes les 10 min, TMDB toutes
   les heures, purge Redis et Cloudflare des titres changés.
   - Vérification : modifier le synopsis d'un titre de test est impossible chez
     AniList. On attend donc un vrai changement, par exemple un épisode diffusé
     (`nextAiringEpisode`), et on mesure le délai jusqu'à la fiche.
5. **La page sert toujours la copie complète** (section 7).
   - Vérification : une panne AniList simulée (`simulateDown`) ne ralentit rien.
6. **Compression de `anime.data`**, `characters` et `streamingEpisodes` retirés.
   - Vérification : taille ÷ 5, toutes les lectures du JSON adaptées.
   - **08/12, phase 1 faite (dev)** : lib/db/animeData.mjs. `data` garde les
     champs légers en clair (le SQL `json_extract` des outils et de l'admin ne
     change pas), `br` (BLOB brotli, colonne ajoutée le 08/12) les lourds :
     relations, recommandations, tags, liens, classements, studios, synopsis.
     Mesuré sur 240 lignes : 14,2 → 2,8 Ko (÷ 5,1), aller-retour identique,
     8 ms d'encodage par titre. Table : 264 Mo aujourd'hui → ~55 Mo.
   - Lecteur bi-format partout (lib/db/anime.ts, refresh-cache, exporteur
     OP/ED, wallhaven/attribuer) ; écriture compressée **éteinte**
     (`ECRIRE_COMPRESSE = false`) car prod et dev partagent la base.
   - **Phase 2, après la release de la phase 1 en prod** : passer
     `ECRIRE_COMPRESSE` à vrai, pousser, puis `node tools/cache/compress-anime.mjs`
     (~46 000 lignes lues, une fois).
7. **Mesure finale** avec le banc `parcours-visuel.mjs` : clics de fiche sur
   des titres pris au hasard.
   - **08/12, prod, après le rattrapage du surveillant** : 229/229 animes tirés
     au hasard ont une copie complète (la table contient aussi 139 mangas, que
     le surveillant ne relit pas : sans effet sur les fiches). Banc : clic sur
     une carte → titre de la pop-up en 1-4 ms, bannière en 100-140 ms, fiche
     complète en 100-170 ms ; clic sur une recommandation → titre en
     115-136 ms. Pages en lien direct : planning et populaires LCP ~260 ms,
     recherche 830 ms ; fiche Frieren à froid (cache Cloudflare vide) TTFB
     1 045 ms, Violet Evergarden 186 ms. Un défaut vu : 4 clics sans effet sur
     une carte révélée de la rangée 3 (la grille du héros intercepte le clic).

Les étapes 1 à 3 ne touchent que des outils et la base. Les étapes 5 et 6
changent le site : à faire sur dev, avec une passe complète du banc.

## 9. Cette nuit : AniList en maintenance (00:00-01:00)

- Le site sert déjà la copie quand AniList ne répond pas, mais lentement (il
  attend son délai). Tant que l'étape 5 n'est pas faite, les fiches non
  préchargées seront lentes pendant cette heure.
- La tâche refresh-cache (03:00 UTC = 04:00 à Paris) passe après la
  maintenance. Si elle tombe dessus, elle s'arrête en échec et repasse la nuit
  suivante. Aucune donnée n'est perdue.
- Le parcours TMDB lancé ce soir n'a besoin d'AniList que pour retrouver une
  saison précédente. Un échec laisse simplement le titre pour le passage
  suivant.

## 10. Décisions de Luc (08/12)

1. Jikan : plus jamais attendu (section 2). Fait.
2. Pas de VM Oracle : surveillant Cloudflare + GitHub, validé et écrit le 08/12
   (section 3). Reste le jeton GitHub du Worker (Luc).
3. La page sert toujours la copie (section 7). Fait.
4. Secret `TMDB_API_KEY` ajouté dans GitHub. Reste à faire passer
   `warm-fiches.yml` sur main : GitHub ne lance les horaires que depuis la
   branche par défaut.
