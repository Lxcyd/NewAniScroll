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
3. **Le surveillant « modifiés récemment »**, encore à faire. Sans VM, deux
   hébergeurs possibles :
   - une tâche GitHub horaire. Le dépôt est public, les minutes sont gratuites,
     mais les horaires GitHub partent avec du retard (jusqu'à plusieurs heures
     ces jours-ci) ;
   - **un déclencheur Cloudflare** (Cron Trigger du Worker, gratuit) qui lance
     la tâche GitHub par `workflow_dispatch` toutes les 10-15 min. Un
     déclenchement manuel part tout de suite, sans le retard des horaires. Le
     Worker ne fait qu'un appel : rien sur son quota de CPU.
   Recommandation : la seconde. Elle ne touche ni Vercel ni le débit AniList du
   site (les machines GitHub ont leur IP).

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

| Poste | Lignes lues | Par mois |
| --- | --- | --- |
| Fiche construite (cache Redis manqué) | 9-430, ~50 en moyenne estimée | dépend du trafic, inchangé |
| Surveillant AniList : empreintes des titres touchés | 1 par titre | ~20 000/j → ~0,6 M |
| Passage de nuit complet (empreintes) | ~2 par titre | ~1,4 M |
| Liens TMDB : contrôle hebdomadaire | ~4 par titre | ~0,4 M |
| **Total ajouté** | | **~2,5 M sur 500 M** |

Viable. Le poste le plus lourd reste les fanarts d'une fiche (jusqu'à 417
lignes pour One Piece). Ils pourraient être chargés après l'ouverture, comme
tu le proposes pour les relations. Ce n'est pas nécessaire au vu des
chiffres, mais c'est le premier levier si le coût montait.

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
7. **Mesure finale** avec le banc `parcours-visuel.mjs` : clics de fiche sur
   des titres pris au hasard.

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
2. Pas de VM Oracle. Le surveillant passera par Cloudflare + GitHub (section 3),
   à valider.
3. La page sert toujours la copie (section 7). Fait.
4. Secret `TMDB_API_KEY` ajouté dans GitHub. Reste à faire passer
   `warm-fiches.yml` sur main : GitHub ne lance les horaires que depuis la
   branche par défaut.
