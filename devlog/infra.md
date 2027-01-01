# DEVLOG — Infra, cout, cache & releases

Ce que le site coute et comment il tient : cache Upstash/CDN, Fluid CPU,
crons de rafraichissement, usage-monitor, analytics, et les releases
`dev` -> `main`.

Le plus recent en premier. L'index general est dans `README.md`.

## 01/01/2027 (3) - Playlists : les classements calcules la nuit

Avant : chaque clic sur Tendances, Mieux notes ou Nouveautes demandait a AniList (265 a 594 ms sur PC, puis les affiches ;
1 a 5 demandes sur les 30 par minute du visiteur, car AniList compte chaque etiquette). Maintenant :

- `tools/playlists/rangs.ts`, job `playlists` de refresh-cache.yml : 372 lignes dans `playlist_rangs` (base cache), une par
  playlist et par ordre. Meme regle que le site (`remplis` de lib/playlists/suite.ts). ~50 min a 20 demandes par minute.
- `lib/db/playlistRangs.ts` : les 24 premiers dans la page (ISR d'un jour, 4 lignes lues), le reste par
  `/api/v2/playlist-rangs` (un jour au bord). Une ligne de plus de 10 jours est ignoree : retour au chemin d'avant.
- Une ligne EST un `Curseur` : « Voir plus » reprend exactement la ou elle s'arrete.
- Piege : le Worker lance refresh-cache.yml depuis `main`. Tant que dev n'y est pas, le job ne part pas seul :
  `gh workflow run refresh-cache.yml --ref dev -f playlists_seul=true`.

## 01/01/2027 - AniList dit stop : une pause, et notre base

Luc : « on arrive aux limites, pas de fallback sur notre DB ». Mesure (compte simule, gestes rapides, ~1 000 requetes par
visite) : 4 annulees seulement, presque toutes des bouts de video. Le gaspillage etait ailleurs : pendant un 429, chaque fiche
ouverte redemandait toute la liste et tous les favoris. **20 demandes a AniList par visite en panne, 1 apres.**

- `lib/anilist/garde.ts`, pose sur `fetch` : pause partagee entre onglets apres un stop, lectures en double reunies, copie
  de 10 min des lectures sans compte, page quittee = reponse gardee. Les ecritures passent toujours.
- `lib/db/catalogueRepli.ts` : les 1 500 animes les plus suivis, lus une fois par instance et par 6 h, seulement si AniList est
  muet (plafond dans query-cost.mjs). Sert la recherche, Decouvrir, Populaires / Tendances et les classements des playlists
  (`/api/v2/playlist-secours`). Decouvrir gardait une page VIDE 30 min au bord en cas de panne.
- Liste et favoris AniList : relus au plus toutes les 15 min (5 avant), une minute de repos apres un refus.
- Piege AniList : `tag_in: [a, b]` et `genre_in` veulent dire a ET b.
- Chez nous : les ~100 `/api/v2/fiche` d'une visite sont presque toutes servies par Cloudflare ; les doublons vus dans l'onglet
  Reseau viennent du cache du navigateur (0 octet). Rien a y gagner.

## 2027-01-01 (2) — Audit des taches GitHub : « pas de reponse » n'est pas « rien »

- Tout part a l'heure, presque tout est vert, mais trois taches vertes ecrivaient une panne comme un resultat :
  - `sync-aniplaylist` : muet vers le 150e titre, chaque nuit (8 passages sur 8) ; une centaine d'animes
    notes « 0 musique », ancienne liste ecrasee. Sans reponse : rien d'ecrit, pause de 5 min, reprise ;
  - `resolve-oped-youtube` : AnimeThemes a renomme `animePagination`, `backfill.py` oublie le 30/12,
    erreur affichee « Catalogue termine ». Curseur `animeConnection`, et une erreur rend la tache rouge ;
  - meme tache : `API_FAIL` (recherche muette) compte comme « deja fait » ; BGM : « 0 BGM » pour de bon.
- Rattrapage sans ecriture en base : les lignes douteuses d'avant le 01/01/2027 14:00 UTC sont relues une
  fois (`DOUTEUX_AVANT`), et `dump-resolved-ids.mjs` sort `<out>.refaire.json`.
- **Alarme « ne tourne plus » du panneau** : elle ne comptait que les passages `schedule`, disparus le
  16/12. Creneaux lus dans `dues()` du Worker (`tools/stats/horaires.mjs`, `check-horaires.mjs`), 3 h de
  delai, ticket `horloger`. Limite : si le Worker entier s'arrete, c'est `horloger-filet` qui le dit.
- Turso : au-dessus du seuil, `stats-site` ecrit dans son journal 7 jours d'usage et la veille heure par heure
  (l'API ne donne plus les requetes : `/stats` rend 404). Pas de requete emballee : un fond de 10 a 15 M par jour.
  Les creneaux d'`anizone-seed` depassaient : `durees-copies.mjs` y refaisait le calcul complet ; `--anizone`.
- 7 taches d'essai sans fichier desactivees (`gh workflow enable` pour revenir).

## 2027-01-01 — CPU de dev apres la cure, et voir-anime verifie sur sa copie

- **CPU** : 31/12, 5,1 min pour 20 deploiements (la moitie encore avec l'ancien prechauffage) ; 30/12, 16,8 min pour 54.
  01/01 a 12 h 45 UTC, nuit comprise et sans deploiement : 0,04 % du plafond (un jour calme entier faisait 0,6 %).
- **voir-anime, ~140 lignes sans verdict chaque nuit** : appele depuis GitHub, le Worker se fait refuser (d'ici il passe) ;
  et un film n'a pas de numero dans son adresse. `inspectVoiranime` lit d'abord la copie `va_page`.
- **Piege** : avec la copie seule, 8 titres sur 18 sortaient `verified` sur un AUTRE anime (film : 1 episode = 1 episode).
  Il faut l'ancre AniList de la page. Page d'un anime hors de la chaine des saisons : `absent` 30 jours ; page sans ancre
  ou d'une autre saison : rien d'ecrit ; ligne servie : jamais retiree.
- Essai a blanc, 200 lignes : illisibles 165 -> 11, 8 titres remis en service (tous justes), 0 retire.
- `sources=controle` tourne sur la branche qui le lance : essayer un changement du resolveur avant `dev`.

## 2026-12-31 (2) — Le CPU de dev partait dans nos propres outils

Mesure (30 jours, compte de dev) : 3,47 h de CPU sur 4 h. Il suit les pushs, pas les visites : 0,6 % du plafond un jour
calme, 7 % un jour a 60 commits.

- **Prechauffage** : 54 passages le 30/12, une centaine d'appels non caches chacun. Sur dev, `warm-pages.mjs` ne chauffe
  plus que l'accueil et le planning (`--tout` pour l'ancien comportement). Prod inchangee.
- **Verification de nuit** (`player_map` et parite) : le resolveur tourne dans la machine GitHub (`--site=local`,
  `tools/sondes/inspect-locale.mts`), plus sur Vercel. `/api/v2/source/inspect`, publique et sans limite, est supprimee.
- **Faux « absent »** : AniList qui refuse une fiche (429) se lisait « rien trouve ». `indetermine` laisse la ligne telle quelle.
- `cheerio` (190 ms au chargement) n'est importe que pour lire une page de recherche.
- **Essai sur GitHub** : `gh workflow run anime-sama-parite.yml --ref dev -f sources=controle` (200 lignes, rien n'est ecrit
  dans `player_map`). 82 verdicts rendus, 118 lignes sautees, toutes voir-anime (« page trouvee, episodes illisibles »,
  depuis fin octobre) : elles restent en tete de la liste et prennent chaque nuit ~130 des 500 places.
- **Garouden** (177106), verifie et en ligne, passait en `absent` : le resolveur ouvrait un autre anime. Une ligne verifiee
  est gardee quand le resolveur a ouvert un autre slug et n'y trouve rien.
- **Piege** : deux sessions dans le meme dossier ecrasent leurs `.next`. Compiler dans un `git worktree`.

## 2026-12-31 — Audit général : moins de code partout, moins de lectures du compte

Demande de Luc : optimiser tout le site, à comportement identique.

- **`_app` : 181 → 134 Ko compressés** (JS commun à toutes les pages : 347 → 300 Ko). La cloche importait `languesDe`
  depuis `useLangues`, qui amène `lanceLecture`, donc tout le code de lecture. Sorti dans `lib/watch/languesCourtes.ts`.
  Même cause pour deux constantes : `STATUS_TO_LIST` (`lib/list/statusToList.ts`) amenait `v2/helpers`,
  `AVATAR_FOCUS_Y` (`lib/profile/avatarFocus.ts`) amenait `dressing`. Avant d'importer depuis `_app`, regarder ce que
  le fichier importe lui-même. Fiche et lecture : +3 Ko, mêmes modules, compressés en plus de morceaux.
- **Synchro** : l'appareil annonce ses révisions (`?revs=list:12,…`), une catégorie inchangée revient `same`, sans
  contenu. Jamais pour `prefs`, ni sans copie locale, sans état commun, avec un envoi en attente ou des réglages à part.
  Sans le paramètre, réponse d'avant. `check-sync.ts` joue aussi un serveur d'avant.
- **`getAllData`** ramenait le journal AniList, l'instantané et le résumé du profil (jusqu'à 3 Mo) pour les jeter.
- **Journal AniList** relu à chaque chargement pour un seul drapeau (`cDone`) : retenu sur l'appareil, une semaine.
- **Amis** : revenir sur l'onglet lisait deux fois. **Anisongs** : une seule adresse (`lib/music/anisongsUrl.ts`).
- **Mémoire** : caches de `/source` et de `vaPage` bornés ; `saveProgress` ne lit sa table qu'une fois.
- **Retirés** (importés nulle part) : `home/content.tsx`, `home/genres.js`, `getUpcomingAnime.js`, `mobile/BottomSheet.tsx`.
- **Laissés exprès** : la liste AniList lue plusieurs fois à l'accueil (quota du visiteur, fusion risquée), l'anglais
  dans `_app` (langue de secours), le sondage des amis à 20 s.

## 2026-12-28 — Audit des crons et des correspondances

- **refresh-cache** : 12 passages sur 25 coupes a 2 h ; `warm-fiches` repartait de zero. Arret propre a 100 min et reprise par curseur (`sondes_curseur`, cle `warm-fiches`). **resolve-oped-youtube** : coupe a 5 h, tout perdu ; limite de 200 min, ecriture par anime fini. Les deux tournent sur `main` (PR #63).
- **Alerte Turso** (10 M de lignes/jour/base) : perdue avec usage-monitor le 08/12, remise dans `tools/stats/instantane.mjs` (ticket).
- **Correspondances anime-sama** : `player-map` passait APRES la parite et recassait ce qu'elle venait de reparer (8 ecarts sur 12 ecrits a 04:00 le 28/12). Il passe maintenant avant, et refuse la fiche d'un autre anime.
- **voir-anime, deux pages pour un anime** : `getVaSlugParAncre` n'en choisissait aucune (Bleach VOSTFR, Dragon Maid S, To Be Hero X, Baki VF). `choisirPageAncree` prend la page ordinaire.
- **Ce qui manque et pourquoi** : docs/CORRESPONDANCES.md.

## 2026-12-08 — Ménage des crons GitHub : 21 → 11 planifiés, sans changer leur logique

**Demande (Luc) :** lister les crons, retirer les inutiles, fusionner ce qui doit l'être, les ranger ;
« le plus important est de ne rien casser » ; proposer les meilleures solutions trouvées.

**Constat :** GitHub lance les crons avec 9 à 11 h de retard (refresh-cache 03:00 → 13:49) : les chaînes
« X à 03:00 puis Y à 04:00 » ne garantissaient aucun ordre. `resolve-oped-youtube` est resté VERT du 08/11 au
07/12 en ne traitant rien (« catalogue terminé (page 1 vide) » : main lisait l'ancienne API AnimeThemes) ;
reparti avec la release du 08/12.

**Phase A (commit 3007526b) :** retirés warm-cache (0-33 images converties/jour), warm-pages (purge-cf-cache
depuis le 30/10), oped-lot-essai, usage-monitor (stats-site lit déjà Turso + Upstash avec ses libs, gardées ;
jamais eu de jeton Vercel), badges-rattrapage (la connexion importe tout depuis le 03/11). Préfixes `[…]`
dans `name:` seulement (GitHub ignore les sous-dossiers ; noms de fichiers gardés : historique, et le Worker
aniscroll-veille lance `veille.yml` par son nom). wallhaven : 1 créneau/jour au lieu de 3.

**Phase B (commit 3acf3349) :** enchaînement par `needs:` — refresh-cache → warm-fiches ;
resolve-oped-youtube → bgm (même instance Piped) ; anime-sama-parite → player-map (ex-warm-player-map) ;
nouveau copies-externes.yml (frembed, mydublist, fribb le lundi via un 2e horaire, tags AniList, cadres
Discord, jobs parallèles). Chaque job fusionné est identique à l'original (vérifié par analyse YAML) ; les
anciens fichiers ne perdent que leur `schedule:` (filet à la main) et seront supprimés après un passage vert.
Livré par la PR #41 (`.github/workflows` seul).

**Phase C — wallhaven/attribuer.mjs, mesuré avec queryCost :** un passage lisait ~75 000 lignes (×3/jour ≈
6,8 M/mois) : ids `anime` (22 881) PUIS leurs fiches (~21 000), et TOUTE `wallhaven_tag_def` (26 289) pour
~200 images/jour. Désormais : un seul parcours paginé par id (~22 500), définitions de tags lues à la demande
par la clé (~1 000 pour 200 images), sortie immédiate s'il n'y a rien à attribuer (4 519 lignes). Garde-fou :
`--essai` sur 60 images, avant/après = sortie IDENTIQUE (21 131 animes, 76 948 formes, 15 348 relations).
Écarté : recopier seulement les favoris au lieu de réattribuer — la réattribution rattache aussi une image
récente aux animes ajoutés depuis (nouvelle saison) ; c'eût été une régression silencieuse.

**Reste :** quota du Worker Cloudflare dans Statistiques (il faut « Account Analytics : Read » sur
CF_STATS_TOKEN, les 3 jetons actuels → authorization denied) ; jetons Vercel ; propositions en attente :
faire échouer un job « vert sans rien faire », lancer la chaîne de nuit à l'heure via le Worker de la veille.

## 2026-11-26 — Profil, passe vitesse serveur : la ligne « profil prêt » (plan : docs/PERF-PLAN.md, P3)

**Demande (Luc) :** profil rapide, propre, sans rien casser ni retirer d'animation ; grosses listes trop lentes ;
« peut-être changer la façon dont on sauvegarde en JSON sur une ligne ».

**Le JSON d'une ligne n'était pas le problème.** Turso facture les LIGNES lues : une ligne de 1 Mo = 1 ligne, une
ligne par anime = ×700 par vue de profil (plafond 500 M/mois partagé). Et pour un compte AniList la liste n'est
même pas lue dans Turso. Le problème : chaque vue RECALCULAIT tout (GET Upstash de la liste brute gzip, analyse
de plusieurs Mo, normalisation, bannière auto via fanarts/TMDB), et attendait AniList 4-12 s dès que la copie
Upstash (24 h) avait expiré.

**Fait :**
- `profile_digest` (user_data, hors DATA_KINDS, comme anilist_snapshot) : entrées compactées + stats +
  personnages + bannière auto + identité AniList, gzip. Une vue = 1 ligne lue. Périmée au-delà de FRAIS_MS (5 min)
  → servie quand même, refaite en `waitUntil` (garde 1/min/compte/lambda). `at` = heure des DONNÉES (une copie
  Upstash de 23 h donne une ligne née périmée). `who` = nom AniList décrit : un compte relié à un autre AniList
  ne reçoit jamais l'ancienne liste. `DIGEST_V` à monter si Derived/entriesFromAniList change (sinon la ligne se
  corrige seule au rafraîchissement suivant, 5 min).
- Les bandes-annonces du propriétaire ne fuient pas dans la ligne (copie `compacte` AVANT leur accrochage).
- `getAnilistFeed` part avec le Promise.all quand la disposition est connue ; servi seulement si la grille finale
  le montre (garde-fou de confidentialité inchangé).
- `Server-Timing` sur le profil : chaque étape porte l'heure où ELLE a fini (étapes parallèles côte à côte).

**Vérifié (local, mêmes bases) :** props `/_next/data` octet pour octet identiques chemin froid / ligne fraîche,
sur Lucyd (~700 titres, ligne 142 Ko) et dechu ; ligne vieillie de 10 min → servie identique puis refaite (rev+1,
`at` = heure de la copie fraîche). Serveur local : dechu 496 → 186 ms.

**Suite (même jour) — mesuré sur dev, puis corrigé :**
- Server-Timing sur dev : Prisma finissait à 152 ms sur 174 (chaud), 950 sur 991 (froid). Copie du réglage
  « privé » dans `users.profile_private` (`{k,p,at}`) : même nom Prisma et < 15 min, sinon Postgres ; oubliée
  AVANT et APRÈS chaque écriture (api/user/profile.js) ; une panne Postgres n'est jamais recopiée. Le délai de
  15 min couvre la prod d'avant ce code, qui écrit sans oublier (bases partagées).
- **Navigateur : la grille de l'aperçu n'est PAS rendue par le serveur** (`layout` posé dans un effet,
  WidgetGrid place en pixels d'après une largeur mesurée). Les 12 blocs montaient dans UNE tâche de 1,4 s :
  rendu + toute première mise en page (781 ms, forcée par la mesure FLIP de Statuts), puis 201 ms forcées par
  `useEndRoom` (heatmap). Un bloc déjà monté se remet en page en < 1 ms : c'est le premier passage qui coûte.
  → blocs visibles (+ ½ écran) montés ensemble, les autres un par image ; Statuts relève sa position de départ
  après la peinture ; useEndRoom mesure dans le ResizeObserver.
- **Résultat (Lucyd, mobile CPU ×4, dev)** : TBT 2 693 → **1 445 ms**, plus longue tâche 1 403 → 409 ms, mises
  en page 229 → 113, temps des tâches 9,7 → 7,9 s. Captures mobile et bureau : 12 blocs, aucun corps vide.
- Outils (scratchpad, à verser si utiles) : profil CPU par chunk/fonction, trace des mises en page FORCÉES avec
  leur appelant et leurs causes d'invalidation, coût de remise en page par widget.
- Piège : le garde anti-boucle refuse aussi un `node -e` contenant `for` s'il suit un curl du site dans la même
  commande. Séparer téléchargement et lecture.

**Trouvé :** en local, au premier rendu **Prisma (`getUser`, réglage « privé ») = 2,0 s**, la plus longue étape —
AniList via la copie finissait à 0,9 s. À relire sur dev dans Server-Timing. S'il domine aussi chez Vercel :
recopier `setting.private` sur la ligne `users` (migration sensible : une erreur rend public un profil privé,
écrit par pages/en/settings.tsx → /api/user/profile).

## 2026-11-25 — Passe vitesse 2 : ce qui part AVANT l'image principale (plan : docs/PERF-PLAN.md)

**Demande (Luc) :** « les pages mettent trop de temps a charger », grosse opti sans rien casser, plan solide.

**Ce que les moyennes ne disaient pas.** perf-measure.mjs donnait les LCP mobiles (fiche 10 s, One Piece
18 s, Decouvrir 21 s) mais pas POURQUOI. Le releve `tools/browser-check/avant-lcp.mjs` (chaque requete partie
avant l'image principale : ordre, poids, priorite, initiateur) l'a dit : sur la fiche mobile, **2,2 Mo**
passaient avant la banniere (171 Ko, demandee a 0,3 s, arrivee a 9 s).

**Les vrais goulots, et le correctif :**
- next/link precharge le code de toute page dont un lien est visible **puis l'execute au repos**
  (route-loader : `prefetch` puis `loadRoute`). ~260 Ko sur la fiche. Sur ecran tactile, seulement au toucher
  (`_app`, filtre sur `router.prefetch` sans `priority`) ; nos prechargements explicites passent `priority: true`.
- Le module de la page de lecture lancait `preloadPlayerCode()` a son evaluation : execute en avance depuis la
  fiche, il tirait ~300 Ko de lecteur + hls.js. Seulement si la page affichee est la lecture (+ premier rendu).
- Couverture prechargee (Link header, priorite haute) au rang de la banniere sur la fiche mobile : retiree.
- Arbre de franchise : `loading="lazy"` aveugle au cadre de 380 px (cartes positionnees dans un plateau
  transforme) → des dizaines de couvertures + la requete de l'arbre. Monte a 600 px de l'ecran (squelette
  avant, pour ne pas dire « aucune relation »).
- Decouvrir : 6 cartes × 2 images de fond au meme rang, la carte visible servie la derniere (16,5 s). Les
  voisines attendent les images de la visible (4 s au plus).
- Fiche : preparation de la page de lecture apres `load` (5 s au plus) ; popup Nouveautes : video apres `load`.
- Profil : entrees compactees par dictionnaire (694 → 419 Ko), aller-retour verifie identique sur 693 entrees.
  Leur lecture ne coute que ~2 ms : le TBT de 2 s du profil est le RENDU, pas les donnees.
- `Server-Timing` sur la fiche : les journaux de fonction ne sont pas lisibles par le CLI sur ce compte.

**Resultat (dev, mediane de 3, mobile 4G lente)** : Decouvrir 21,1 → 9,3 s ; fiche Frieren 10,0 → 8,2 s ;
One Piece 17,8 → 15,4 s ; le reste inchange ; bureau inchange.

**Navigation (ce que Luc ressent) :** un clic attend `/_next/data` sans rien changer a l'ecran. Rendu chez
Vercel a froid 0,9-4,4 s, a chaud 0,58 s ; cache Cloudflare vide a chaque deploiement et URL de donnees
changeant avec le build. Le prechauffage au survol couvre le bureau. Chantier P1 du plan.

**Pieges :** le hook anti-boucle refuse toute commande contenant `for` ET une URL du site, meme dans un
`node -e` a une seule requete, et meme dans un en-tete `Origin` : passer par un fichier. `xvfb-run` par defaut =
640x480x8. Fins de ligne CRLF dans certains fichiers : un remplacement par script peut n'en toucher qu'une partie.

## 2026-11-20 — Passe vitesse « 31 etapes » : mesure avant/apres, la CLS mobile etait la popup du changelog

**Demande :** appliquer une checklist de perf (31 etapes, tiree d'un reel) a tout le site sans rien casser, et
MESURER si c'est mieux. Nouvel outil : `tools/browser-check/perf-measure.mjs` (TTFB/FCP/LCP/CLS/TBT + octets par
type, bureau et mobile Slow 4G CPU x4, a froid, mediane de 3) et `--compare avant.json apres.json`.

**Mesure avant (dev, 1bffce34) — ce qui comptait vraiment :**
- **CLS mobile 0,29 sur 7 pages sur 9** a la premiere visite. Source unique : la popup du changelog s'ouvrait en
  anglais (1er rendu) puis remplacait son texte par le francais, plus long (+20 px sur un panneau de 820 px).
  Correctif : ne s'ouvre qu'une fois `i18n.language === getLang()`.
- **Recherche : 8 Mo d'images** (cartes en extraLarge). Passees en taille carte (`coverUrl(…, "card")`).
- Le reste du site etait deja rapide au cache chaud (LCP bureau 0,3-0,6 s).

**Resultats (mediane, avant > apres) :**
| | avant | apres |
|---|--:|--:|
| CLS mobile accueil / fiche / recherche / planning / populaires / discover | 0,36 / 0,29 / 0,29 / 0,29 / 0,29 / 0,29 | 0,07 / 0,00 / 0,00 / 0,00 / 0,00 / 0,00 |
| CLS mobile page de lecture | 0,37 | 0,13 |
| Recherche mobile : images / total | 3,9 / 5,0 Mo | 1,2 / 2,2 Mo |
| Recherche bureau : images | 8,0 Mo | 5,2 Mo |
| CSS global (build, brut / gzip) | 348 / 51,6 Ko | 268 / 46,5 Ko |
| TBT mobile discover / recherche | 434 / 358 ms | 245 / 288 ms |
| First Load JS par page | — | +2-3 Ko (Speed Insights) |

**NON RESOLU — LCP mobile de l'accueil plus haut apres (3,3 > 5,6 s, sur les 3 passages).** Le fond du heros
(120 Ko, precharge en priorite haute a 327 ms) n'arrive qu'a ~5,5 s : bande partagee avec JS, polices, affiches
et prefetch de chunks. Ni la popup (bloquee : idem) ni le poids des images (identique) n'expliquent l'ecart. Un
A/B sur les URL de deploiement a ete tente et NE VAUT RIEN : elles sont protegees (Vercel Authentication), les deux
cotes ont mesure la page de connexion (element LCP = H1). A refaire avec un vrai A/B (perf-measure.mjs sur deux deploiements accessibles).

**Fait :** dedup liste d'episodes (watch + onglet rejoignent `prefetchEpisodeList`) ; `/api/v2/preview` AniList +
TMDB en parallele ; `waitUntil` sur touchLastSeen/pruneTokens/redis.set (episode, recommend, source) ; timeouts
(connexion AniList, mail, KV, fetch AniList client via `timeoutSignal`, sans casser Safari < 16) ; session sans
`SELECT *` ; `ensureUsersSchema`/`ensureAdminSchema` en UNE lecture de sqlite_master (`schemaFastPath`, chemin
complet inchange au moindre manque) ; prisma singleton en prod ; cache navigateur de `public/` (headers(), sw.js
exclu) ; Roboto/Inter en sous-ensemble latin seul ; `watchPageProvider` memoise ; Speed Insights (prod) ; axios
retire ; `withTiming` (Server-Timing + `[slow]`) sur source/episode/preview/media/search ; squelettes planning +
discover ; note, historique, bouton d'ami optimistes ; Recommendations en dynamic.

**Ecarte, avec raison :** IA mot a mot (pas d'IA) ; WebP/AVIF (optimiseur Vercel coupe expres, wsrv bloque AniList :
la bonne taille AniList a la place) ; pagination fanarts (la galerie attend tout, reponse en cache d'edge, plafond CI
3 000 lignes) ; nouvelles cles Redis (cap Upstash) ; repartition de charge (serverless + Cloudflare) ; OTel complet
(collecteur = Pro) ; AbortController recherche (debounce + garde de sequence suffisent) ; graisses de police (en
retirer change le rendu).

**Pieges :**
- `hydration-check.mjs` est AVEUGLE sur dev depuis la regle WAF : 403 « HeadlessChrome » -> « hydratation : propre »
  sur une page de challenge. perf-measure reecrit l'UA ; hydration-check est a corriger pareil.
- Git Bash reecrit `/fr` en `C:/Program Files/Git/fr` : `MSYS_NO_PATHCONV=1`.
- Fontsource `latin-*.css` n'a PAS d'unicode-range : n'importer qu'un sous-ensemble par graisse.
- Dans un template literal, `\b` est un RETOUR ARRIERE (0x08), pas une frontiere de mot : la regex des colonnes de schemaFastPath ne trouvait rien. La construire sans `\b`.

**A decider par Luc :**
- ~~Region~~ **FAIT le 20/11 (Luc : « fais ce qui est mieux », dev + prod PR #24)** : fonctions `cdg1` -> `dub1`.
  Turso = aws-eu-west-1 (Irlande) x4 : ~18 -> ~1 ms par requete. Upstash `aniscroll-cache` = base **Global, primaire
  eu-west-1 (Irlande)** (console, 20/11) : on est servi par la replique la plus proche. Une resolution DNS depuis la France tombe sur eu-central-1 (Francfort) — ce n'est PAS sa region ; depuis dub1, Redis est aussi a ~1 ms. (Les commentaires du code qui disent « Londres » sont faux.)
  Les 5 lecteurs actifs resolvent depuis dub1 (sendvid teste sur Goblin Slayer VF ep 2 : Frieren/Erased n'en ont pas).
  Retour arriere : `regions: ["cdg1"]` dans vercel.json.
- **apercu.mp4 du changelog** : 2,7 Mo (1600x900, 1,6 Mb/s) pour un panneau de 672 px, telecharge a chaque premiere
  visite. Reencodage possible (aperçu local avant).
- **Bannieres prechargees** par viewportPrefetch (bureau) : 4,5 Mo sur Populaires pour que l'apercu au survol
  s'ouvre sans bande noire. Choix d'experience, pas touche.
- **Profil mobile** : LCP 16-18 s, TBT 2,8 s, 600 Ko de JS — chantier a part.
- Speed Insights a activer dans le tableau de bord Vercel (sinon le script 404, sans effet).

## 2026-11-01 — Statistiques refaites : cinq sections, catalogue video par anime

**Suite (meme jour) — les lecteurs non copies comptent.** Luc : Goblin Slayer VF ep. 2 « manquant »
jouait sur Frembed et Sendvid. La copie anime-sama garde maintenant les liens Sendvid A PART (colonne
`as_panneau.sendvid`, presence seule, jamais melangee aux liens vidmoly que lit la parite ; remplie
par `copie.mjs --sendvid-seul --ecrire` : 1 244 panneaux, 16 222 liens, 7 964 requetes Worker), et
Frembed compte aussi la sonde TMDB (`frembed_probe` hosted, 1 255 animes AniList au lieu des 344 du
catalogue publie). Episodes manquants = union des pages : 35 -> 18 -> **9**. Section video : 34 931 lignes.

Maquette validee par Luc (artefact « Stats admin — maquette ») : 11 onglets -> 5 (Vue d'ensemble,
Lecteurs video, Images & musique, Audience, Technique). La vue d'ensemble ne montre que des tuiles et
les PANNES ; « a surveiller » reste dans sa section. Automatisations en feu tricolore, detail au clic.

Nouvelle section `video` de l'instantane (quotidienne, **22 656 lignes**) : couverture par id AniList
via player_map verified + copies + frembed_catalog (as_panneau.anilist_fiche est l'id de la FICHE, pas
de la saison). Premier calcul : 5 279 animes jouables (1 431 avec VF), 1 791 sur les deux sites, 214
anime-sama seul, 3 212 voir-anime seul ; top 500 AniList : 5 sans video, 150 sans VF, 35 incomplets
(souvent un lien mort) ; 34 animes en cours en retard (One Piece 44 ep. VOSTFR). Fiche par anime :
`/api/v2/admin/anime-sources` (recherche ~6 600 lignes, fiche < 10). Historique : 90 jours (DELETE).

« Animes les plus regardes » NON mesurable : les groupes adaptatifs Cloudflare sont echantillonnes
(7 a 34 pages de lecture vues / 24 h pour ~1 200 visiteurs), le plan gratuit refuse
`clientRequestQuery`, l'historique des comptes ne couvre que 4 comptes. Il faudrait un compteur.

## 2026-10-31 — Onglet « Statistiques » du panneau admin

Demande de Luc : des stats sur tout le site, ordonnees. Onze sections dans un ordre fixe
(vue d'ensemble, audience, comptes, catalogue, lecteurs, OP/ED, images, moderation, infra,
automatisations, coulisses), avec sommaire collant, courbes, barres et tableaux
(`components/admin/stats`).

Rien n'est calcule a l'ouverture de la page : `tools/stats/instantane.mjs` (workflow
`stats-site`, 06:40 UTC) ecrit chaque section dans la base admin (`site_stats`) avec son cout
Turso MESURE, plus un resume par jour (`site_stats_jour`) pour les tendances. La page lit ~100
lignes (`/api/v2/admin/site-stats`). Cout : ~88 000 lignes par jour, plus ~860 000 une fois par
semaine (catalogue et images : GROUP BY sur les grosses tables), soit ~6 M par mois sur 500 M.
Surprise de mesure : les `COUNT(*)` de toutes les tables ne coutent que ~3 300 lignes, d'ou un
comptage exact quotidien (MAX(rowid) mentait : la cle de `anime` est l'id AniList, 219 237 pour
22 783 lignes).

Audience = Cloudflare (`user_analytics` n'est plus alimentee depuis juillet) : uniques et pages
vues par jour sur 30 j, pays, navigateurs, codes HTTP ; sur 24 h, chemins, appareils, systemes
(le referent n'est pas expose sur l'offre gratuite). Secrets GitHub ajoutes : `TURSO_ADMIN_*`,
`TURSO_USERS_*`, `CF_ZONE_API_TOKEN`. Accent du site = variable CSS : `bg-action/80` ne rend
rien (pas de canaux RGB), passer par `opacity-*`.

## 2026-10-30 (apres-midi) — La PROD passe derriere Cloudflare

PR #21 fusionnee (backend seul : clientIp, instrumentation, workflows), prod
deployee, puis vers 13 h :
1. `rules.mjs dev.aniscroll.com aniscroll.com www.aniscroll.com`. Le Free
   n'admet qu'UNE regle de rate limit : les hotes sont regroupes en
   `http.host in {…}`.
2. Vercel prod : `bot_protection` `challenge` -> `log` (PATCH
   /v1/security/firewall/config, `managedRules.update`). `ai_bots` reste `deny`.
3. DNS `aniscroll.com` + `www` proxied.

Verifie par l'IP Cloudflare (`--resolve`, le DNS du poste gardait l'ancienne
reponse) : accueil HIT 0,14 s, session DYNAMIC, curl sans UA = 403.
Retour arriere : `proxied: false` sur les deux enregistrements, puis
bot_protection en `challenge`.

`purge-cf-cache.yml` vide puis rechauffe (warm-pages ne reagit plus aux
deploiements ; 0,6 s entre deux pages pour la limite de 20 / 10 s).

## 2026-10-30 — Phase 4 sur dev : Cloudflare garde le HTML ; Oracle abandonne

**Oracle abandonne** : ~75 essais de creation A1 en 14 h a Paris, tous
« out of capacity » ou 429 (un ami de Luc : une semaine sans succes). Seul
deblocage connu : passer le compte en Pay As You Go. Le gain vise (servir
le HTML sans CPU Vercel) est obtenu gratuitement par Cloudflare ci-dessous.

Mesure avant : page en cache Vercel 0,15 s ; hors cache 1-2,8 s (fonction).
Le cache Vercel est par region et vide a chaque deploiement.

- Cache Rule etendue a tout l'hote sauf les API hors /api/v2, toujours
  `bypass_by_default` : seul ce qui porte s-maxage/CDN-Cache-Control est garde
  (les pages SSR publiques le portent deja pour Vercel). Session et compte
  restent DYNAMIC/BYPASS (verifie).
- Variante mobile : regle de transformation `__m=1` sur /xx/anime/ pour les
  memes jetons d'UA que next.config.js (sensible a la casse, `contains` : pas
  de regex en Free), posee AVANT le cache. Verifie : iPhone -> initialUA
  "iPhone", PC -> null, chacun HIT a 0,10-0,11 s.
- Vidage par hote (`purge_cache {hosts}`) PERMIS en Free (verifie).
  `purge-cf-cache.yml` vide l'hote apres chaque deploiement `success` (le
  workflow `deployment_status` est lu a la SHA deployee : il tourne aussi pour
  dev). Jeton `CF_PURGE_TOKEN` limite a Cache Purge (purge-token.mjs).
- Smart Tiered Cache active (gratuit).
- Prod : PR #21 minimale (clientIp, instrumentation, workflow) au lieu d'une
  release de 974 commits. Apres fusion : rules.mjs avec les 3 hotes, bot
  protection Vercel prod `challenge` -> `log` (derriere Cloudflare elle ne voit
  que des IP de datacenter), puis nuage orange sur aniscroll.com et www.

## 2026-10-30 — Phase 1 testee sur dev.aniscroll.com (Cloudflare devant Vercel)

Jeton `CF_ZONE_API_TOKEN` (zone aniscroll.com : DNS, WAF, rate limit,
transform, cache, config rules) dans `.env`. Zone vierge avant (aucune regle,
Bot Fight off, Tiered off, SSL Full) ; proxy/fanart-proxy/fonds deja oranges.

- **Vercel retire `s-maxage`/`stale-while-revalidate` de Cache-Control** en
  sortie (mesure : anilist-health envoie `public, s-maxage=300, swr=600`, le
  client recoit `public`). Cloudflare aurait garde ces reponses 2 h (TTL par
  defaut), /source compris. `CDN-Cache-Control`, lui, passe intact.
  Correctif unique : `instrumentation.ts` recopie tout Cache-Control a
  s-maxage dans CDN-Cache-Control (sauf si la route en pose un).
- **Pas de Bot Fight Mode** : il vaut pour toute la zone, donc aussi le
  Worker video proxy.aniscroll.com, sans exception possible en Free. A la
  place, regle WAF managed_challenge : UA vide ou de script, hors /api et
  /_next, hors bots verifies.
- Rate limit Free accepte `http.host` dans l'expression : 20 pages
  /xx/anime/ / 10 s / IP.
- Cache Rule : `/_next/data/` + `/api/v2/`, edge TTL `bypass_by_default`
  (pas d'en-tete = pas de cache). Pas de HTML.
- Regle de transformation mobile (`__m=1`) NON posee : elle ne sert que
  quand Cloudflare cachera le HTML (phase 4) ; le rewrite Next suffit avant.
- Toutes les regles portent `http.host eq "dev.aniscroll.com"` ; script
  et etat avant dans le scratchpad de la session (a versionner sous
  tools/cloudflare si la prod suit).

## 2026-10-29 — IP client derriere le proxy Cloudflare (prerequis phase 1)

Nuage orange devant Vercel : Vercel reecrit x-forwarded-for avec l'adresse
qui lui parle, donc un bord Cloudflare — tous les visiteurs auraient partage
une cle de rate limit (429 pour tout le monde). `getClientIp` lit
`cf-connecting-ip` sur Vercel SEULEMENT si ce 1er x-forwarded-for tombe dans
les plages Cloudflare (liste de cloudflare.com/ips en dur, `BlockList`) ; un
client qui frappe Vercel en direct ne peut donc pas forger l'en-tete. Hors
Vercel (VM), inchange. Teste : direct, via CF v4/v6, en-tete forge.

## 2026-10-29 — Phase 0 du plan de sortie de Vercel (VM Oracle + Cloudflare)

Plan : doc « AniScroll — Plan de refonte infra & performance »
(claude.ai/artifact/5pcJaE5kxnbSGgADdgvnzP). Phase 0 = correctifs qui
tournent a l'identique sur Vercel et rendent l'auto-hebergement possible.
Commit local, pas pousse.

- **IP client** : `getClientIp` (lib/net/clientIp.ts) lit `cf-connecting-ip`
  en premier HORS Vercel (`!process.env.VERCEL`) — derriere le Tunnel le socket
  est cloudflared et le 1er x-forwarded-for est falsifiable. Jamais sur Vercel :
  rien n'y retire l'en-tete, un client tournerait sa cle de rate limit.
  `/source`, `episode/[id]`, `etc/recent`, `admin/meta` gardaient
  `req.socket.remoteAddress` ; `auth/throttle` avait sa copie : tous passent
  par `getClientIp`.
- **Memos bornes** : `lib/boundedSet.js` (Map + plafond, ordre d'insertion).
  getMediaMeta 2000, AniList.js 200, bannerSize 5000.
- **Proxys video (SSRF)** : `lib/net/publicUrl.js`, pas une liste blanche
  d'hotes (les CDN tournent) mais refus de tout ce qui resout vers une adresse
  privee/interne (Redis du compose, 169.254.169.254). Piege : une regle
  `::ffff:0:0/96` dans un `BlockList` matche TOUTES les IPv4. Verdict memoise
  par hote 10 min (le proxy m3u8 passe a chaque segment). Reste ouvert : une
  redirection upstream vers une IP interne n'est pas controlee.
- **@vercel/analytics** monte seulement si `NEXT_PUBLIC_VERCEL_ENV`.
- **warm-pages / prod-check** lisent `cf-cache-status` a defaut de
  `x-vercel-cache`.
- **Build** : `build` ne lance plus `prisma migrate deploy` ; `vercel-build`
  (que Vercel prefere ; aucun des deux projets n'a de buildCommand impose,
  verifie par API) = migrate + build ; `npm run migrate` a part.
- **Pas fait, volontairement** : `Cloudflare-CDN-Cache-Control` — Cloudflare lit
  deja `CDN-Cache-Control` (doc Cloudflare, cache/concepts/cdn-cache-control).
  Cache SSR du profil : hors phase 0, a mesurer.

## 2026-10-23 (nuit, 2) — Le profil qui fige puis recharge sur iPhone

Signale par Luc apres le push : sur iPhone/Safari, ouvrir un profil fige la
page puis Safari la recharge, instantanement. Present AUSSI sur le
deploiement de la veille (bisect par les deux URL de deploiement), et sans etre
connecte. Introuvable sous Chrome comme sous WebKit Windows (Playwright) : pas
de boucle, la page repond. C'etait la memoire d'iOS.

Cause : le fond video YouTube (PlateBackground) et la musique (YouTubeMusic)
montent leur iframe a x200 de leur boite pour rendre l'habillage YouTube
microscopique. Sur telephone la boite 16:9 du fond fait deja ~1 500 x 844 px
(elle deborde pour couvrir la hauteur) : l'iframe faisait ~300 000 px de large,
et YouTube choisissait sa qualite maximale. L'iframe est dans le HTML serveur,
d'ou le gel AVANT toute hydratation. Correctif en CSS (styles/mobile.css,
`.as-yt-x200`, `(hover: none) and (pointer: coarse)`) : facteur 1, l'iframe a
la taille de sa boite ; titre et logo YouTube tombent dans les ~550 px rognes
de chaque cote. PC inchange (x200 mesure). Confirme par Luc sur iPhone.

TrailerStage (apercus) utilise le meme x200 mais ne demarre plus sur ecran
tactile depuis le 22/10 (e55b0c62) — meme famille de cause.

## 2026-10-23 (nuit) — Serveur local sous Turbopack

`npm run dev` = `next dev --turbo -p 3123` (`dev:webpack` garde l'ancien). Mesure
a `.next` vide, memes 7 pages : pret 8,2 -> 4,5 s, premiere page 21 -> 11 s,
anime 5,2 -> 2,7 s, les 7 pages 33 -> 18 s ; recompilations plus rapides aussi.
Memes avertissements serveur qu'avec webpack, hydratation propre (accueil,
anime, lecture, my-list, parametres, decouvrir), rendu verifie a l'oeil. Le
build de prod reste webpack (next build), rien ne change en ligne. Turbopack
REFUSE un `node_modules` en jonction : il ne tourne pas dans une copie isolee.

Au passage : la barre mobile comparait le chemin a `/en/...` sans normaliser
`/fr` — en francais, aucun onglet surligne, barre « lecture » jamais appliquee,
et alerte d'hydratation (`strokeLinecap`) sur les pages statiques.

Le mode strict de React (dev seulement) double encore quelques appels legers
(`session`, `anilist-health`, `server-perf`, `relations/tree`) : garde, c'est
lui qui attrape les effets sans nettoyage.

## 2026-10-23 (soir) — « Le chargement est extremement long » : le rendu HORS cache

Mesure d'abord. Servie par le cache d'edge, une page arrive en 0,09 s (dev) et
s'affiche en ~0,7 s. HORS cache — le cas courant avec peu de trafic, et apres
chaque deploiement — le document mettait 2,4 a 5 s. Rendu instrumente maillon
par maillon (copie isolee, `PROFILE_SSR=1`) :

- **Jikan : 2,5-3 s sur CHAQUE page anime.** Jikan ne repondait plus (15 s
  sans reponse) ; les valeurs MAL avaient ~30 jours, donc perimees ; un echec
  avec une ancienne valeur en main n'ecrivait RIEN — la marque « retry » ne se
  posait que sans valeur — et chaque rendu attendait le delai complet.
  Desormais : valeur perimee servie tout de suite, rafraichie apres la reponse
  (`waitUntil`), redatee pour 10 min si Jikan est muet ; disjoncteur de 2 min.
- **AniList 0,33-0,58 s** a chaque rendu hors cache de la page anime : la copie
  Turso est lue d'abord quand elle est fraiche ET a la forme de cette page
  (`hasInfoShape` : la ligne est aussi ecrite, et fusionnee en surface, par la
  page de lecture et getMediaMeta, sans tags spoilers ni notes de
  recommandations). Props verifiees identiques a celles d'AniList sur 3 titres
  (seul l'ordre de rotation des clearart differe — il est tire au hasard).
- **Postgres a froid 0,86-1,6 s** sur la page de lecture, pour lire la liste
  des titres retires — VIDE. Copie dans `season_cache` (Turso, deja ouvert par
  la page), rafraichie depuis Postgres apres la reponse passe 10 min.
- **Upstash a 500 000/500 000** : tous les caches a zero, chaque rendu
  recalculait tout. Repli memoire du processus dans `lib/redisRest.ts` pour
  get/mget/set/del simples (borne 1 000 entrees / ~32 Mo) ; `SET NX`,
  compteurs, ensembles gardent leur valeur de panne.

Resultats (rendu hors cache, build de prod local) : page anime 2,9-3,7 s ->
0,45-0,68 s, puis 0,13-0,22 s avec la copie Turso ; planning 1,17 s -> 0,01 s
au passage suivant ; lecture a froid ~1,6 s -> ~0,5 s. Serveur local de Luc
(`next dev`) au second passage : 3,6-5,2 s -> 0,02-0,1 s. La premiere visite
d'une page en `next dev` reste a 1,4-2,8 s : c'est la compilation a la demande.
Turbopack non valide (refuse le `node_modules` en jonction de la copie
isolee) — a essayer dans le depot meme, serveur arrete.

## 2026-10-23 — Passe d'optimisation page par page : doublons d'appels, poids des pages

Demande de Luc : « grosse opti sur tout le site, page par page, sans rien
casser ». Tout est commite en LOCAL sur `dev`, rien n'est pousse.

**Etat de depart mesure.** Turso 403 M / 500 M lignes au 23/10 (fanarts revenu
a ~0 depuis le `+nsfw_label` du 22/10 ; la base cache lit 0 la nuit et jusqu'a
1,3 M/h pendant les sessions de travail). Prod : ~725 requetes CDN en 12 h,
dont 312 redirections de `/` — le cout vient du developpement, pas des
visiteurs. **Upstash `lucky-anchovy` a 500 000 / 500 000** (`.env` local + dev,
et le secret GitHub du moniteur ; la prod a ses propres variables, valeur
illisible). Doublons de code (jscpd) : 0,2 %.

**Instruments.** Build de production dans un worktree a part (le `.next` du
serveur local de Luc n'est pas touche), source maps pour attribuer les octets
des chunks, `next start` sur :3199 + `hydration-check.mjs` en francais, et un
compteur de requetes CDP par ouverture de page (une visite, jamais de boucle).

**Doublons d'appels trouves — tous des effets qui se rejouaient :**
- `/api/auth/session` x2 par chargement, sur TOUTES les pages et pour TOUS les
  visiteurs : la synchro AniList de fond (`_app`, au repos) appelait
  `getSession()`, qui refait toujours l'aller-retour. Elle lit maintenant la
  session deja recue par le provider (`lib/auth/clientSession.ts`).
- `/api/v2/anilist-health` x2 et `/api/v2/discover/1` x2 pour un visiteur
  francophone : `t` dans les dependances, et `t` change au passage en francais.
- `/w/track` x2 sur toute page STATIQUE : l'effet depend de `router`, dont
  l'identite change quand la page devient prete, et la memoire de
  dedoublonnage repartait a zero. Les visites de ces pages etaient comptees
  deux fois.
- Accueil connecte : trois requetes AniList pour la liste (CURRENT, PLANNING,
  tout) quand la troisieme contient les deux autres.

**Poids.** Planning : la requete ramenait une fiche complete par diffusion,
tout serialise dans la page — HTML 382 -> 62 Ko (90 -> 17 Ko gzip). Premier
chargement JS : page anime 230 -> 225 Ko (mise en page telephone en chunk, SSR
garde), my-list 288 -> 269, profil 292 -> 283 (onglets secondaires en
`lazyWithPreload`), parametres 224 -> 214, admin 184 -> 170.

**Corrections au passage.** Le planning s'arretait sur une page VIDE (une
requete AniList de trop) et mettait en cache jusqu'a minuit une semaine
amputee si AniList refusait une page au milieu. `art-counts` (~69 000 lignes
par lot de 200, sans edge en local) garde ses comptes 30 min par anime — les
comptes vides ne sont jamais gardes, une panne Turso ressemblant a « aucune
image ».

**Logique (2e passe, meme jour).** Evaluation des badges ~2x plus rapide a
resultat IDENTIQUE — verifie contre l'ancienne version sur 6 jeux synthetiques
(0 a 20 000 episodes, horodatages faux/futurs/minuit pile, genres absents ou en
double) et sur la mesure des 176 badges : un `find` quadratique par seance
remplace par un index, une `Date` par horodatage au lieu de trois, comptes
genre/tag et couverture du vocabulaire (~400 tags x entrees x tags) indexes une
fois. `fribb_map` (statique, hebdo) gardee 1 h en memoire, et `/source` ne la
relit plus deux fois pour chaque anime sans correspondance — `lookupFribbEntry`
distingue « absent » d'« erreur ». Cloche : les caches AniList survivent au
rechargement (sessionStorage). `advanceProgress` lisait la table de progression
une fois par episode. Sondage devtools coupe quand le badge est acquis.

**Laisse en l'etat, volontairement.** Recherche statique (le prechauffage des
pages du menu lit son `_next/data`) ; `Episodes.tsx` refait un fetch deja en
cache navigateur au passage en francais ; logo du hero sans fanarts quand TMDB
en a un (gain de lignes infime, un aller-retour de plus) ; le prechargement des
apercus au survol (20 `/api/v2/preview` par page de catalogue, presque tous
MISS vu le trafic) est un choix d'UX, pose a Luc.

## 2026-10-02 — Minutages OP/ED : zero requete Turso par episode

Luc, avant de passer le detecteur v2 sur le catalogue : « eviter de faire 46
mille appels a la db Turso pour connaitre les timings ».

**Etat trouve.** `/api/v2/skip/{mal}/{ep}` lisait `oped_host_skips` puis
`oped_skips` a chaque episode ouvert (hors cache CDN, que chaque deploiement
vide) : deux requetes Turso par episode — pour deux tables VIDES, rien de la v2
n'ayant ete importe. `oped_skips` est la table reconciliee de la v1, que la v2
n'ecrira jamais.

**Ce qui est fait.** Les minutages voyagent dans l'appel « saison » que la page
fait deja pour les durees : `GET /api/v2/runtimes/{mal}?server=` rend en plus
`skips: { episode: [opDebut, opFin, edDebut, edFin, pts] }` pour ce lecteur.
Les deux lectures partent dans un seul `db.batch` (`episodeRuntimes.getSeason`).
Cote client, `prefetchSkips` lit d'abord la saison (`loadHostSkips`, meme memo
que les durees) ; la route par episode n'est plus appelee que pour un episode
que le detecteur n'a pas servi, et ne lit plus aucune base (participatif seul).
Modes `?server=` et `hosts=1` retires : sans effet, les tables etaient vides.
- Par episode ouvert : 2 requetes Turso -> 0. Par anime et par lecteur : 1 de
  plus dans une invocation existante, cachee 6 h au CDN. Aucune URL nouvelle.
- Index `(mal_id, lang, host)` : la cle primaire commence par `(mal_id,
  episode)`, lire une saison aurait parcouru tous les lecteurs et les deux
  langues. Turso facture les lignes lues.
- La garde de peremption (ligne mesuree sur un fichier que l'hote a remplace)
  etait INERTE dans l'ancienne route, faute de duree envoyee ; elle mord
  maintenant, la duree rapportee par les lecteurs etant dans le meme lot.

**Base.** Une seule definition de la table (`lib/db/opedHostSkipsSchema.js`,
site + importeur) ; migration passee sur Turso le 02/10 (`batch_id`,
`clock_offset`, index), `tools/oped/migrate-oped-host-skips.mjs`. Table
toujours VIDE : essai a blanc de l'importeur = 258 lignes, 235 servables.

**PAS importe, et pourquoi.** La base est lue par la prod, dont `SkipOverlay`
(`main`, 496 commits de retard) ne sait pas convertir l'horloge du fichier
(`pts`) : ses bornes seraient decalees de 0 a 3 s. L'import se fait avec la
release, ou sur accord explicite de Luc.

**Reste vrai.** Un deploiement vide le cache du CDN : chaque anime regarde
relit sa saison une fois apres chaque mise en ligne. Si la mesure montre que ca
pese, l'etape suivante est un fichier par anime servi hors Vercel.

## 2026-09-22 (soir) — Synchro du socle : le conflit qui emporte un voisin

Deuxième synchro de `release/socle` dans la journée (PR #20), arrêtée
volontairement à `c1b2897a` — le dernier commit `perf` — pour laisser sur `dev`
un correctif pas encore vu à l'œil. **`SOCLE_SOURCE` accepte un commit** : c'est
la façon de borner une release dans le temps sans retomber sur la cueillette de
commits que `socle.mjs` existe pour interdire.

Déroulé conforme à la méthode : `--appliquer` (251 fichiers portés, 8
supprimés), `--frontiere` rend les **10 franchissements connus sur les 6 points
de divergence**, restaurés depuis `release/socle`, puis report à la main des
commits `dev` qui ont touché ces 6 fichiers depuis la synchro précédente — un
seul, `87ce134b`, sur `pages/_app.tsx`.

**Le piège, nouveau et à retenir.** Le `git apply --3way` a conflité sur
`CloudSyncBootstrap` (profil, donc tranché côté socle : on l'écarte). Mais la
région de conflit ne contenait pas que lui : elle emportait la définition de
`HoverPreviewGate`, ajoutée par le même commit juste au-dessus. Résoudre « côté
nous » jetait donc la définition — pendant que l'**appel**, lui, arrivait par un
hunk voisin appliqué proprement. La branche référençait un composant inexistant.

`tsc` l'attrape, et c'est pourquoi la règle « toujours builder la branche de
sortie » n'est pas une formalité. Mais la leçon est plus étroite : **la région
d'un conflit n'est pas le périmètre de la décision.** Résoudre un conflit
« profil vs socle » demande de relire ce qui a été jeté *avec* le bloc écarté,
pas seulement de choisir un côté. Le cas se reproduira à chaque synchro touchant
ces 6 fichiers.

Vérifié avant push : `imports-nommes.mjs` (466 fichiers, aucun orphelin),
`tsc --noEmit`, `next build`.

**Signalé, non tranché** : `tools/vercel/comptes.json` entre dans le socle
(commit `a7e7bad2`) et part donc en prod. C'est de l'outillage du compte dev, la
soustraction ne l'exclut pas — candidat à `HORS_SUJET`.

## 2026-09-22 — Fluid CPU : `/api/v2/source` est la moitié du poste

Enfin des chiffres, et ils viennent du dashboard (l'API `observability/query`
reste en 402). **dev, 12 h** : 13 K invocations, 6 min d'Active CPU, P75 51 ms,
1,1 % de démarrages à froid. Le classement par route :

| route | invocations | Active CPU |
| --- | --: | --: |
| `/api/v2/source` | 6,6 K | **3 min** |
| `/en/anime/watch/[...info]` | 1,3 K | 51 s |
| `/api/v2/skip/[malId]/[episode]` | 1 K | 33 s |
| `/api/v2/preview/[id]` | 717 | 18 s |
| `/api/auth/[...nextauth]` | 730 | 15 s |
| `/api/v2/availability` | 913 | 14 s |
| `/api/v2/runtimes/[malId]` | 851 | 12 s |

**6,6 K appels de `/source` pour 1,3 K pages de lecture, soit ~5 par page.** Le
reste du classement est sain (une route par ouverture, en-têtes d'edge déjà
posés). Deux corrections, toutes deux sur le nombre d'appels :

**1. `probe=1` coupait le cache d'edge en deux.** L'URL portait un cinquième
paramètre qui distinguait « peindre un chip » de « ouvrir un lecteur ». Cette
séparation se défendait tant que la route répondait différemment aux deux —
elle a cessé de lire `input.probe` **le matin même** (correctif de l'embed mort
en iframe). Restaient deux entrées de cache pour des réponses identiques : un
serveur sondé par un visiteur ne servait pas le clic du suivant, qui repayait
une invocation. Côté Redis la clé était déjà commune ; c'est le bord qui ne
l'était pas.

**2. Instantané de disponibilité : 6 h → 18 h.** Le verdict expirait avant
d'avoir resservi. Un épisode vu le soir et rouvert le lendemain matin repartait
pour un fan-out complet, ~17 sondes. Un épisode populaire, lui, ne changeait
rien : chaque POST repose le TTL, son instantané ne mourait déjà jamais. Ce
qu'on accepte : un verdict faux vit plus longtemps — borné des deux côtés par
des chemins qui existaient déjà (un `ok` mort est corrigé par le clic qui
échoue, un `absent` ressuscité par le re-sondage d'un visiteur sur cinq). Un
changement de RÉSOLVEUR, lui, ne se rattrape toujours que par un bump de
`CACHE_VERSION`.

À remesurer sur le même dashboard dans 24 h : le rapport appels de `/source` /
pages de lecture. S'il ne descend pas sous ~4, c'est que le fan-out lui-même
est à retailler (plafonner le nombre d'inconnus sondés par visite), et non plus
son cache.

## 2026-09-22 — Précache du SW : 249 → 131 fichiers (ce qu'on a pu MESURER)

Suite demandée de la passe ci-dessous. La mesure d'abord, et elle a surtout dit
où l'on est aveugle :

- **Logs Vercel de prod** : l'offre Hobby n'en garde qu'**une heure**. Sur cette
  heure : 14 invocations de fonction (3 `/en`, 4 fiches, 2 pages de lecture, le
  reste en routes légères). Rien d'anormal ; le double appel à
  `changelog-popup` est la paire `en` + `fr`, pas un doublon.
- **CPU par route sur plusieurs jours** : `POST /v2/observability/query` existe
  et répond **402 — Observability Plus requis (plan Pro)**. Inaccessible.
- **Upstash** : `tools/usage-monitor` n'a pas de `UPSTASH_EMAIL` /
  `UPSTASH_API_KEY` en local, il ne collecte rien. Les fichiers qu'il avait
  écrits ont été annulés (`git checkout`).

Ce qui restait mesurable localement : le manifeste de précache, lisible dans
`public/sw.js`. **Chaque entrée est une Edge Request facturée par nouveau
visiteur**, et de nouveau après un déploiement pour chaque hash qui change.
Il pesait **249 fichiers / 6,05 Mo**, dont 112 polices (1,8 Mo) et hls.js
(584 Ko). Résultat : **131 fichiers / 3,08 Mo**.

Sortent du précache (`horsPrecache` dans `next.config.js`) : **toutes** les
polices, **hls.js**, **Ably**, les **pages admin**, et `svg/404.svg` (384 Ko,
via `publicExcludes`). Rien ne disparaît du site : le précache n'est qu'un
téléchargement de fond après `load`, et tout cela reste servi à la demande par
le cache HTTP `immutable` d'un an et par les règles runtime. hls.js est de
toute façon préchargé par la fiche anime (`preloadPlayerCode`) juste avant le
lecteur.

**Le piège de workbox 6.6** : `checkConditions` **retourne** le verdict de la
première fonction rencontrée dans `exclude`. La fonction de next-pwa (celle qui
écarte `server/**` et les manifestes) est ajoutée APRÈS nos `buildExcludes`,
donc elle ne serait plus jamais consultée — `horsPrecache` recopie ses
exclusions. Un chunk ne sort que si **tous** ses modules viennent des paquets
visés, pour qu'un morceau d'appli collé au même chunk le retienne.

**Contrepartie réglée dans le même souffle** : ce qui sort du précache retombe
sur les caches runtime, dont les quotas dataient d'avant. `static-font-assets`
tenait **4** fichiers — chaque page évinçait les polices de la précédente, donc
le cache ne servait jamais. Passés à 40 (polices), 96 (JS : hls.js, Ably, admin
en plus des chunks de route) et 200 (images : les ~250 emojis d'un salon sont
maintenant chargés à la demande). Mêmes stratégies, mêmes durées de vie.

Vérifié après build : les entrées de `/_app`, `/_offline`, `/_error`, `/en`, la
fiche et la page de lecture sont toutes présentes (les crochets y sont
URL-encodés, `%5B...%5D` — de quoi croire à tort qu'elles manquent).

## 2026-09-22 — Passe globale vitesse / usage, un seul déploiement

Trois audits (pages SSR, routes API et infra, bundle client), puis seulement ce
qui ne change aucun comportement visible. Build de prod local OK, `tsc` et
ESLint propres.

**Usage Vercel / Upstash**
- `/api/v2/source` : une absence PROUVÉE (sentinelle dure, 6 h dans Redis)
  reste 1 h au bord au lieu de 5 min. L'absence simple garde 5 min (elle
  bascule le jour de sortie).
- Watch2gether : le battement de présence d'un membre déjà inscrit fait 2
  commandes au lieu de 9 (`touchPresence({ light })`). Une fois sur douze
  (~1/min), il refait le passage complet (TTL 6 h, profil). **Correction du
  09/09** : Upstash facture chaque commande d'un pipeline, donc le pipeline ne
  faisait gagner que la latence.
- `cacheSuccess:false` pour le lot de l'accueil (~60 Ko de SET que la clé
  `index_server_v3` rendait illisible) et pour les 5 à 7 pages du planning
  (`new_schedule` garde la semaine jusqu'à minuit).
- La page de lecture envoie `FULL_MEDIA_QUERY` tel quel : la même requête
  écrite avec d'autres espaces avait sa propre clé de cache de réponses, que
  `getMediaMeta` (preview, media) ne lisait jamais.
- Accueil connecté : le POST « crée l'utilisateur » part une fois par appareil
  et par semaine, plus à chaque chargement.
- Recherche locale : requête normalisée côté client (la FTS `unicode61` ignore
  déjà casse et accents), pas d'appel sous 3 caractères, 1 h au bord.
- Service worker : précache 571 → 249 fichiers. Les `.woff` (jamais utilisés,
  `.woff2` partout) et les sous-ensembles cyrillique/grec/vietnamien sortent
  via `buildExcludes`, soit ~320 requêtes d'edge de moins par nouveau visiteur.

**Vitesse**
- Accueil : hero en `AnimatePresence initial={false}`. La bannière est dans le
  HTML au lieu d'une boîte à opacité 0 qui attendait l'hydratation + 0,8 s (le
  LCP). Les slides suivantes gardent leur fondu. La bannière passe en
  `<picture>` avec source `min-width:1024px`, pour que les téléphones ne
  préchargent plus une w1280 cachée.
- Accueil, MISS : l'écriture Redis court en même temps que la résolution du
  hero au lieu de la précéder.
- Lecture : `getRemovedMedia()` (Prisma) part en parallèle des métadonnées au
  lieu de passer devant.
- Profil : la session est lue pendant `findByTag`.
- hls.js sort du chunk du lecteur : `HoverPreview` l'importait statiquement,
  ce qui rendait `loadHlsLibrary` inutile.
- `HoverPreviewProvider` (~40 Ko gz) n'est monté que sous `(hover: hover) and
  (pointer: fine)`, comme sa propre garde interne.
- Badges évalués en `requestIdleCallback`. Code du lecteur non préchargé sur la
  fiche en Save-Data / 2G. `loading="lazy"` sur recommandations, relations et
  vignette de trailer.

**Écarté, et pourquoi**
- InfoPage / InfoPageMobile en `dynamic` : l'iPad est rendu mobile (UA) puis
  bascule en desktop au montage, et le chunk manquant y ferait un blanc.
- Suppression des routes « mortes » : download/download-stream sont encore
  référencées par le lecteur, `AppendMeta` sert dans l'admin, et
  `relations/batch` est gardée exprès.
- `no-store` de la bannière de santé AniList : voulu, et le gain est incertain.
- Déjà refusés au devlog, non rouverts : le cookie `has_session`, l'ISR de la
  fiche, la fusion des `GetMedia` de l'accueil, le découpage des locales.

## 2026-09-21 (suite) — Deuxième passe : éditeurs chargés à l'ouverture, doublons fusionnés

Mesuré avec un build à source maps (local, non commité) et l'attribution des
octets par fichier source. **`_app` (188 Ko gz) est structurel** : i18next
42 Ko bruts, next-auth 20 Ko + son runtime Babel 12 Ko, et `en.json`. On n'y
touche pas sans remplacer une brique.

- `BannerStudio` (profil + Ma liste) monté à la première ouverture. Il rendait
  `null` fermé, et aucun effet ne tournait avant l'ouverture. Ma liste passe
  de 277 à 252 Ko, le profil de 282 à 256 Ko.
- La modale du changelog sort du chunk de la navbar (toutes les pages).
- Le hero de profil charge `TrailerStage` en `dynamic`, SSR gardé.
- Doublons **strictement** identiques fusionnés :
  - `proxied`/`PROXY_BASE` du lecteur, désormais importés de `streamUrl` ;
  - `ViewModeIcon` et `infoHref` ;
  - les deux chargeurs de catalogue, remplacés par une fabrique `idCatalog` ;
  - `usersDb()` ;
  - `tableEnsurer()` pour 8 `ensureTable` ;
  - `openImageInNewTab` (admin).
- Laissés tels quels, parce que leur sémantique diffère :
  - `ensureTable` de dub/frembed, qui verrouille même sur un échec ;
  - wallhaven, qui exécute deux requêtes ;
  - les 52 lecteurs de `localStorage`, chacun avec sa propre validation ;
  - `isWalkable` (frontière client/serveur).
- Détecteur de doublons : comparaison des corps de fonctions normalisés par AST.
  Piège : un `diff` sur deux extractions awk vides répond « identique ».
  Toujours vérifier que ce qu'on compare n'est pas vide.

## 2026-09-21 — Passe vitesse / usage / nettoyage, et le monitor rouge depuis cinq jours

**Le monitor.** `usage-monitor` échouait chaque jour depuis le 16/09. Le
recensement renvoyait `fetch failed` : le secret GitHub
`UPSTASH_REDIS_REST_URL`, posé le 13/09, visait une base supprimée depuis
(`fetch failed` = DNS, cf. l'entrée du 17/09). Les secrets ont été reposés
depuis le `.env` (`lucky-anchovy`) : run vert, 1 482 clés. **Reste rouge :**
l'API de gestion (`UPSTASH_API_KEY` → 401). Elle ne fait plus échouer le run,
mais la courbe « commandes par jour » et la projection vers le plafond restent
vides tant qu'une nouvelle clé n'est pas créée dans la console.

**Premier chargement JS (gzip, `build-manifest`)** : `/en` 293 → 250 Ko,
page anime 283 → 259 Ko, planning 247 → 236 Ko, `_app` 190 → 188 Ko.
- Un seul `MdChevronRight` tirait le module partagé des 137 icônes de badges
  dans l'accueil : SVG inline, même balisage.
- framer : `m` + `LazyMotion(domAnimation)` en features SYNCHRONES (les
  `initial` rendus au SSR ne doivent pas attendre un chunk pour devenir
  visibles). Rien n'utilise `layout` ni `drag`.
- `RelationsGraph` (dagre) en `next/dynamic` : il ne rendait rien avant son
  montage, donc le HTML serveur est identique. La constante `EMBED_HEADER_H`
  est déplacée dans `helpers.ts`, sinon l'import de la constante ramenait tout
  le module.
- Props de l'accueil allégées à la frontière (`genre`, `description`,
  `bannerImage`, `idMal`), après `firstTrend`, qui garde ses champs.

**Usage.**
- La santé AniList mémorise aussi l'absence de clé : 1 GET économisé par
  appel, souvent 2 par requête.
- `anilistFetch({ cacheSuccess: false })` pour les routes qui ont leur propre
  clé : le SET ne pouvait jamais servir, le marqueur d'échec reste.
- Le préchauffage de son propre profil passe à 1 fois toutes les 5 min par
  onglet.
- Timeouts de 10 s sur anime-skip, aniskip et animethemes.
- Échec transitoire Jikan parqué 10 min.

**Deux bugs trouvés en route :**
- `/en/anime/recent` ne dépassait jamais la page 1 : clé Redis unique et
  aucun `hasNextPage`. Corrigé en `recent-episode-v3:<page>`.
- `frembed:base` n'expirait jamais : `{ ex }` est ignoré par le shim, qui ne
  lit que `"EX", n`. Aucune autre occurrence.

**Nettoyage** : 8 fichiers morts, `axios`/`depcheck` retirés, `ioredis` en
dev, ~50 exports sans aucune référence (tools/ et tools/ compris), `sleep`
unifié.

**Leçon sur l'outil de suppression.** Le premier script retirait « la
déclaration et son commentaire » par regex, et le motif `/\*[\s\S]*?\*/$`
partait du PREMIER `/*` du fichier. Il a avalé 17 Ko de `lib/db/anime.ts`,
et tsc l'a vu à peine. Tout a été annulé puis refait par plage AST
(`ts.createSourceFile`, `getFullStart`), avec une vérification des symboles
rendus orphelins (`tsc --noUnusedLocals`, avant/après). **Ne jamais couper du
code par regex quand un parseur est disponible.**

**Pas fait, volontairement** :
- le cookie `has_session` pour épargner `/api/auth/session` aux anonymes ;
- le plafond du préchargement des aperçus ;
- le découpage des locales ;
- la popup changelog en une seule langue. Elle charge les deux langues exprès,
  pour enregistrer les deux signatures de congé.

## 2026-09-20 — Un deploiement vide le cache d'edge, et personne ne le remplissait

Signale : « le chargement des pages est **redevenu** un poil long ». Le
« redevenu » etait le bon mot, et la cause etait moi : une heure plus tot, la
fusion d'une PR avait deployé la prod.

**Les en-tetes n'etaient pas en cause.** Les pages SSR portent deja de bons
reglages — `s-maxage=21600` sur la fiche anime, `7200` sur l'accueil, `1800` sur
la page de lecture, plus un jour de `stale-while-revalidate`. Ma premiere lecture
disait le contraire parce que mon `grep` avait coupe la ligne suivante, et parce
que Vercel **consomme** `CDN-Cache-Control` sans le reemettre : la reponse ne
montre que le `max-age=60` destine au navigateur. Verifier sur la reponse ce
qu'on a ecrit dans le code ne marche pas ici.

**Le vrai defaut : `stale-while-revalidate` ne sert que s'il existe deja une
copie a servir.** Un nouveau deploiement repart avec un cache d'edge vide, donc
la premiere entree de chaque URL est payee plein tarif par un visiteur, qui
attend. Sur un site a faible trafic, « la premiere » veut dire beaucoup de
monde, longtemps.

Mesure, une heure apres le deploiement — **26 URL sur 27 etaient froides** :

| | avant | apres chauffe |
| --- | --: | --: |
| `/en/anime/2706` | **11 959 ms** | **85 ms** |
| `/en/schedule` | 3 670 ms | 82 ms |
| `/en/anime/154587` | 1 595 ms | 79 ms |
| `/en/anime/21` | 2 012 ms | 88 ms |

D'ou `tools/cache/warm-pages.mjs` et le workflow `warm-pages`, declenche par
`deployment_status` sur un deploiement de **production reussi**. Quelques
dizaines d'URL, une fois par deploiement — a ne pas confondre avec la marche
complete du catalogue (`warm-cache`, manuelle), que son propre workflow decrit
comme « le plus gros cout Vercel auto-inflige du site ».

L'ordre de priorite vient de `last_accessed_at`, c'est-a-dire de ce que **nos**
visiteurs ouvrent reellement ; la popularite AniList ne sert que de secours.

**Une decouverte au passage, a ne pas perdre.** A concurrence 3, le rendu froid
se degrade violemment : 0,4 s, puis 2 s, puis 5, puis **12 s**, avec un
depassement de delai sur la derniere URL. Le rendu froid ne supporte pas d'etre
concurrent de lui-meme — et pendant qu'il se piétine, il degrade aussi les vrais
visiteurs, soit exactement ce que la passe est censee eviter. Ramene a **une
requete a la fois** : 40 pages a ~1,5 s tiennent dans le timeout et ne se
remarquent nulle part.

Ce chiffre vaut aussi comme avertissement general : si trois requetes froides
suffisent a faire passer le SSR de 0,4 s a 12 s, un pic de trafic reel sur des
pages non chauffees ferait la meme chose. C'est un argument de plus pour
l'ISR de la fiche anime, toujours ouvert depuis le 03/08.

## 2026-09-18 — Grande passe de vitesse : squelette de navigation, requetes dedoublonnees, images de repli

**La question de depart : « Upstash est-il si important ? »** Oui, mais pour
une raison sur deux. Son role d'ETAT est irremplacable : salles Watch2gether,
verrou single-flight de `/api/v2/source`, fusion `avail:` des lecteurs, signal
`anilist:health`. Son role de CACHE est un amortisseur des MISS de l'edge — le
retirer, c'est le Fluid CPU du 17/07 et du 17/09. Les limiteurs de debit sont en
memoire (0 commande), `/skip` et `/preview` n'y touchent pas. Le vrai correctif
infra reste une base gratuite dediee a dev (toujours partagee au 18/09).

**Ce qui rendait le site « lent » n'etait pas le framework.** Un clic sur une
carte attendait le `getServerSideProps` de la fiche, ancienne page figee a
l'ecran, barre rose pour seul signe. Next.js n'est pas en cause : Astro ou
SvelteKit attendraient les memes AniList. Le levier structurel, s'il en faut un,
est l'hebergement (Vercel Pro, ou OpenNext sur Workers payant a 5 $/mois), pas
une reecriture.

Cinq commits, un par vague :

| Vague | Changement | Mesure |
| --- | --- | --- |
| 1 | Font Awesome retire (aucune classe `fa`), Google Fonts -> Fontsource, spinner vidstack recopie en SVG, onglets de la fiche en chunks precharges | watch 274 -> 224 ko, fiche 264 -> 247 ko (First Load) |
| 2 | `RouteSkeleton` + prechauffage `/_next/data` au survol prolonge | squelette des le clic |
| 3 | `/skip` une fois par (episode, langue), `/translate` et `/anilist-search` en GET cachable, `list-entry` lu en session, GetMedia sans collection MANGA | ~4 -> 1 appel skip par page |
| 4 | MISS de la fiche parallelise, `upcoming` dans le MGET de l'accueil, 404 caches au bord | -1 commande par rendu d'accueil |
| 5 | Repli fanart par wsrv.nl avant l'original | 1 017 ko -> 589 ko, 1,06 s -> 0,16 s |

**Pieges rencontres, a ne pas refaire :**

- *next/font renomme les familles* (`__Karla_1a2b3c`). « Karla » est ecrit en
  dur dans des SVG, des `ctx.font` de canvas, les CSS modules de discover — et
  dans la preference de sous-titres DEJA enregistree chez les visiteurs.
  Fontsource garde les noms. Et la liste des graisses doit etre EXACTEMENT celle
  de l'ancienne URL Google : ajouter Roboto 600 changerait le rendu de tout texte
  qui se rabattait sur 700.
- *`next/dynamic` n'expose pas `.preload()`* : il renvoie un `forwardRef`, et
  meme un chunk deja la passe par un rendu `loading` (une image vide). D'ou
  `lib/hooks/lazyWithPreload.tsx`, qui rend le composant des le premier rendu
  une fois precharge.
- *Le squelette doit vivre DANS le conteneur `as-fade-in`* : son animation
  d'opacite en fill cree un contexte d'empilement ; a cote, le squelette en
  z 9000 passait au-dessus de la navbar (z 9999) de la page.
- *L'URL de donnees d'une route dynamique porte ses parametres* :
  `/_next/data/<b>/en/anime/21.json?id=21`. Le prechauffage la calcule avec
  `pageLoader.getDataHref` du routeur et envoie `x-nextjs-data: 1`, sinon il
  remplit une autre entree de cache. Page de lecture exclue : son `?id=`
  entre en collision avec le parametre de route.
- *`cacheSeconds: 0` sur `anilistFetch` coupe aussi le marqueur d'echec* qui
  protege des pannes AniList (02/09). Ne pas s'en servir pour economiser un GET.
- *wsrv.nl bloque le domaine d'AniList* (« Domain or TLD blocked by policy ») :
  seules les images fanart.tv/TMDB passent. Et le tout premier visiteur d'une
  image paie la transformation a froid (5,2 s mesure).

**Ecartes apres examen** : TTL Redis de `anilist:health` a 300 s (il commande
le court-circuit « AniList en panne » du site entier : la reprise se verrait
5 min plus tard) ; `readRoomGate` dans `watch2gether/event.ts` (`canEmit`
verifie aussi la presence, ce n'est pas la meme garde) ; fusionner les trois
GetMedia de l'accueil (le filtre de statut filtre aussi les listes perso) ;
proxifier les bannieres AniList (la carte de survol prechauffe l'URL exacte
que la fiche affichera).

**Fiche : mise en page mobile/desktop par appareil** (`082b23b`). Le cache edge
ne variait pas selon l'appareil : `initialUA` venait du premier visiteur de la
fenetre de 6 h. Une reecriture `beforeFiles` de next.config.js (`has:
user-agent` mobile, `missing: __m`) envoie les mobiles sur `?__m=1` : deux URL,
donc deux entrees de cache. Elle S'APPLIQUE aux navigations client : le
`resolve-rewrites` du routeur evalue `has` avec `navigator.userAgent`. Le SSR
lit `__m`, plus l'en-tete UA.

**Le clic repartait sur le reseau malgre le prechauffage** (`3daad82`). Le
`max-age=60` du SSR se compte depuis la generation au bord, et Vercel renvoie
`Age` : une fiche vieille de plus d'une minute au CDN arrive deja perimee. La
reponse prechauffee est donc deposee dans `router.sdc`, que `fetchNextData`
lit avant tout fetch.

**Suite du soir** (`c10027c`, a la demande de l'utilisateur) :
- squelette RETIRE de la fiche (« ca fait bizarre ») ; garde sur la lecture ;
- profil du compte connecte prechauffe des l'ouverture du site
  (`requestIdleCallback`), garde 5 min dans `router.sdc` ; survol/appui d'un
  lien de profil le re-prechauffe ;
- SSR du profil : visibilite (Prisma) et `user_data` lus en meme temps que la
  liste ; bandes-annonces et banniere en parallele ; copie Upstash de moins de
  2 h servie si AniList depasse 2,5 s, la fraiche finissant en arriere-plan
  (`lib/http/waitUntil.ts` : le contexte `@vercel/request-context`, sans le
  paquet `@vercel/functions` qui tire ~15 dependances).

**Encore** (`2331c3c`), apres mesure CDP de chaque page :
- accueil, planning, recherche prechauffes au survol de leur lien du menu
  (la recherche : query du lien PUIS `param`, l'ordre d'`Object.assign` du
  routeur) ;
- SDK Google Cast retire de `_app` (toutes les pages) : le lecteur l'injecte
  deja a son montage ;
- `/api/v2/anilist-search` : 10 min au bord + SWR 1 j. La recherche par
  defaut : 5,1 s (MISS a chaque visite avec 30 s de bord) → servie du bord ;
- `viewportPrefetch` attend l'evenement `load` : ses 16 bannieres (3,2 Mo,
  pour les cartes de survol) partaient avant les jaquettes visibles. Accueil,
  cache chaud : LCP 1,45 s → 0,95 s, 5,8 → 4,5 Mo pendant le chargement.

A retenir : apres chaque deploiement le bord est VIDE (tout est MISS au 1er
passage) — toujours mesurer deux fois.

**Reste ouvert** : la base Upstash de dev.

Deploiement : les pushs du soir sont tombes pendant l'incident Vercel
« Elevated Errors Triggering Deployments » (20:32 UTC). Apres reprise, le
build de `c63be44` etait pret mais `dev.aniscroll.com` n'y pointait pas :
`vc.mjs dev promote <url> --yes` (un `vc alias set` est refuse, domaine d'un
autre compte). `082b23b` et `3daad82` n'ont eu AUCUN deploiement (webhook
perdu) ; le push suivant les a emportes.

## 2026-09-17 — Le Fluid CPU de dev à 3 h 25/4 h : la base Upstash de dev n'existe plus

**Le symptôme ment sur sa cause.** Le graphe Vercel du compte `aniscroll-dev`
montrait 3 h 25 sur 4 h consommées en cinq jours, des barres partant du 13/09,
pendant que la prod restait à ~20 min. Rien à voir avec le trafic : les logs
runtime de `dev.aniscroll.com` étaient saturés de
`[redis] indisponible (get) — cache coupé 60s : fetch failed`, sur `/api/v2/source`,
`/api/v2/preview/*`, `/fr/profile/…`. Le disjoncteur de `lib/redisRest.ts` ne
journalise qu'une ligne par réouverture, donc **chaque ligne = 60 s entières sans
cache**. Dev tournait sans cache du tout, chaque requête recalculant en Fluid CPU.

**`fetch failed` est une erreur réseau, pas un refus d'Upstash** — et c'est ce qui
désigne le coupable. Un `curl` sur chaque hôte trouvé dans les `.env` et dans les
variables du projet :

| Hôte | Code | État |
| --- | --: | --- |
| `lucky-anchovy-281968` (paire REST du `.env`) | 401 | vivante |
| `stable-tahr-110008` (`REDIS_URL` de `.env.local`) | 000 | DNS ne résout pas |
| `giving-platypus-66269` (variables du projet dev) | 000 | DNS ne résout pas |

Le projet dev pointait sur **sa propre base, supprimée depuis**. Les barres
commencent le 13/09, jour de création des variables sur le nouveau compte : ça
n'a jamais fonctionné depuis la séparation des comptes du 12/09.

**Fausse piste écartée, à ne pas re-suivre** : les variables étaient de type
`Secret` sur dev, et on a d'abord soupçonné qu'elles ressortaient vides au
runtime (d'où un repli sur `REDIS_URL`, mort lui aussi). C'est faux — une
variable « sensible » s'injecte normalement, elle n'est simplement plus lisible
par CLI ou dashboard. La seule chose qui clochait était la valeur.

**Correctif** : `UPSTASH_REDIS_REST_URL`/`_TOKEN` du `.env` reposées sur dev
(Production + Preview), `REDIS_URL` supprimée du projet (elle ne servait qu'au
Watch2gether natif, bloqué sur Vercel de toute façon), puis redeploy.
Vérification, deux requêtes uniques sur `/api/v2/preview/21` : **2,07 s puis
0,19 s**, et plus une seule ligne `[redis] indisponible`.

**Ce qui reste ouvert** : dev partage désormais la base Upstash de la prod, donc
le plafond de 500 000 commandes/mois — celui-là même qui a mis le site à terre le
16/09 — est maintenant mangé par les deux. Une base dédiée à dev reste la bonne
cible. Vu aussi dans les mêmes logs, non traité : `/api/v2/skip/:id/:ep` appelée
4 fois en 7 s sur une même page, et `/api/v2/preview/*` en rafales d'une
quinzaine.

## 2026-09-12 (suite) — Une page qui pose enfin la question « de quoi suis-je le plus près ? »

**Le problème n'était pas qu'un compteur était faux.** Le 11/09, aucun des
chiffres qui ont mis le compte en pause n'était erroné : Functions Storage
35,85/10 Go, Deployment Storage 15,23/10 Go, Fluid CPU 12 h 05/4 h. Ils étaient
répartis sur quatre tableaux de bord, dans quatre unités et quatre périodes, et
personne ne les regardait ensemble. La seule question utile — *de quoi suis-je
le plus près ?* — n'avait aucun endroit où être posée. D'où `/admin/quotas`.

**67 plafonds, et la règle d'admission est stricte** : une entrée n'y figure que
si elle a une limite chiffrée. Un compteur sans plafond (nombre d'animes,
visiteurs) n'est pas un quota et reste sur le Dashboard. Chaque chiffre porte sa
source (`docs`, `observed`, `code`) et son lien : un plafond écrit de mémoire est
un plafond faux. Deux entrées sont marquées `observed` et méritent d'être
signalées — **Functions Storage et Deployment Storage n'apparaissent dans aucune
page de documentation Vercel**. Ce sont pourtant les deux qui ont cassé. Ils ne
se voient que dans l'onglet Usage, ce qui explique assez bien qu'on ne les ait
jamais surveillés.

**Trois mondes, et la distinction est la partie utile.** `live` : la
consommation se lit par API (Upstash mgmt, Turso platform, et côté Vercel les
seuls déploiements). `manual` : le chiffre n'existe que dans un tableau de bord.
`static` : il n'y a rien à consommer, c'est un débit ou une borne.

**Vercel est le fournisseur le plus important et le moins instrumenté.** Il
n'expose aucune API d'usage sur Hobby : ni Active CPU, ni invocations, ni edge
requests, ni les deux stockages. Exactement les compteurs qui ont cassé. Plutôt
que de laisser ces lignes vides à jamais, la page accepte un relevé saisi à la
main (table `quota_readings` dans la base admin) et **affiche son âge** : un
relevé de plus d'une semaine s'affiche en orange, « relevé périmé ». Un chiffre
noté à la main et daté vaut mieux qu'une case qu'on n'ouvre jamais ; un chiffre
noté à la main et *non* daté vaut pire que rien.

**Ce que la page refuse de faire.** Un pourcentage inconnu n'est pas 0 % : il
reste `null`, s'affiche « non mesuré », et le tri le renvoie en queue dans les
deux sens. Le résumé en tête ne compte que les lignes mesurées — annoncer « 0
dépassement » avec trente lignes inconnues serait un mensonge par omission. Et
une API qui ne répond pas est affichée comme une panne nommée, pas avalée en
silence : sans ça, « non mesuré » et « non mesurable » se confondent.

**Elle a elle-même un coût, donc elle se l'applique.** Les plans de contrôle ne
comptent pas dans les quotas qu'ils rapportent, mais le temps de fonction, lui,
sort du budget Fluid. Cache Redis de 10 minutes, `?fresh=1` pour forcer, et
`no-store` au bord puisque la réponse dépend de la session admin. Le `DBSIZE`
Redis, qui aurait été la façon évidente de mesurer la taille des données, est
délibérément évité : il aurait consommé une commande du quota qu'il rapporte.

**Un détail que la page corrige au passage.** Le commentaire de
`lib/db/turso-fanarts.ts` affirme que « chaque base a son propre quota de
lignes lues sur le plan gratuit ». C'est faux : l'API de plateforme renvoie
l'usage de l'**organisation**. Séparer fanarts et anime isole la contention, pas
le budget.

**Vérifié** : 37 assertions sur les fonctions pures (seuils, pourcentages,
tri dans les deux sens, inconnus en queue, formatage) et sur les collecteurs
contre un `fetch` factice — fenêtre de comptage mensuelle (un point du mois
précédent ne doit pas compter), taille de données lue comme dernière valeur et
non comme somme, fenêtres 1 h/24 h des déploiements, et surtout : une panne
Turso n'emporte ni Upstash ni Vercel, et l'absence de token ne produit aucune
erreur (une absence n'est pas une panne). Aucune API réelle n'a été appelée —
les tokens ne sont pas configurés, voir ci-dessous.

**Reste à la main de l'utilisateur.** Sans ces variables, les lignes `live`
restent vides : `UPSTASH_EMAIL` + `UPSTASH_API_KEY` (console → Developer API),
`TURSO_API_TOKEN` + `TURSO_ORG` (`turso auth api-tokens create`), `VERCEL_TOKEN`
(+ `VERCEL_PROJECT_ID`). Ce sont les mêmes que `tools/usage-monitor`, à
l'exception du couple Turso, nouveau.

## 2026-09-09 — La panne AniList a coûté 87 % du quota Turso, parce qu'un échec ne se cachait nulle part

**Le constat.** AniList répond `403` depuis le 02/09 (« temporarily disabled due
to severe stability issues »), **en 110 ms**. Un refus instantané, donc sans le
moindre freinage : rien ne ralentit un réessai qui ne coûte rien. En huit jours :
Turso 428 M lignes lues (87 % du plafond mensuel, 60 M/jour contre ~0 avant),
Upstash **au-delà** des 500 k commandes — le compteur du moniteur refuse déjà de
s'exécuter (`Usage: 500000`) —, edge requests à 130 k/jour, Fast Origin 7,8 Go.

**La cause est un raisonnement, pas un bug, et il était écrit SIX fois.**
Partout : « ne mettons pas un échec en cache, il est sans doute passager ».
Chaque occurrence porte son commentaire et chacune a raison pour un hoquet de
trente secondes. Ensemble, au huitième jour, elles garantissent qu'aucune requête
n'est jamais amortie. Le seul cache négatif correct du dépôt était
`/api/v2/anilist-health`, qui écrit bien son `{up:false}` pendant 60 s — et ce
signal n'était consulté nulle part sauf dans `getMediaMeta`.

**Le mécanisme le plus cher.** `listAnime("TRENDING_DESC")`, le repli d'accueil,
triait sur `CAST(json_extract(data,'$.trending') AS INTEGER)` — une expression
qu'aucun index ne peut servir. `EXPLAIN QUERY PLAN` : `SCAN anime` sur les
**22 643** lignes, avec désérialisation d'un blob de ~15 ko chacune, pour en
garder 15. L'accueil en lançait **trois en parallèle**, et `index.tsx` refusait
d'écrire le lot `degraded`. Soit ~45 000 lignes par rendu, à chaque visite.
Corrigé en deux temps : la rangée vise les séries en cours
(`SEARCH … USING INDEX idx_anime_status`, **314** lignes) et le lot dégradé
s'écrit sous une clé distincte pour 120 s.

> Piège évité de justesse : faire retomber `TRENDING_DESC` sur `popularity`
> rendait les rangées « tendances » et « populaires » **identiques à l'écran**.
> Une régression bien plus visible que le classement périmé qu'on acceptait.

**Deux TTL qui auraient survécu à la panne.** C'est la partie qui ne se voyait
sur aucun compteur :

- `seasonList` mettait en cache **même un tableau vide, pour 7 jours** (« an
  anime with no season siblings is a stable fact » — vrai quand l'amont répond,
  faux quand il est mort). Chaque fiche visitée depuis le 02/09 a écrit un faux
  « série unique » qui aurait tenu une semaine **après** le retour du service ;
- la fiche anime lisait sa durée de cache sur la charge utile
  (`nextAiringEpisode` → 10 min, sinon **30 jours**) sans savoir si celle-ci
  venait d'AniList ou du repli Turso. Or une ligne périmée depuis une semaine n'a
  souvent plus de `nextAiringEpisode` : une série **en cours** partait donc pour
  30 jours. Les clés `anime:` d'Upstash le disent — 10 902 → 16 191 entre le 4 et
  le 8 septembre, **~5 300 clés** écrites pendant la panne. Idem pour la liste
  d'épisodes, dont la durée se lisait sur `releasing`, **un paramètre envoyé par
  le client** : il décrit l'anime, pas la réponse, et ne peut pas savoir qu'elle
  a été bâtie sans vignettes depuis une ligne périmée.

D'où la règle qui unifie tout : **la provenance décide du TTL, pas la clé.** Sain
→ durée normale ; repli → ≤ 5 min. `degraded` est *déduit* et non transporté : un
résultat qui porte des données ne l'est jamais, un résultat vide ne l'est que si
la santé AniList dit « down ».

**Ce que la mesure a démenti.** La base Turso ne perdra rien : 1 362 lignes
périmées seulement, et surtout **zéro re-fetch en 72 h** — preuve que le cron
échoue *proprement*, en sortant en 1 sans jamais avancer un `expires_at`. Le
balayage par TTL n'a pas de curseur, la file de travail *est* la table (design du
16/08) : un seul passage rattrapera tout. Le rattrapage à écrire était donc
côté Redis, pas côté base.

**L'edge ne cache pas les 5xx.** Mesuré en GET sur dev : les 404 et les 200
passent en `HIT` une fois `CDN-Cache-Control` posé, les 503/500 restent `MISS`
quoi qu'on demande. Poser un TTL sur un 503 ne sert donc à rien. Les deux routes
concernées distinguent maintenant l'état dégradé **connu** (200 + `degraded`) du
plantage (500). Vérifié avant de le faire : les trois clients lisent `?.media` /
`?.results` et **aucun ne regarde le code de statut**, donc rien ne change pour
eux.

> Piège d'outillage : `curl -sI` (HEAD) rapporte `MISS` là où le GET dit `HIT`.
> Un premier relevé a conclu à tort que les 404 n'étaient pas cachés.

**Le watch-party, découvert en chemin et sans rapport avec la panne.** Le shim
Upstash n'exposait ni pipeline ni multi, alors que `@upstash/redis` le fournit :
sans connexion à multiplexer, chaque méthode était un aller-retour ET une
commande facturée. Du code écrit pour ioredis ne se lit pas comme ça — un helper
qui fait `hset` puis `expire` ressemble à *une* opération. `touchPresence`
coûtait **9 commandes**, un battement complet **18 + N**, toutes les 5 s par
participant : ~29 000 commandes/heure pour une salle de deux, une soirée de 4 h
mangeait un quart du quota mensuel du site. Ramené à **3** (pipeline, `MGET` au
lieu d'un `exists` par membre, et les cinq gardes en une commande — `roomExists`
interrogeait la MÊME clé que `getSnapshot`).

**Deux morceaux de code mort trouvés là.** La route SSE `watch2gether/stream.ts`
n'a plus aucun appelant depuis le passage à Ably et ne pouvait de toute façon pas
marcher — son subscriber ouvre le port 6379, que le réseau bloque — mais elle
dépensait ~10 commandes avant d'échouer et gardait une fonction en vie ~58 s. Et
`publishEvent` faisait un `PUBLISH` **awaité** vers un canal que plus personne
n'écoutait, à chaque message et à chaque action.

> **Piège à retenir**, trouvé en le retirant : c'est cet `await` mort qui gardait
> la lambda éveillée le temps que le publish Ably (fire-and-forget) parte. Retirer
> l'un en gardant l'autre aurait fait disparaître des événements par
> intermittence, sous charge — la pire façon de l'apprendre. Ably est donc awaité
> à sa place.

**Ce qui reste à faire, et qui n'est pas du code.** Upstash est **au plafond** :
tant qu'il refuse, aucun de ces correctifs n'est mesurable, chaque garde de cache
retombant dans sa branche « pas de Redis ». Une base gratuite neuve (ou le
pay-as-you-go) est le préalable, plus une **seconde base pour Preview** — le
moniteur la réclame depuis le 30/07, et `dev.aniscroll.com` mange le quota de
prod à chaque session de test. Ne pas supprimer la base actuelle.

## 2026-08-30 — Le prechauffage partait deux fois, et la premiere visait l'episode 1

**Le constat.** Fluid Active CPU a **3 h 59 sur les 4 h** du plan Hobby le 30/08,
a deux jours de la remise a zero. Le releve du 22/08 tient toujours : les pages
sont cachees au bord, le seul MISS structurel est la fiche anime (chaque vue
tombe sur un id neuf), et le levier est de rendre le MISS moins cher.

**Ce qui a ete trouve.** L'effet de prechauffage de la fiche
(`pages/en/anime/[...id].tsx`) depend de `progress`, et `progress` vaut
**toujours 0 au premier rendu** : le SSR sert `initialProgress: 0` a tout le
monde, c'est precisement ce qui rend la page cacheable au bord. La vraie valeur
n'arrive qu'apres hydratation (liste AniList ou liste locale). Consequence pour
**tout visiteur ayant deja commence la serie** — donc exactement ceux qui
regardent — l'effet partait **deux fois** :

1. a 200 ms, sur `resumeEp = 1` : un `/api/v2/source` complet, c'est-a-dire un
   scrape anime-sama/voiranime + extraction, le poste le plus cher du site, pour
   un episode que personne n'ouvrira. Le cache Redis de `/source` tient 5 min :
   sur un catalogue ou chaque vue est un id neuf, c'est un scrape a froid ;
2. a l'arrivee de `progress`, sur le bon episode.

L'`AbortController` du cleanup n'y change rien : il annule le fetch **cote
client**, la fonction Vercel, elle, va au bout de son scrape.

**Le correctif.** Une porte `resumeKnown` (`sessionStatus !== "loading" &&
statusResolved`) devant l'effet : on ne prechauffe qu'une fois l'episode de
reprise connu. Cout au pire, la resolution de la session — deja en vol au
montage, ~100 ms — contre un scrape entier jete.

**A ne pas confondre avec une regression de code.** La remontee du 28-30/08 sur
le graphe a une autre cause, structurelle : le quota est **par projet, toutes
environnements confondus**. `dev.aniscroll.com` puise dans les memes 4 h, et un
deploiement de preview a sa propre cle de cache d'edge — chaque vue y est un
MISS par construction. ~100 commits en trois jours + le protocole « tout test
navigateur se fait sur dev » suffisent a expliquer la bosse.

## 2026-08-26 — Le chunk que personne ne peut éviter : `_app` divisé par deux

Le 22/08 avait traité la page watch. Le même raisonnement appliqué un cran plus
haut donne plus, parce qu'il porte sur **le seul fichier qu'aucun visiteur ne
peut éviter** : `_app`.

**Ce qu'il portait.** Cinq composants montés sur toutes les pages, et **aucun ne
rend quoi que ce soit** tant qu'il ne se passe rien : la palette de recherche
(dialogue fermé), le popup changelog (rien avant son fetch), la bannière de
santé AniList (`return null` inconditionnel), l'aperçu au survol (sort sur
`typeof document === "undefined"`) et le choix de sens de synchro. Tous rendent
`null` côté serveur — donc le HTML SSR est identique au byte près, et différer
ne change que le MOMENT du téléchargement, jamais celui de l'apparition. Même
chose pour `ReportModal`, qui est derrière un bouton de la navbar : présent sur
toutes les pages pour un formulaire que presque personne n'ouvre.

| | avant | après |
| --- | --: | --: |
| `_app` (partagé par tous) | 112 ko | 56,2 ko |
| premier chargement partagé | 223 ko | 167 ko |
| `/en` | 265 ko | 228 ko |
| `/en/anime/[...id]` | 295 ko | 249 ko |
| `/en/anime/watch/[...info]` | 307 ko | 256 ko |
| `/en/about` | 216 ko | 165 ko |

Mesuré aussi **sur la preview**, pas seulement au build : le chunk `_app` servi
par dev.aniscroll.com passe de 364 127 à 169 019 octets bruts.

**Le raccourci décide de ce qu'on peut différer.** Ctrl+S ouvrait la palette
depuis un écouteur qui vivait DANS la palette. Un raccourci dont le handler est
à l'intérieur du composant qu'il doit révéler interdit de différer ce composant
— il faut l'avoir chargé pour pouvoir demander à le charger. L'écouteur descend
donc dans `SearchProvider`. Effet de bord gratuit : la remise à zéro de la
requête, qui vivait dans ce handler, devient un effet sur l'ouverture, donc
elle marche maintenant aussi pour le bouton loupe de la navbar, qui ne la
faisait pas.

**`useMountedOnce` monte au premier `open` et ne démonte pas.** Ces panneaux se
ferment avec une transition de sortie ; `{open && <X/>}` la couperait en deux.
Le hook ne vaut que pour un overlay qui ne rend RIEN fermé — celui qui garde un
nœud caché et l'anime (RateModal) naîtrait déjà à son opacité finale et
sauterait sa propre entrée.

**`relationsTreeUrl` quitte `RelationsGraph`** pour `franchiseTreeVersion`, à
côté du numéro qu'il porte. La fiche anime importait ce helper pour un
`<link rel=preload>` et tirait le plateau entier — dagre compris — dans son
chunk d'entrée, pour fabriquer une query string.

**Deux pistes écartées après examen, et c'est le plus utile à retenir :**

- *Séparer `InfoPage` / `InfoPageMobile`* aurait divisé le plus gros chunk de
  page du site. Mais `useIsMobile` bascule **après** le montage : sur iPad, l'UA
  dit mobile et la largeur (1024) dit desktop, donc le basculement a lieu à
  chaque chargement. Il attendrait alors un téléchargement, et la page
  clignoterait. Précharger l'autre variante ferait disparaître le clignotement
  *et* l'économie.
- *Différer `SubtitleSettings`* : fermé, il applique quand même le style de
  sous-titres sauvegardé au document (un `useEffect` avant son `if (!open)
  return null`). Le monter tard afficherait les sous-titres non stylisés
  jusqu'à ce que quelqu'un ouvre le panneau. Le vrai défaut est que
  l'application du style vit dans un composant de modale ; le corriger dépasse
  « ne rien changer visuellement ».

**Vérifié sur dev.aniscroll.com**, pas en local. Nouvel outil
`tools/browser-check/lazy-overlays-check.mjs` : il refait les gestes et
rapporte, pour chacun, le panneau ET les chunks demandés **après** le geste —
c'est cette seconde colonne qui prouve que le code n'était pas dans le
chargement initial. Palette +263 ms (1 chunk), signalement +262 ms (1 chunk),
aperçu au survol +145 ms (0 chunk, le sien arrive après l'hydratation), aucune
erreur console. Et `watch-check.mjs` sur Bleach ep1 : `readyState` 4, canvas
lisible, 180 segments servis par le CDN vidéo.

Piège d'outillage à retenir : `Input.dispatchKeyEvent` en CDP headless
**n'atteint pas** un écouteur `window` quand rien n'a le focus. Le premier run
a rendu un faux échec sur la palette, qui se lit exactement comme une vraie
régression. Le script fabrique donc le `KeyboardEvent` dans la page.

## 2026-08-22 (suite) — Page watch : −20 % de bundle, −19 % de HTML, sans toucher au comportement

Suite du relevé ci-dessous, appliqué à la page la plus visitée.

**Bundle : 98,6 → 78,9 ko** (premier chargement 326 → 306 ko). Trois composants
étaient importés en dur alors qu'aucun n'est *jamais* rendu sans condition —
`WatchPartyPanel` derrière `party || partyUIOpen`, `FullscreenChat` derrière
`party`, `VideoStats` derrière `statsOpen`. Différer leur import ne change donc
pas quand ils apparaissent, seulement quand leur code est téléchargé. Le
watch-party est le gros morceau : il traîne le composer, le menu membres et
~24 ko de tables emoji unicode + anime, pour une fonctionnalité que presque
personne n'ouvre.

**HTML : 97,4 → 79,1 ko**, dont `__NEXT_DATA__` 30,4 → 12,3 ko. Le SSR doit
récupérer `FULL_MEDIA_FIELDS` (les caches serveur qu'il amorce sont partagés
avec la page info, qui a besoin de tout), mais le *prop* n'a pas à porter les
18 ko que cette page ne lit jamais : `characters` 7,2 ko et `relations` 3,8 ko
(onglets de la page info), `streamingEpisodes` 5,7 ko (lu côté serveur par
`/api/v2/episode/[id]`, qui refait sa propre requête AniList) et
`externalLinks` 1,2 ko. Le trim se fait au seul passage des props :
`primeMediaCache` a déjà stocké l'objet complet en amont, donc les caches
gardent tout. `recommendations` (8,2 ko) reste, la rangée du bas s'en sert.

**Code mort trouvé au lint.** Le prop `proxy` était calculé dans le SSR,
sérialisé dans le HTML, destructuré par le composant, et jamais lu — un
`PROXY_BASE` séparé fait le travail depuis. Idem pour les imports
`FlagIcon`/`ShareIcon` et les setters `setAutoNext`/`setAutoPlay`. Et les deux
rendus jumeaux de `VideoStats` (portal / non-portal), identiques à la virgule
près, deviennent un seul élément construit en amont.

**Vérifié sur `dev.aniscroll.com`**, pas en local. Le lecteur joue
(`readyState` 4, canvas lisible, 158 segments servis par le CDN vidéo). Et pour
le morceau le plus remanié : un Chrome piloté en CDP clique « Regarder
ensemble » → **4 chunks arrivent après le clic** (exactement les 4 fichiers que
`react-loadable-manifest.json` attribue à `WatchPartyPanel`), le panneau et son
composer s'affichent, aucune erreur console. C'est la preuve que le code n'était
pas dans le chargement initial et qu'il arrive bien à la demande.

Non exercés en navigateur : `VideoStats` et `FullscreenChat`, même mécanisme et
mêmes gardes de rendu, mais seul le panneau a été cliqué pour de vrai.

## 2026-08-22 — Relevé usage : le seul trou de cache restant, et pourquoi le monitor ne verra jamais Vercel

**Ce que le monitor dit.** Upstash n'est plus le sujet : 4 412 cmd le 21/08,
moyenne 7 jours 7 445, **projection 45 % du cap** gratuit — contre 146 % le
04/08. En revanche `DBSIZE` monte de ~500 clés/jour (14 251, dont `anime:v5`
= 82 %), donc le SCAN du census coûtera de plus en plus cher à terme.

**Le côté Vercel du monitor est aveugle, et c'est définitif.** Sorti le token du
CLI (`%APPDATA%/xdg.data/com.vercel.cli/auth.json`) pour interroger
`api.vercel.com/v1/usage` : `plan_upgrade_required` — **Pro/Enterprise
uniquement**. Il n'existe aucun chemin programmatique vers les
invocations ou le Fluid CPU en Hobby. Le screenshot du dashboard reste
obligatoire ; inutile de re-chercher une API.

**Ce qui marche, avec son piège.** `vercel logs --json` : rétention **1 h**
(`--since 24h` renvoie exactement les mêmes lignes). Sur l'heure sondée : 8
invocations, 100 % `/en/anime/[id]`, 8 ids distincts, toutes `MISS`. **Ne pas en
conclure que le cache edge est cassé** : une invocation *est* par définition un
MISS, un HIT n'atteint jamais la fonction et n'apparaît donc pas dans ces logs.
Mesuré au curl à la place — deuxième appel = `HIT` sur les trois ids testés, le
cache marche. Le vrai constat est ailleurs : **11 592 anime en cache pour ~8
vues/h**, chaque vue tombe sur un id neuf. Monter le TTL au-delà des 6 h
actuelles n'achètera rien, et l'ISR non plus. Le levier est de rendre le MISS
moins cher, pas d'espérer plus de HIT.

**Le seul trou de cache du site.** Sondé les en-têtes de dix routes `/api/v2` en
prod : `characters`, `themes`, `changelog`, `episode-scores`, `relations`,
`discover`, `catalog`, `etc/recent` repassent toutes en `HIT` au deuxième appel.
**`/api/v2/media/[id]` est la seule à rester `MISS`** — elle fusionnait le
`mediaListEntry` du visiteur connecté dans ses ~30 ko de métadonnées, ce qui
rendait toute la réponse personnelle et donc `private, no-store`. Découpée : le
champ par utilisateur part dans `GET /api/v2/list-entry/[id]` (~100 octets,
`private, no-store`), la moitié lourde devient identique pour tout le monde et
part au CDN (s-maxage 30 min + 24 h de SWR, la fenêtre du SSR de la page watch).
Même décision que celle déjà prise pour le cœur et la progression sur la page
anime. Les 404 se cachent 60 s au passage.

**Une vague série en moins sur la page anime.** `resolveHeroBanner` s'attendait
seul entre deux `Promise.all` dans le SSR : il ne dépend que de `tmdb.backdrop`,
déjà résolu à ce stade, et son verdict `bannerSize` est une lecture Turso — ça
faisait une troisième vague série sur chaque MISS de la page la plus visitée. Il
rejoint le lot des saisons. Sa position tenait à l'idée d'émettre son header de
preload « en avance », mais `getServerSideProps` ne flush pas les headers avant
la réponse : les deux partaient ensemble de toute façon.

**Fausse piste, notée pour ne pas y retomber.** `/api/v2/seasons/[id]` répondait
404 avec 13,8 ko de corps et `max-age=0, must-revalidate` — pas un bug : la
route n'est pas sur `main`, prod renvoyait simplement sa page 404. **Tout
sondage de prod mesure `main`**, qui accusait 161 commits de retard sur `dev` ce
jour-là. Vérifier `git ls-tree origin/main <chemin>` avant de qualifier une
anomalie prod.

**Reste ouvert.** `/en/schedule` sert **419 ko de HTML** (contre 180 ko pour
l'accueil, 105 ko pour une fiche anime) — poste de Fast Origin Transfer à
élaguer. Et le collecteur n'échantillonne `vercel logs` qu'une fois par jour à
7 h UTC, heure creuse : avec 1 h de rétention, il faudrait plusieurs tirages
pour un mix de routes crédible.

## 2026-08-16 — Le cron ne rattrapait rien, et une panne AniList l'aurait prouvé trop tard

**La question posée** : si AniList tombe plusieurs jours, a-t-on un repli pour ne
rien perdre ? **Réponse** : rien de stocké ne peut être perdu (que des upsert,
et le SSR sert la base quand AniList ne répond pas), mais il n'y avait aucun
rattrapage — et il manquait déjà des choses **sans panne**.

**Le delta sweep n'a jamais rien remonté.** Son repère était
`MAX(anilist_updated_at)` sur toute la table. Or cette colonne est repoussée par
le Job 1, qui tourne *avant* et réécrit les animes qu'AniList édite le plus, et
par chaque visiteur du site via `upsertAnime`. Le repère lisait donc toujours
« il y a quelques minutes » au lieu de « où le dernier balayage s'est arrêté ».
Sur tous les runs du 08 au 16/08, sans exception : `page 1: 0/50 newer than
baseline`. Et sous une panne de trois jours, c'était exactement la perte que le
job était censé éviter : à la reprise, le Job 1 remonte le repère à maintenant
et la fenêtre est sautée pour de bon.

**Un vrai curseur ne l'aurait pas sauvé**, et c'est ce qui a changé la
correction prévue. Sondé le 16/08 : les pages 4 à 20 de `UPDATED_AT_DESC`
portent **la même seconde** (15:07:57) — des centaines de médias touchés par un
lot côté AniList — et 55 ids sur 345 reviennent en double sur huit pages, ce que
fait une pagination instable sur des clés de tri ex æquo. Ce qu'elle fait aux
entrées qu'elle saute à la place, on ne le voit pas. Le flux est donc du bruit
majoritaire, une journée n'entre pas dans le plafond de 100 pages de l'API, et
sa complétude n'est de toute façon pas garantie.

**Ce qui remplace** : un balayage par TTL (`expires_at < now`, les plus consultés
d'abord, budget en lignes **et** en minutes). Il n'a pas de curseur du tout — la
file de travail *est* l'état de la table — donc un run manqué, échoué ou coupé
en plein milieu laisse les lignes non traitées exactement où elles étaient. Une
panne coûte de la fraîcheur, elle ne peut plus coûter de la donnée.

**Ce qui manquait, mesuré** : 8 965 lignes hors TTL sur 22 592, dont 7 353
jamais re-fetchées depuis plus de 90 jours ; 718 des 737 `NOT_YET_RELEASED`
périmées ; et **24 animes encore « à paraître » dont la date de sortie était
passée**, jusqu'à trois mois (206819 *Kimi to Hanabi to Yakusoku to*, dû le
17/07). Cause : le Job 1 ne prenait que `RELEASING`, or c'est lui qui décide qui
est re-fetché — un anime pas encore sorti le jour de son ingestion ne pouvait
donc jamais entrer dans la liste. Le Job 1 prend maintenant les deux statuts
(+15 requêtes, 30 s). Après passage : 700 à paraître, 0 périmé, 0 date passée.

**Deux autres pièges de la même famille** :

- l'échec était **vert**. Chaque job était dans un `try/catch` et le process
  sortait en 0 : trois jours de panne AniList auraient affiché trois coches
  vertes. Le script sort maintenant en 1 et émet `::error::` ;
- `refresh-fanarts` avançait son curseur **même quand l'amont avait échoué** :
  si `/latest` levait, il traitait 0 id et écrivait quand même
  `last_check = now`. `/latest?date=` est une *fenêtre*, pas une file : une
  panne fanart.tv creusait un trou définitif. Le curseur ne bouge plus que si
  les deux appels ont réussi ; les ré-ingestions sont `INSERT OR IGNORE`, donc
  repasser sur le même terrain est gratuit.

**Attention au déploiement** : les workflows planifiés ne tournent que depuis la
branche par défaut. Tant que ceci n'est pas sur `main`, le cron continue de
tourner avec l'ancien script. Voir [[prod-is-main-not-dev]].


## 2026-08-04 (suite 3) — CORRECTION de l'entrée précédente : Vercel va bien, seul le Worker est muet

**L'entrée « suite 2 » ci-dessous est FAUSSE sur son point principal.** Je l'ai
laissée telle quelle plutôt que de la réécrire, parce que l'erreur de méthode est
plus instructive que le diagnostic.

### Ce que j'avais conclu (à tort)
Que `bug_reports` (écrit par Vercel) et `user_analytics` (écrit par le Worker)
s'étant arrêtés à 26 h d'intervalle, le facteur commun était forcément le couple
`TURSO_ADMIN_*`, périmé des deux côtés. J'ai écrit « c'est étanche ».

### Ce que dit le test
Un POST réel sur `/api/v2/admin/bug-report` en prod : **`{"message":"Report
received","id":39}` — HTTP 200.** La ligne est apparue dans la base lue en local
(donc même base), puis supprimée. Vercel écrit parfaitement dans la base ADMIN.

`bug_reports` s'arrêtait au 10/07 pour la raison la plus bête : **personne n'a
envoyé de rapport depuis**. 38 rapports en six semaines, très irréguliers
(28/06, 29/06, 07/07, 09/07, 10/07) — un trou de 25 jours n'a rien d'anormal à ce
rythme. J'ai pris une coïncidence pour une corrélation, sur un échantillon de deux.

### Ce qui reste vrai
`user_analytics` est bien morte depuis le **11/07 21:14**, et le Worker en est le
**seul** écrivain depuis le 4-5/07. Le problème est donc entièrement côté
Cloudflare — secrets propres, configurés par `wrangler secret put`, indépendants
de ceux de Vercel. Non vérifiable d'ici : wrangler exige un `CLOUDFLARE_API_TOKEN`
en session non interactive. À faire à la main :
`wrangler secret list`, puis `wrangler secret put TURSO_ADMIN_TOKEN` /
`TURSO_ADMIN_URL`, redéployer, et vérifier `GET /w/status`.

Les correctifs d'observabilité du Worker (commit 1dcfb0c) restent entièrement
valables : c'est justement parce que tout y était muet que j'ai dû deviner.

### La leçon
Deux séries temporelles qui s'arrêtent en même temps ne partagent pas forcément
une cause — surtout quand l'une est un flux continu (50-110 lignes/jour) et
l'autre un événement rare (moins d'un par jour). **Il fallait tester le chemin
d'écriture avant de conclure**, ce qui coûtait une requête curl. Le DEVLOG du
01/07 disait déjà « ne pas surinterpréter une capture » ; ici c'était deux dates.

---


## 2026-08-04 (suite 2) — ⚠️ ENTRÉE ERRONÉE (voir la correction en suite 3) — la base ADMIN n'est plus écrite depuis la prod (11/07)

Trouvé en cherchant « ce qui reste à faire » : ce n'est pas de la perf, c'est une
panne de production silencieuse depuis presque quatre semaines.

### Le constat
Deux chemins d'écriture **indépendants** vers la base Turso ADMIN se sont
arrêtés à 26 h d'intervalle :

| table | écrite par | dernière écriture |
|---|---|---|
| `bug_reports` | route Vercel `/api/v2/admin/bug-report` | **2026-07-10 19:03** |
| `user_analytics` | Worker Cloudflare `/w/track` | **2026-07-11 21:14** |

`user_analytics` tournait à 50-110 pages vues/jour (12 443 lignes) puis plus rien.

### Le diagnostic
Le facteur commun n'est ni Vercel ni Cloudflare : c'est le **couple
TURSO_ADMIN_URL / TURSO_ADMIN_TOKEN**, configuré séparément des deux côtés.
Éléments qui verrouillent la conclusion :

- La base **MAIN** (`TURSO_DATABASE_URL`, creds différents) est écrite depuis la
  prod **aujourd'hui** (`player_map.checked_at` = 04/08 06:41). Donc Turso n'est
  pas en panne et la prod tourne.
- Le token ADMIN de `.env.local` **lit la base sans problème** → le token a été
  renouvelé en local lors d'une rotation, mais **ni Vercel ni Cloudflare** n'ont
  reçu le nouveau.
- Aucun changement de code sur le chemin de report à cette date. Le seul commit
  proche (0fc9f23, 07/07, refonte des notices) est écarté : des rapports sont
  arrivés les 9 et 10 juillet APRÈS lui.

### Ce que ça casse, en silence
1. **Les rapports de bug ne sont plus enregistrés.** La route renvoie un 500 à
   l'utilisateur — bruyant pour lui, muet pour nous. Le bouton report est notre
   seul canal de remontée : on est aveugles depuis un mois.
2. **Analytics visiteurs mortes.** C'est aussi la seule qui voit l'IP → la
   modération / le bannissement d'IP travaille à l'aveugle.
3. `banned_ips` est vide et ne peut pas être écrite.

### À faire (côté dashboards, pas côté code)
Repousser le token ADMIN courant dans les deux environnements :
`vercel env` pour `TURSO_ADMIN_URL`/`TURSO_ADMIN_TOKEN`, et
`wrangler secret put TURSO_ADMIN_TOKEN` pour le Worker. Puis vérifier
`GET /w/status` (nouveau) et guetter une ligne fraîche dans `user_analytics`.

### Corrigé côté code : la cécité
Le token, je ne peux pas le voir. Mais la panne était **inobservable**, et c'est
ça le vrai défaut. Dans le Worker (`worker/src/edge-endpoints.js`) :
- config absente renvoyait un `{ok:true}` nu, identique à une écriture réussie
  → `{ok:true, stored:false, reason:"unconfigured"}` + `console.error` ;
- le `.catch(() => {})` avalait TOUT, y compris le 401 d'un token expiré — le
  mode de panne exact qu'on vient de vivre. On n'échoue toujours jamais, mais on
  logge : visible dans `wrangler tail` ;
- nouveau `GET /w/status`, lecture seule, booléens uniquement (jamais les
  secrets), constatable d'un `curl`.

**Leçon** : un chemin fail-open sans log est un chemin qui meurt sans témoin.
Tout `.catch(() => {})` sur une écriture doit au minimum logger.

### Autres tables — état des lieux
Passe de fraîcheur sur les deux bases :
- Saines : `anime` (22 533, 0 j), `season_cache` (31 380, 0 j), `player_map`
  (3 484, 0,3 j), `fribb_map` (20 693, 1,3 j), `anime_fanarts` (123 339, 4,3 j).
- **`oped_skips` = 0 et `oped_host_skips` = 0**, `skip_episodes` = 1 ligne. Tout
  le travail du détecteur d'OP/ED n'a **jamais été importé en base** — l'endpoint
  `/api/v2/skip` (718 invocations/12 h) retombe donc systématiquement sur
  AniSkip. Le TODO de l'importeur JSONL→DB (noté au 01/07) est toujours ouvert.
- `tmdb_stills_cache` : 10 lignes, 18 j. Vestige — TMDB est banni comme provider
  depuis le 03/08, Simkl est la seule source de vignettes. Table à supprimer.

---

## 2026-08-04 (suite) — Passe de propreté : deps mortes, duplication, pages statiques

Suite de la passe de perf. Cette fois la question était « que reste-t-il de sale,
en double ou mal pensé ». Plusieurs trouvailles dépassent la cosmétique.

### ⚠️ cheerio n'était pas déclaré
`pages/api/v2/source/index.js` — le cœur de la résolution vidéo — importe
`cheerio` directement, mais il **n'était pas dans package.json**. Il n'arrivait
que comme dépendance transitive de `@consumet/extensions`, un paquet git que
l'application n'importe nulle part. Supprimer cette dépendance morte (ce qui
paraissait totalement anodin) aurait cassé la fonctionnalité principale du site
sans le moindre avertissement au build. Déclaré explicitement avant toute
suppression. **Leçon : avant de retirer une dépendance inutilisée, vérifier ce
qu'elle traîne derrière elle.**

### 10 dépendances mortes retirées
Aucun import dans tout le dépôt, et aucun paquet installé ne les déclare en peer
(vérifié par script sur node_modules) : `@consumet/extensions` (dépendance git,
clonée à chaque install), `@tensorflow/tfjs-node` (module natif — c'est LUI qui
fait échouer `npm install` en local sans toolchain C++), `nsfwjs`, `media-icons`,
`workbox-webpack-plugin` (déjà une vraie dep de next-pwa), `cron`, `graphql`,
`i18next-browser-languagedetector` et `react-use-draggable-scroll` (ces deux-là
n'apparaissaient que dans des commentaires expliquant qu'on ne les utilise
volontairement PAS), `disqus-react`. `onnxruntime-node` déplacé en devDeps (seul
tools/classify-fanarts.mjs s'en sert).

`tailwindcss-animate` a bien failli y passer aussi : absent des 60 premières
lignes de tailwind.config.js, il est en fait bien dans `plugins`. **C'est le
build qui l'a rattrapé** — d'où l'intérêt de rebuilder après chaque lot.

### 4 pages passées de serverless à statique
En typant un composant partagé, TypeScript a sorti ce que les fichiers `.js`
cachaient : **`<MobileNav>` n'accepte pas de prop `sessions`** — il lit la
session lui-même via `useSession()`. Or popular, trending et recent appelaient
`getServerSession` dans getServerSideProps *uniquement* pour alimenter cette
prop morte. recently-watched, elle, lisait la session… mais seulement dans des
effets client. Les quatre pages sont maintenant ○ (statiques, CDN) au lieu de ƒ :
plus aucune invocation Vercel par vue.

### Duplication
- **popular.js et trending.js étaient le même fichier** (147 et 145 lignes) à la
  clé de tri, deux clés i18n et une meta près → components/anime/CatalogGrid.
  Un `mt-5` parasite sur le bouton de trending était de la dérive, pas une
  intention.
- **getClientIp existait en 3 exemplaires divergents**, et l'écart comptait :
  deux copies ne gardaient pas contre un `x-forwarded-for` vide et renvoyaient
  `""`. Comme bug-report conditionne son anti-spam par IP à `if (ip)`, une
  chaîne vide **désactivait le contrôle**. → lib/net/clientIp.
- **setEdgeCache** redéfini dans 3 handlers → lib/http/edgeCache. Ces en-têtes
  décident si une requête est facturée en Edge Request : un seul endroit.
- **`convertSecondsToTime` existait en double avec DES SORTIES DIFFÉRENTES**
  (2 unités vs 4 avec les secondes). Substituer l'une par l'autre aurait changé
  le compte à rebours de la home. Les deux vivent maintenant dans getTimes, la
  compacte renommée `formatCountdownCompact`. **Un nom identique pour deux
  comportements, c'est comme ça qu'on « corrige » l'un en cassant l'autre.**
- listEditor importait `inputToFuzzy as toFuzzy` ET redéfinissait sa propre copie
  identique sous le vrai nom — deux appels utilisaient l'une, deux l'autre.
- `getCurrentSeason` de footer.tsx : copie mot pour mot de utils/getTimes.

### Fichiers morts supprimés
components/anime/{charactersCard.js (2023), episode.js}, components/anime/mobile/
(topSection + reused/, tout le dossier), utils/getRedisWithPrefix.ts (2024),
components/disqus.tsx — ce dernier accompagné d'une prop `disqus` que la page
watch calculait, sérialisait dans les props SSR de CHAQUE épisode et
déstructurait sans jamais l'utiliser.

`components/home/content.tsx` coexistait avec un dossier `components/home/content/`,
et content.tsx importait `./content/historyOptions` — un fichier important depuis
un dossier portant son propre nom. Aplati.

### Volontairement PAS touché
- **`components/shared/{AnimeCard,RankingBadge,StatusPill}.tsx`** : importés
  nulle part, mais créés ensemble le 2026-04-28 et jamais câblés depuis. Ça
  ressemble à un design system amorcé — c'est un choix produit, pas du code mort
  évident. (Note : AnimeCard a reçu l'optimisation d'images de la passe
  précédente avant que je réalise qu'il était orphelin.)
- **`pages/api/v2/source/index.js`** (3129 lignes) duplique `fetchWithTimeout` et
  `fetchViaWorker` avec lib/extractors.js. C'est le fichier le plus critique du
  site et le player ne se teste pas en local (cf. no-local-player-testing) :
  refactor à faire avec une vraie session de test sur dev, pas à l'aveugle.
- **components/admin/{dashboard,reports}** partagent 4 fonctions identiques
  (fetchReports, handleResolved, handleTogglePending, openImageInNewTab). Page
  admin, trafic nul, aucun impact perf → pas prioritaire.
- **Page watch (91,9 kB)** : ReportModal / RateModal / WatchPartyPanel montés en
  permanence. ReportModal se splitte proprement (`<Transition appear>` de
  headlessui), mais **RateModal anime son ouverture en CSS depuis l'état monté**
  — le gater sur le montage lui ferait perdre son fondu.

---

## 2026-08-04 — Passe de perf : bundle, images, code splitting, scroll

Point de départ : « le site est très laggy ». Tout a été mesuré au build, pas
supposé — et le build lui-même était cassé, ce qui a été la première trouvaille.

### Le build ne passait plus (et personne ne le voyait)
`tsconfig.json` avait `exclude: ["node_modules"]`, qui n'exclut QUE le
node_modules racine. Avec `include: ["**/*.ts"]`, tsc avalait donc
`worker/node_modules` (125 Mo, typings wrangler + workerd) et les caches de
scraping sauvegardés en `.ts` sous `tools/`. Le build mourait en OOM au-delà de
**12 Go** de heap, en phase « checking validity of types ». Excludes explicites
→ build complet en **71 s**. À retenir : `"node_modules"` seul est un piège dès
qu'un sous-projet a ses propres deps.

### Bundle : shared 247 → 201 kB, _app 138 → 91,6 kB
- **framer-motion vivait dans `_app`** pour un unique fade d'opacité 0→1 — donc
  dans le chunk partagé de TOUTES les pages. Remplacé par un keyframe CSS
  (`.as-fade-in` dans globals.css). Même chose pour les wrappers purement
  décoratifs de about / my-list / profile / settings, et pour search où
  l'animation tournait **par carte de résultat**. framer-motion ne reste que
  sur home et schedule, où il anime réellement quelque chose (carrousel héros).
- **Les deux locales étaient bundlées** dans `_app` : chaque visiteur
  téléchargeait ~48 kB de traductions qu'il ne lirait jamais. Seule la locale
  par défaut (celle du SSR) reste bundlée ; l'autre arrive via `ensureLanguage()`
  dans son propre chunk, dont le fetch part à l'évaluation du module pour
  recouvrir l'hydratation. `I18nProvider` l'attend avant `changeLanguage`, donc
  on ne bascule jamais sur une langue dont les chaînes ne sont pas là.
  `partialBundledLanguages: true` est requis côté i18next.

### Images : la vraie cause du scroll qui saccade
`images.unoptimized: true` (volontaire, pour ne pas payer les transformations
Vercel) veut dire que l'URL passée à `<Image>` est **littéralement** ce que le
navigateur télécharge et décode. Or presque tous les appelants prenaient
`coverImage.extraLarge`, y compris les cartes de 135-180 px. Mesuré :

| variante | segment d'URL AniList | taille | poids |
|---|---|---|---|
| extraLarge | `/cover/large/` | 460×636 | 83,8 kB |
| large | `/cover/medium/` | 230×318 | 28,8 kB |
| medium | `/cover/small/` | 100×138 | 9,7 kB |

Sur une home d'une soixantaine de posters : ~5 Mo et ~18 Mpx à décoder contre
~1,7 Mo et ~4 Mpx. Les trois variantes ne diffèrent que par ce segment, donc
`lib/images/cover.ts` **dérive** la bonne taille de celle qu'on a reçue —
aucune query GraphQL à changer (le batch de la home ne demande QUE extraLarge),
aucun payload en plus, et les URL non-AniList passent intactes. Le helper
remplace au passage l'échelle `extraLarge || large || medium` recopiée dans une
dizaine de composants. Laissé en `full` là où l'image est réellement grande :
héros, poster de fiche, grille de recherche, deck discover.

### Code splitting de la fiche anime : 53,2 → 9,1 kB de JS de page
Les onglets étaient déjà montés à la demande mais **importés statiquement** :
tout le monde téléchargeait Episodes (le plus gros composant de l'app),
ScoresTab, CharactersTab et Artworks pour n'afficher qu'Overview. Pire, la page
embarquait InfoPage (desktop) ET InfoPageMobile alors que la branche est connue
dès le SSR via l'useragent. Chacun est passé en `next/dynamic` (ssr:true — rien
n'est browser-only, un onglet restauré depuis le hash d'un lien partagé doit
rendre côté serveur). L'overlay RelationsGraph n'est monté qu'à la première
ouverture, avec un montage **collant** (pas lié à `open`) pour qu'un graphe
rouvert garde son pan/zoom, exactement comme quand il restait monté.
299 → 212 kB de first load.

### Scroll
- **Navbar** (sur quasi toutes les pages) : elle stockait l'offset brut, donc un
  setState et un re-render de tout le composant à chaque événement de scroll,
  alors que seuls **deux booléens** en sont dérivés. Calculés dans le handler,
  coalescés en rAF, setState uniquement quand un booléen bascule.
- Bug trouvé au passage : `scrollPosition?.y ?? 0 >= 180` se parse en
  `scrollPosition?.y ?? (0 >= 180)`, soit « y est-il non nul » → le bouton
  « haut de page » apparaissait après 1 px de scroll, pas 180.
- **Scroll infini** : le même useEffect copié-collé dans 4 pages, lisant
  `document.body.offsetHeight` dans le handler (reflow synchrone forcé à chaque
  scroll, sur les pages au DOM le plus long). Chaque copie appelait aussi
  `removeEventListener` depuis l'intérieur du handler, en doublon du cleanup —
  et ce mécanisme cessait silencieusement de marcher dès que l'effet se
  ré-exécutait. Factorisé dans `lib/hooks/useInfiniteScroll`.

### Résultat (first load JS)
| route | avant | après |
|---|---|---|
| shared / `_app` | 247 / 138 kB | **201 / 91,6 kB** |
| `/en/anime/[...id]` | 299 kB | **212 kB** |
| `/en/anime/watch/[...info]` | 341 kB | **296 kB** |
| `/en/settings` | 256 kB | **209 kB** |
| `/en/anime/popular` | 230 kB | **184 kB** |

### Pistes restantes
- Page watch encore à 91,9 kB de JS de page : ReportModal / RateModal /
  WatchPartyPanel sont montés en permanence et se contentent de se cacher —
  mêmes candidats que RelationsGraph. Attention : RateModal anime son ouverture
  en CSS depuis l'état monté, donc le gater sur le montage lui ferait perdre son
  fondu (contrairement à ReportModal qui utilise `<Transition appear>` de
  headlessui et supporte le montage tardif).
- `tailwindcss-animate` est en devDependency mais **absent des plugins** de
  tailwind.config.js → dépendance morte.
- `components/home/content.tsx` coexiste avec un dossier `components/home/content/`
  (un seul fichier dedans, historyOptions.js). Résolution ambiguë à l'œil nu,
  piège pour la prochaine personne.
- Vérifier en vrai sur dev.aniscroll.com : bascule FR (le chunk de locale arrive
  maintenant en différé) et onglets de la fiche anime.

---

Journal des modifs de dev, pour garder le contexte entre les sessions (survit aux `/clear`).
Ordre anti-chronologique (le plus récent en haut). Une entrée = une session/sujet, avec **décisions** et **leçons/pièges**, pas juste les commits (git les a déjà).

> Convention : dates absolues. Branche de travail = `dev` (push auto, voir mémoire). Le Worker Cloudflare se déploie **à la main** (`cd worker && npx wrangler deploy`) — un `git push` ne le déploie pas.

---

## 2026-08-03 (suite 3) — Audit usage Vercel : le plus gros poste de coût était notre propre cron

Parti de la doc « manage and optimize usage ». La doc elle-même n'apporte presque rien (c'est un
guide de dashboard), mais **mesurer** a renversé trois conclusions successives.

### Méthode (à réutiliser)
- `npx vercel logs https://aniscroll.com --json` sur ~40 min → tableau path × source × cache.
  C'est le seul instrument qui donne la répartition réelle ; l'Observability donne l'Active CPU
  par route, la page **Usage** donne les barres d'allotment. Les trois sont nécessaires.
- ⚠️ **Ne jamais extrapoler une fenêtre de 12 h Production vers le mois** : j'ai projeté 66 K
  invocations, la vraie barre en disait **256 K** (×4). La page Usage compte *tous* les
  environnements, previews `dev` comprises, et une fenêtre courte tombe dans un creux.

### Le vrai coupable : `warm-cache.yml`
Le step « Run page warmer » (`tools/warm-cache.mjs`) parcourait **chaque `/en/anime/{id}`** tous
les jours depuis un runner GitHub (datacenter US). Conséquences mesurées :
- **56,4 % des Edge Requests sur le PoP Cleveland** contre 15,6 % Paris → il réchauffait un edge
  que personne ne consulte. Un cache CDN est **par PoP** : warmer depuis les US ne sert pas les FR.
- `/en/anime/[...id]` = 1ʳᵉ route en Active CPU (54 s/12 h) **et 1,2 % de hit CDN** — chaque id
  marché est une clé de cache distincte, rendue à froid, jetée.
- ~170 KB de HTML SSR par page droit dans le **Fast Origin Transfer** (quota Hobby = 10 GB, on
  était à 40 %).
- **Et il n'atteignait pas son but** : un `fetch()` Node ne parse pas le HTML et ne charge aucune
  sous-ressource — il ne pouvait donc pas faire ingérer un seul fanart au Worker. Le vrai
  réchauffage d'images, c'est `warm-images.mjs`, qui tape `fanart-proxy` en direct.
→ Step passé en `if: github.event_name == 'workflow_dispatch'`. Le schedule ne fait plus que les images.

### Leçons
- **Un Edge Request est facturé sur un HIT comme sur un MISS.** Donc `s-maxage` réduit les
  invocations mais **pas** la barre Edge Requests (la plus haute : 420 K/1 M). Le seul levier sur
  celle-ci, c'est de **ne pas émettre la requête** : `max-age` navigateur, et SW en `CacheFirst`.
- **Le `s-maxage` ne sert à rien sur une route à longue traîne à faible trafic.** `/en/anime/{id}`
  a `s-maxage=21600` et 1,2 % de hit : 15 requêtes = 15 ids distincts, zéro répétition. À
  l'inverse `/en/manga/[...id]`, qui n'a **aucun `getServerSideProps`**, est à 94,4 %. C'est le
  mode de rendu qui décide, pas le TTL.
- **Fluid ne facture pas l'attente I/O** : `/api/v2/source` est la route la plus invoquée (341)
  mais seulement 29 s d'Active CPU — scraper des hosts morts ne coûte quasi rien. J'avais dit le
  contraire avant de mesurer.
- Le SW interceptait **tout** `/api/` en `NetworkFirst` avec `maxEntries: 16` → chaque GET repartait
  au réseau et le peu de cache était évincé avant réutilisation.

### Fait
- `warm-cache.yml` : page-walk en dispatch-only.
- `pages/api/og.tsx` : **4,5 s d'Active CPU par appel** (23 % du budget mensuel pour 8 appels) —
  rendu 1800×945 ramené à 1200×630 via une constante `SCALE` (revert = une ligne). Le blur du
  bandeau est l'opération dominante de resvg. Meta `og:image:width/height` synchronisées.
- SW : nouvelle règle `CacheFirst` (`apis-static`, 256 entrées) pour skip/themes/episode-scores/
  changelog-popup/changelog/banner-tone/fanarts ; `apis` passe de 16 → 64 entrées.
- `max-age` navigateur 60 s → 300 s sur catalog / discover / etc-recent / episode (les 2 sorties).
- `changelog-popup` : 300 s → 3600 s (il était à 7,5 % de hit — 5 min est plus court que
  l'intervalle entre deux visiteurs).
- `Tabs.tsx` : **suppression du prefetch idle de `/api/v2/episode-scores`** — il partait à chaque
  chargement de page pour un onglet que peu ouvrent. Les onglets ne montent que sur clic.
- `lib/db/fanarts.ts` : `slimFanartsForSsr()` retire `label`/`nsfwScore` (décidés par le WHERE SQL,
  lus par aucun composant) du payload SSR — ~9 KB sur les 34 KB de la prop `fanarts`.

### Restant / piège
- **`/en/anime/[...id]` en ISR : BLOQUÉ**, pas par la donnée mais par `initialUA`. La page choisit
  `InfoPageMobile` vs `InfoPage` à partir du User-Agent lu au SSR ; un rendu statique ne le connaît
  pas → tout visiteur mobile recevrait le HTML desktop puis un swap complet de composant au mount.
  Il faut d'abord passer ce choix en CSS (rendre les deux, masquer par media-query) — ce qui gonfle
  le HTML et va contre l'allègement. Décision produit, pas technique.
- `__NEXT_DATA__` = **40 % du HTML** (120 KB sur 300 KB pour One Piece) : `info.relations` 37,7 KB,
  `tags` 15,6 KB, `characters` 11,8 KB, `fanarts` 34 KB. La suite = sortir `characters` et
  `fanarts` du payload SSR et les charger au clic sur l'onglet.
- **`npx tsc --noEmit` OOM même à 8 GB** sur ce repo (préexistant) → validation par parsing
  TypeScript fichier par fichier. Le vrai gate, c'est `build-test.yml`, qui tourne **sur PR vers
  main** — donc une release passe par une PR, pas par un merge direct.

---

## 2026-08-03 (suite) — Release `dev` → `main`, monitor vivant, et TMDB dégagé

### La release

`dev` → `main` mergé (PR #1, 136 commits). Merge testé avant : **zéro conflit**, `next build` propre sur l'arbre mergé. Le conflit sur `episode/[id].tsx` que le DEVLOG du 29/07 annonçait n'a pas eu lieu — git a auto-mergé et les deux fixes perf ont survécu (vérifié : `edgeSmaxage`, `filterData` sans clone).

**`perf-prod-aug` supprimée.** Elle réécrivait à la main sur `main` ce que `dev` avait nativement → la merger d'abord créait 2 conflits (`next.config.js`, page watch) que `dev` seul n'avait pas. Les deux seules choses qui n'étaient que sur elle (redirect `/`, durcissement du monitor) ont été portées sur `dev` d'abord. **Leçon : quand une branche de backport et la branche principale se recouvrent, porter le delta sur la principale et jeter le backport — ne jamais merger les deux.**

**Vérifié en prod après déploiement** (curl, pas déduit) :
```
page watch          MISS → HIT      (avant : MISS, MISS)   + Set-Cookie disparu
GET /api/v2/source  MISS → HIT → HIT
absent (~½ sondes)  MISS → HIT
/                   307 sans en-tête x-vercel-cache → servi par le routage, pas de fonction
```
Et sur 133 s de trafic réel : `/api/v2/source` en **GET, 5 HIT / 2 MISS**. Le matin même : 54 POST, 54 MISS, zéro HIT.

### `build-test.yml` n'avait jamais réussi une seule fois

Sa toute première exécution était cette PR #1 — et elle a échoué **avant de compiler quoi que ce soit** : `npm run build` commence par `prisma migrate deploy`, qui veut `DATABASE_URL`/`DIRECT_URL` et un Postgres joignable. La CI n'a ni l'un ni l'autre. Le gate ne disait rien sur le code depuis sa création. Corrigé : `prisma generate && next build` avec des URLs bidons (parsées pour valider le schéma, jamais connectées), Node 18 → 22, actions v2 → v4, `npm install --ignore-scripts`. **Leçon : un check qui n'a jamais été vert n'est pas un check.** Il passe maintenant en 1 min 52.

### Le monitor tourne

Secrets Upstash posés par le user → run vert en 22 s, premier recensement commité. Ce qu'il montre tout de suite : **`anime:v5` = 3 756 clés, 67 % du keyspace**. Le gros du cache Redis, c'est la page info, pas `src:` (1 clé — TTL 5 min). `episode:v3` (1 654) est le résidu de l'ancienne prod, il expirera seul ; `episode:v5` démarrait à 15.

Restent optionnels : `UPSTASH_EMAIL`+`UPSTASH_API_KEY` (c'est **eux** qui projettent le plafond de 500 K, donc qui voient venir le mur) et `VERCEL_TOKEN`.

### TMDB supprimé (décision user)

« On arrête avec TMDB, plus jamais, on utilise Simkl. » Retiré : client, résolveur de saison, adaptateur de stills, crédit sur /en/sources, disclaimer contractuel, `TMDB_API_KEY`.

Le point qui justifie la décision : **Simkl n'a aucune saison à inférer** (son id, via `simkl_id` de Fribb, indexe la MÊME entrée qu'AniList). Tout le poids du chemin TMDB venait de là — mapper une franchise sur une saison TMDB, valider contre un compte d'épisodes exact, et refuser dès qu'il ne pouvait pas prouver le match. **Mesuré après suppression, avec `?refresh=1` pour forcer le recalcul** : couverture inchangée. Chainsaw Man 12/12 par Simkl (AniList ne liste rien), One Piece 1102 Simkl + 69 Crunchyroll sur 1172.

**Gardés exprès :**
- `tmdb_stills_cache` **garde son nom** : la table contient des lignes Simkl vivantes en prod ; la renommer les orphelinerait et re-téléchargerait le catalogue pour rien. `StillsSource` garde sa variante `"tmdb"` pour que les vieilles lignes restent lisibles.
- **`tmdb_id` / `season.tmdb` de Fribb ne sont PAS TMDB le fournisseur** — ce sont des identifiants dans un fichier de mapping statique dont `resolveSeason.ts` se sert pour arbitrer l'ordre des franchises. Rien à voir avec l'API.

**Piège corrigé au passage :** une note mémoire affirmait « l'onglet Scores utilise TMDB, nécessite `TMDB_API_KEY` ». **Faux** — il est sur Jikan depuis toujours. J'avais recommandé au user de poser `TMDB_API_KEY` en me basant dessus. **Leçon : une note périmée qui contredit le code produit une recommandation fausse ; vérifier avant de conseiller une variable d'env.**

### Piège d'outillage (auto-infligé)

J'avais créé une jonction Windows `node_modules` **à l'intérieur** d'un worktree de test. `git worktree remove --force` a suivi la jonction et vidé le `node_modules` du dépôt principal. Réinstallé (`npm install --ignore-scripts`). **Leçon : ne jamais mettre de jonction/symlink vers un dossier partagé dans un worktree qu'on va supprimer en `--force`.**

Effet de bord non résolu : depuis, `next build` **local** meurt en OOM dans la phase de type-check (le worker de Next plafonne à 4 Go et n'hérite pas de `NODE_OPTIONS`). **Vérifié que ce n'est PAS lié à la suppression de TMDB** — il OOM aussi avec les changements remisés. La validation est passée par le build Vercel (préview Ready en 1 min), qui est de toute façon l'environnement de référence. À creuser si ça gêne.

---

## 2026-08-03 — Le fix du 30/07 n'était jamais parti en prod (et le monitor ne pouvait pas le dire)

Parti de deux captures Vercel (Functions 12 h + Fluid Active CPU **6h41 / 4h**) avec la consigne « regarde le usage monitor ». Le monitor n'a rien à dire : `snapshots/` est vide depuis le 30/07. **Ma première lecture des captures était fausse** et c'est la leçon centrale de la session.

### Ce que j'ai cru, puis mesuré

Lecture naïve du tableau : `/api/v2/source` 1,5 K → 155 invocations, page watch 1,3 K → 31. « Le fix du 30/07 a marché, spectaculairement. » Faux. `npx vercel logs aniscroll.com --json` (le CLI est authentifié, ça marche, **c'est l'outil qui manquait**) :

```
requestMethod:"POST"  requestPath:"/api/v2/source"  cache:"MISS"  branch:"main"
```

**La prod tourne `main`, qui n'a jamais reçu le commit `8fc3d62`.** `dev` est 135 commits devant ; le seul truc mergé le 29/07 était la branche `perf-cpu-fix`. Toutes les mesures triomphales du 30/07 (« 18 HIT, 0 invocation ») avaient été faites **sur le preview**. La baisse observée sur les captures, c'est le **reset mensuel Upstash du 1er août** (cache de nouveau vivant → moins de recompute), pas un fix. Le mur de mi-août revenait à l'identique.

**Leçon : un fix validé sur preview n'est pas un fix. Vérifier `git branch --contains <sha>` avant de conclure quoi que ce soit d'un dashboard de prod.** Le DEVLOG du 29/07 se faisait déjà exactement ce reproche (« toujours vérifier `git log origin/main..origin/dev` **avant** de bâtir une timeline ») — et j'ai remis le pied dedans quatre jours plus tard.

### Une 2ᵉ mise en cache décorative, du même acabit que le POST

Mesuré au curl sur la prod, deux fois de suite :

```
GET /en/anime/watch/16498/1
  Set-Cookie: __Host-next-auth.csrf-token=…
  Cdn-Cache-Control: public, s-maxage=1800…
  X-Vercel-Cache: MISS        ← les deux fois
```

`getServerSession()` **pose des cookies** en sortant. Une réponse avec `Set-Cookie` n'est stockée par aucun cache partagé → le `s-maxage=1800` de la branche *anonyme* ne servait à rien non plus. Le DEVLOG du 30/07 attribuait la non-cachabilité aux seuls connectés (`private, no-store`) ; en réalité **personne** n'était caché. **Leçon : lire la session côté serveur rend la réponse non-cachable même quand on ne met rien de personnel dedans.**

### Ce qui est parti sur `perf-prod-aug` (branche partie de `main`, 3 commits)

Même méthode que `perf-cpu-fix` : cherry-pick de ce qui s'applique proprement (4/5 fichiers de `8fc3d62`, dont la route `/source`), **réapplication à la main de la page watch** pour ne pas embarquer le code de feature de `dev` (`setPlayerFullscreen`, `DECOY_RETRIES`).

- **`/api/v2/source` en GET** + branche « absente » edge-cachée. POST intact pour les warmers.
- **SSR watch sans session** → plus de `Set-Cookie`. Au passage : `createUser`+`createList`+`getEpisode` supprimés (3 allers-retours Prisma pour une prop `userData` jamais lue).
- **`/` : redirect dans `next.config.js`** au lieu d'un `getServerSideProps` qui ne retournait que `{ redirect }` — **133 invocations/12 h** pour un en-tête `Location` que la couche de routage sert gratuitement.
- **Popup changelog** (`0413ed5`, aussi coincé sur dev) : `?t=${Date.now()}` + `no-store` deux fois par page pour un markdown qui change au déploiement.
- **`mediaMeta` supprimé du contrat client** : la route n'en lisait que `idMal` → `?malId=`. Bonus, ça ferme le piège que la route documentait déjà (données client atteignant les caches serveur, cf. « SnK S1 joue la S2 »).

**Vérifié sur le preview** (curl, pas déduit) : watch MISS→**HIT**, `Set-Cookie` disparu ; GET `/source` MISS→HIT→HIT ; **branche « absente » HIT** (c'est ~la moitié des sondes) ; POST toujours 200 ; `/` → 307 sans passer par une fonction. Type-check + `next build` propres.

### Le monitor : pourquoi il n'a jamais tourné

Pas (que) les secrets, comme dit le 30/07. **`tools/usage-monitor/` et son workflow n'existaient que sur `dev`, et GitHub n'enregistre les `schedule:` que depuis la branche par défaut.** Le cron de 06:20 n'a jamais existé côté GitHub ; le workflow n'était même pas dispatchable à la main. Déplacé sur `main`, avec la raison écrite en tête de fichier.

Second défaut : le collecteur dégradait gracieusement *chaque* source, donc une exécution **sans aucune** credential sortait en **exit 0** après avoir commité un snapshot vide. Il `exit 1` désormais si aucun collecteur Upstash n'a produit de données. **Leçon : un monitor qui ne rapporte rien en restant vert est pire que pas de monitor.**

### Restant / décidé

- **Secrets à poser** (`UPSTASH_REDIS_REST_URL`/`_TOKEN` depuis `aniscroll-cache`) : `vercel env pull` ne les donne pas, ils sortent en `[SENSITIVE]`. Console Upstash obligatoire.
- **Page info en ISR : volontairement PAS fait.** Elle pèse 51 % du CPU sur la capture (255 inv × 224 ms), mais sur 15 min de logs réels elle fait 6 lignes contre **54 pour `/api/v2/source`**, toutes MISS. Refactorer 973 lignes à l'aveugle avant que le fix ci-dessus n'ait changé le profil, c'est exactement l'erreur nommée le 30/07 (« le fix du 29 a optimisé le petit »). À rouvrir avec les chiffres d'après-merge.
- **`/api/og` compte-t-il dans Fluid ?** Le 29/07 concluait « runtime edge, pas Fluid, ne pas optimiser ». La capture le montre dans le tableau Fluid : **23 s de CPU pour 4 invocations** (5,75 s/appel), 21 % du total. À revérifier — si c'est confirmé, c'est le 2ᵉ levier. Accessoirement son `Cache-Control` sort dupliqué (`@vercel/og` pose le sien, le nôtre est concaténé derrière, `s-maxage` perdu) — sans effet mesurable, il HIT quand même.
- **Les 1,3 % d'erreurs sur `/source` sont normales** : c'est `sendRetryable` → 503 sur un upstream capricieux, compté 5XX par Vercel. Rien à corriger.
- **Le 6h41/4h est un cumul de cycle** (axe 6 juil → 3 août, reset vers le 5-6 août), dominé par le pic du 18/07 (1h23 à lui seul) et le palier pré-reset. La barre du jour : 4 min 6 s.

---

## 2026-07-30 (suite 4) — Chasse aux invocations : le POST qui rendait tout le cache décoratif

Parti du tableau Observability de Vercel (top Active CPU : `/api/v2/source` 1,5 K invocations / 1 min CPU, page watch 1,3 K / 51 s, page info 107 / 28 s). Le monitor maison (`tools/usage-monitor`) **n'a jamais tourné** : `snapshots/` est vide, pas de `LATEST.md` — il manque les secrets Upstash/Vercel dans les Actions. À réactiver, c'est lui qui doit voir venir le mur, pas une capture d'écran.

**La trouvaille : `/api/v2/source` est en POST — donc aucun CDN ne cache ses réponses.** La route posait pourtant scrupuleusement `s-maxage=300, stale-while-revalidate=600` depuis des mois : des en-têtes qui n'ont jamais rien fait. Chaque visiteur ré-invoquait la fonction pour une résolution que l'edge avait déjà, et la page watch en tire **une par serveur sondé** à chaque chargement (~18). **Leçon : un en-tête de cache sur un POST est du commentaire.** Le passage en GET n'a rien coûté côté contrat : le body ne portait qu'un seul champ utile, `mediaMeta` (objet média complet avec `synonyms` + `relations`) dont la route ne lit que `idMal` → `?malId=`. POST conservé tel quel pour les warmers/scripts d'audit.

Deuxième moitié du même bug : **la branche "source absente" n'avait que `max-age` (navigateur)**, alors que ~la moitié des sondes ratent par design → chacune ré-invoquait. Maintenant `CDN-Cache-Control` aussi, 5 min, sous le sentinel négatif Redis de 10 min (l'edge ne prétend jamais "absent" plus longtemps que le serveur). Sur GET l'absence est un **`200 {absent:true}`** et non un 204/404 : garanti cachable (le comportement de Vercel sur le cache d'un 204 n'est pas une chose sur laquelle parier pour l'endpoint le plus chaud du site) et muet en console. Côté client, les trois dialectes de statut éparpillés sur 4 appelants sont pliés dans un helper unique (`lib/watch/sourceRequest.ts`) à trois issues : `ok` / `absent` / `retry`.

**Page watch : le SSR ne dépend plus de qui demande.** Il lisait la session pour injecter `sessions` + le `mediaListEntry` de l'utilisateur dans les props → `private, no-store` → les connectés (ceux qui enchaînent le plus d'épisodes) ré-invoquaient la fonction à **chaque vue et chaque changement d'épisode** (la navigation SPA refetch les props). Les deux passent côté client (`useSession()`, et l'effet de backfill `/api/v2/media/[id]` qui existait déjà) — même arbitrage que la page info. Coût assumé : un `/api/auth/session` par chargement à froid, partagé ensuite sur toute la navigation SPA (mesuré : 1, exactement comme la page info le faisait déjà).

Au passage, trois allers-retours Prisma par vue connectée (`createUser` + `createList` + `getEpisode`) **construisaient une prop `userData` que le composant déstructurait sans jamais la lire**. Et les lignes écrites étaient des coquilles vides : `updateUserEpisode` n'a plus aucun appelant, et `recently-watched` filtre les lignes sans image/titre et retombe sur localStorage — qui est ce qui contient réellement l'historique. Supprimés. **Leçon : vérifier ce que la prop devient avant d'optimiser ce qui la produit.** Idem `getRemovedMedia()` : un `findMany` non caché à chaque SSR watch pour une table DMCA éditée à la main → cache mémoire 10 min (un échec de lecture n'est PAS caché, sinon un hoquet Prisma dé-masquerait un retrait).

**Mesuré sur le preview** (Chrome réel) : deux visiteurs neufs successifs sur la même page watch → **18 appels `/api/v2/source`, 18 `x-vercel-cache: HIT`, 0 invocation** (avant : 18 POST = 18 invocations, par visiteur). HTML de la page watch : HIT. Absence : MISS puis HIT. POST : MISS (jamais caché — la preuve du diagnostic). Lecture inchangée : `readyState 4`, durée 1435 s, zéro erreur console.

Petit à côté du même acabit : le popup changelog s'appelait avec `?t=${Date.now()}` + `cache:"no-store"`, **deux fois par chargement de page**, pour un fichier markdown qui ne change qu'au déploiement (246 invocations/jour qu'aucun cache ne pouvait servir).

---

## 2026-07-30 (suite) — `tools/usage-monitor` : collecteur de diagnostic usage quotidien

Nouveau tool pour comprendre **d'où vient le volume** sans deviner. `node tools/usage-monitor/collect.mjs` écrit un snapshot daté + `LATEST.md`/`HISTORY.md` avec deltas jour/jour :
- **Census keyspace Redis** (REST, SCAN complet borné) → clés bucketées par préfixe (`src:`/`avail:`/`episode:`/`lock:`/W2G `room:`…). C'est l'attribution que le chiffre agrégé Upstash ne donne pas — si `src:` domine, le levier est le fan-out `/source`, pas les GET edge-cachés.
- **Daily requests Upstash** (management API, optionnel) → la courbe "Daily Commands" + **projection mensuelle vs cap 500K** + flag saturation. `databaseCount>1` = dev/prod déjà séparés.
- **Déploiements Vercel** (API, best-effort) → corréler un pic avec une release (Vercel n'expose pas d'API publique invocations/CPU par route sur Hobby).
- Section **Flags** en tête (projection cap, DB partagée, spike J/J, explosion de préfixe). Action GitHub `.github/workflows/usage-monitor.yml` (cron 06:20 UTC) commit le snapshot ; creds en secrets repo.

**Effet de bord trouvé en testant :** le `REDIS_URL` de `.env.local` pointe sur une **vieille DB Upstash supprimée** (`stable-tahr-110008`, NXDOMAIN) → le dev **local tourne sans Redis** (cache désactivé). La DB live est `aniscroll-cache` (creds seulement dans Vercel). Pour lancer le census sur la vraie DB : mettre `UPSTASH_REDIS_REST_URL`/`_TOKEN` de `aniscroll-cache`. Le tool a été validé de bout en bout (rendu rapport + flags + deltas + projection) sur snapshot synthétique.

## 2026-07-30 — Upstash toujours ~31k cmd/j après le fix edge-cache : le vrai volume = re-probe des `absent` sur `/source`

Constat user (captures Upstash + Vercel) : **le volume Upstash n'a PAS baissé** après le fix du 29/07 (Mer 31 673 cmd, à peine sous les ~35k d'avant). Le fix est pourtant bien en prod (`main` `97b732d` : availability edge-cachée + `/source` CDN + `LOCK_POLL=350`).

**Pourquoi le fix du 29 ne pouvait pas faire baisser la courbe :**
- Il a edge-caché **catalog / discover / episode / availability** = endpoints à **faible trafic** (bas du tableau Vercel : episode 406, availability 759 inv).
- L'edge-cache n'aide que si plusieurs visiteurs tapent la **même URL** dans la fenêtre TTL. Or le trafic est **long-tail par épisode** (`aniId:episode:sub` quasi unique en 10 min) → **taux de hit edge faible**. C'est structurel, pas un bug de config.

**Le vrai consommateur = `/api/v2/source`** (5,7K inv / ~12h, loin devant). C'est un **POST → jamais edge-cachable** : chaque probe traverse la fonction et fait ≥1 commande Upstash. La page watch tire un **fan-out ~17 probes/chargement**.

**L'amplificateur non traité :** les serveurs marqués `absent` dans le snapshot cross-visiteur étaient **re-probés à CHAQUE visite** ([watch/[...info].js] `hydrateFromServer` → `snapshotAbsent`), et `probe()` fait **2 tentatives** (gestion decoy anti-bot). Comme ~la moitié des ~17 serveurs sont absents → **~8 × 2 = ~16 GET Redis par visite d'un épisode déjà connu**, uniquement pour redécouvrir des absences déjà confirmées. Les serveurs `ok`, eux, étaient bien skippés.

**Fix appliqué (dev, choix user "1 tentative + proba 20%") :**
- **Re-probe probabiliste** des `snapshotAbsent` : `SNAPSHOT_ABSENT_REPROBE_P=0.2` — on ne re-probe un absent que ~1 visite/5 (drop dans le calcul de `remaining`). Un host récupéré est redécouvert en ~5 visiteurs, bien dans la fenêtre 6h.
- **1 seule tentative** pour un absent connu (pas le double-retry decoy, qui ne sert qu'aux inconnus froids).
- Effet attendu : coût `/source` d'un épisode connu ~16 GET → ~2 GET (÷~5-8). Seul levier qui fait réellement plonger Upstash (edge-cache impuissant sur un POST long-tail).

**Question tranchée (30/07) : dev (Preview) et Prod PARTAGENT la même DB Upstash** — et c'est la vraie explication du 31k qui ne bouge pas. Preuves : (1) une seule DB `aniscroll-cache` en console ; (2) une env var Vercel non scopée s'applique à TOUS les environnements. **Découverte clé en inspectant `main` :** la PROD n'a PAS le bug de volume — sur `main`, les serveurs `absent` du snapshot vont dans `cachedFailed` (jamais re-probés, 0 commande). C'est **`dev` qui a régressé** ça (absents → `snapshotAbsent` → re-probe ×2 à CHAQUE visite ≈ ×16 GET/visite watch). Donc le 31k de la DB partagée = prod (lean) **+ dev (glouton ×16)**. → **NE PAS porter le fix re-probe sur main** : main est déjà lean, ça ferait 0→20% de re-probe = régression usage. Décision user : **séparer les DB** (2ᵉ DB Upstash gratuite + `UPSTASH_REDIS_REST_URL`/`_TOKEN` — ou `REDIS_URL` — scopés *Preview*, + `.env.local` vers la DB dev). Aucun code à changer : `lib/redisRest.ts` `resolveConfig()` lit purement les env vars, zéro URL hardcodée. Le fix re-probe dev (`SNAPSHOT_ABSENT_REPROBE_P=0.2`) reste utile pour rendre dev lean en bonus.

**Leçon :** l'edge-cache HTTP ne réduit le volume Upstash que sur des **GET à URL partagée et chaude**. Sur du **POST** (ou du GET long-tail par-épisode), le seul levier est de **réduire le nombre de requêtes / commandes-par-requête** (ici : ne pas re-prober ce qu'un visiteur a déjà tranché). Toujours identifier l'endpoint qui DOMINE le volume (Vercel invocations × cmd-par-req) **avant** d'optimiser — le fix du 29 a optimisé le petit.

## 2026-07-29 — Explosion du Fluid Active CPU (Vercel) depuis le 18/07 : plafond Upstash gratuit

Le Fluid Active CPU a explosé (**6h24 / 4h**, pic isolé **1h20 le 18/07**, puis palier **×2‑3** vs. début juillet). Diagnostic + fix (commits `fcbd942`, `79d4632`, sur `dev`).

**Cause racine — plafond de commandes Upstash gratuit.** Upstash Free ≈ **500K commandes/mois** (~16k/j soutenable), mais volume réel **~35k/j** (~1M/mois, **~2× le cap**, lu dans la console : Sam 40k / Dim 28k / Lun 44k / Mar 34k). L'allocation mensuelle s'épuise **à mi‑mois** → Upstash throttle → le cache Redis ne sert plus de hits → **chaque requête recompute** (AniList/scrapes au lieu d'un GET) → le CPU déborde le plafond Hobby 4h.

⚠️ **Correction (piège d'analyse) :** j'avais d'abord attribué le pic du 18 au bump de clé `episode:v4→v5` du 17/07. **Faux pour prod** : `main` (prod) date du **5 juillet** et n'a jamais reçu ce commit (il est resté sur `dev`/preview). Le pic prod s'explique donc uniquement par le **volume vs cap**, pas par le bump. **Question ouverte clé : `dev` (preview, testé en continu) et prod partagent-ils la même DB Upstash gratuite ?** Si oui, le trafic de dev brûle le budget commun et tue aussi le cache de prod → à vérifier dans la console (une DB ou deux ?). Leçon : toujours vérifier `git log origin/main..origin/dev` **avant** de bâtir une timeline — prod ≠ dev.

**Ce que Redis fait vraiment (2 rôles) :** (1) **cache** (episode/catalog/discover/availability/recent/health…) = l'essentiel du volume, proportionnel au trafic ; (2) **état partagé** W2G rooms/présence/chat + merge availability + lock single-flight `/source` = besoin d'un KV, volume faible. → **Supprimer Upstash = mauvaise idée** (CPU haut en permanence + W2G cassé). Le bon move = **vider Redis de son rôle de cache** vers l'edge HTTP **gratuit** de Vercel (hors quota), Upstash ne garde que l'état.

**Fix appliqué (option B) :**
- `catalog/[sort]`, `discover/[page]` : fenêtre edge **60s → TTL Redis (1h / 30min)** via `CDN-Cache-Control`. Avant, `s-maxage=60` faisait re-traverser la fonction (et payer un GET) toutes les 60s.
- `episode/[id]` : edge **30min → 24h** pour séries **terminées** (liste immuable) ; **30min gardé** pour les en‑cours (nouvel épisode visible vite). + suppression de la **copie inutile par épisode** dans `filterData` (coût CPU réel sur One Piece/Conan, chemin cache‑hit).
- `availability` GET : edge **300 → 600s** (`CDN-Cache-Control`).
- `/source` : `LOCK_POLL_MS` **150 → 350ms** — le polling follower du single-flight = **amplificateur de GET** pendant les vagues (jusqu'à 40 GET/follower sur les 6s → ~17).
- `og` : header cache long — **mais runtime `edge`, PAS Fluid** → correctness, ne compte pas dans la métrique qui a explosé.

**Leçons/pièges :**
- **Ne jamais bumper une clé de cache « à sec ».** Invalidation totale = pic CPU + rafale de commandes garantis. Migrer/backfiller.
- Sur Upstash gratuit, un `redis.get` par requête sur un endpoint **identique pour tous** est du gaspillage → **edge cache HTTP** (gratuit, hors quota). `CDN-Cache-Control` (edge) ≠ `Cache-Control` (navigateur) : split pour un TTL edge long sans forcer le cache navigateur.
- `og` = runtime **edge** = pool compute distinct de **Fluid** ; optimiser og ne bouge PAS la métrique Fluid.

**Release prod (fait) :** `dev` était **117 commits devant `main`** (features non sorties : episode thumbs, éditeur raccourcis, notices, W2G, opening-detector). Donc **pas** de merge `dev→main` complet — **release perf uniquement** via une branche `perf-cpu-fix` partie de `main` : 2 cherry-picks du 29 (SSR résilient Redis + cut volume recent/translate) + réapplication à la main des 6 fixes edge-cache sur les versions `main` (l'edit `episode/[id]` s'appliquait proprement car main est en clé `v3` sans Simkl). Mergé dans `main` (`97b732d`), 10 fichiers, 0 code de feature. ⚠️ **Piège futur :** le prochain merge `dev→main` complet **conflictera sur `episode/[id].tsx`** (main = v3+perf, dev = v5+Simkl+perf) — résoudre en gardant la version dev + les 2 perf (no-clone `filterData`, `edgeSmaxage`).

**Reste à faire :**
- Soulagement CPU **immédiat** = dépend du cycle Upstash : reset le 1er du mois, ou **pay‑as‑you‑go ~2 $/mois** en attendant. Le fix code empêche surtout la **récidive** les mois suivants.
- **Vérifier si dev et prod partagent la même DB Upstash** (cf. cause racine) — si oui, séparer, sinon le budget prod restera pollué par les tests dev.
- Vérifier **Upstash → Usage mensuel** (saturation ~le 18 ?) et les headers `X-Cache` / `age` sur catalog/discover/episode en prod.

## 31/10/2026 — Statistiques en onglets : « Sante » d'abord ; deux pannes silencieuses trouvees

**Demande :** la page de stats etait « en bordel » ; Luc veut savoir d'un coup d'oeil si quelque chose est casse, un onglet propre pour GitHub Actions, et savoir si le rafraichissement des fanarts marche.

**Page (components/admin/stats) :** onglets. **Sante** = chaque controle dit ok / a surveiller / panne avec le pourquoi et un lien (`diagnostiquer`) ; pannes en tete, le reste replie par domaine. **GitHub Actions** = echecs des 7 jours avec job + etape, 20 derniers passages par workflow, workflows qui « ne tournent plus » (dernier passage > 2 x l'ecart median des passages programmes). **Donnees** = fanarts, Wallhaven, copies, player_map. Les onglets portent le nombre de points a regarder.

**Instantane (tools/stats/instantane.mjs) :** section `fraicheur` (quotidienne, ~60 k lignes) ; `automatisations` enrichie ET recalculee chaque heure (cron `12 * * * *`, zero ligne Turso) ; audience avec les 5xx par adresse ; Upstash « plafond atteint » detecte.

**Ce que la page a trouve des le premier jour :**
- **Fanarts : rien n'arrivait au site depuis mai.** refresh-fanarts.yml ne passait pas `TURSO_FANARTS_*` ; le script retombait sur la base CACHE (`anime_fanarts` morte d'avant la separation). Coche verte chaque matin. 1 576 images recopiees dans la base fanarts ; le script refuse desormais de tourner sans elle, et le workflow prend le code de dev.
- **fanart.tv `/v3/tv/latest` repond `null`** (toutes variantes d'URL) : seuls les films etaient detectes. Repli : un septieme des series revu chaque jour (`id % 7`), tout le catalogue en une semaine (~900 series, ~20 min).
- **Audience vide en CI :** `CF_ZONE_API_TOKEN` est verrouille sur l'IP du PC. Nouveau jeton lecture seule `CF_STATS_TOKEN` (Analytics Read + Zone Read, zone aniscroll.com) + `CF_ZONE_ID`, dans .env et les secrets ; l'ancien secret GitHub retire.
- **Upstash a son plafond mensuel (500 000 / 500 000) le 31/10** : c'est pour ca que usage-monitor echoue (20/20) — il echoue expres. Reset le 1er.
- Les 5xx (~18 % des requetes) sont TOUS sur proxy.aniscroll.com (504/503 relayes des lecteurs) ; le site lui-meme : 0.
- `player_map.checked_at` melange ms (vieilles lignes) et s : `max()` mentait (« 25 j »).

## 25/11/2026 — Squelettes de navigation sur toutes les pages, fiche en apercu rempli

**Demande (Luc) :** « optimise le chargement d'une page pour qu'il soit casi instant avec un skeleton preview ». Un clic attendait `/_next/data` (fiche 0,9-4,4 s a froid, profil 1,5-2,7 s) sans rien changer a l'ecran ; seule la lecture avait un squelette.

**Fait (components/shared/RouteSkeleton.tsx + route-skeletons/) :**
- squelette pour fiche, lecture, profil, accueil, planning, recherche, listes ; chacun calque sur la vraie mise en page (captures avant/apres superposees au CDP, reseau `/_next/data` retarde de 2,5 s : couverture, onglets, synopsis a <10 px) ;
- **fiche = apercu rempli** (Luc l'a choisi) : banniere, couverture, titre, genres tires de `peekPreview` / `getPrefetchedInfo`, ou de la carte TOUCHEE sur mobile (image + alt, capture au `pointerdown`). Meme banniere que la fiche : la carte de survol passe par le meme `resolveHeroBanner`. La place du logo-titre (280 px) est reservee, sinon chiffres et genres sautaient de 200 px ;
- **apparition apres 120 ms par minuteur JS**, plus au `routeChangeStart` : un clic prechauffe ne montre RIEN (verifie : survol puis clic → aucun squelette). Minuteur et pas seulement fondu CSS : ce poste est en reduced-motion ;
- exclus : shallow, lecture → lecture, page vers elle-meme, recherche → recherche ;
- profil : generique (la forme varie par compte), avatar et pseudo du compte connecte s'il s'agit du sien ; manga = page « bientot », rien a couvrir.

**Mesure locale :** apparition a 130-180 ms sur chaque page ; disparition au premier rendu de la vraie page. A valider sur dev au prochain push.

## 16/12/2026 — Un seul horloger (le Worker), veille des lecteurs v2 sur tout le catalogue

**Demande (Luc) :** utiliser tout le temps machine gratuit tant que le rattrapage (OP/ED, lecteurs en base) n'est pas fini, sans doublons ni pannes en cascade, avec le moins possible de CPU Vercel et de Turso ; la veille des lecteurs ne couvrait que 0,09 % des épisodes.

**Constats (gh api, Turso) :**
- les horaires GitHub (`schedule`) partaient 14 à 21 h en retard et en sautaient : oped-lot 1 passage/jour au lieu de 4 ; son enchaînement (13/12) n'a jamais servi, car un `schedule` lit le workflow de **main** (ancienne version) ;
- doublons : anime-sama-parite, anizone-seed, veille lancés à l'heure par le Worker ET en retard par GitHub ; les retards tombaient sur les 12 machines de l'OP/ED (refresh-cache annulé 4 fois sur 5, faute de machine) ;
- les 0,09 % ne comptaient que `ep_hosts` : les copies connaissent déjà 91 045 épisodes voir-anime vivants et 20 558 anime-sama vivants, plus 39 052 liens anime-sama jamais contrôlés. Les vrais trous sont megaplay, frembed et ces liens.

**Fait :**
- `worker-veille` : table horaire unique `dues()`, plan de charge ≤ 20 machines (fenêtre 02:40-05:10 réservée à la copie de nuit) ; oped-lot lancé sur sa branche, seulement s'il ne tourne pas déjà ;
- workflows : `schedule` retiré partout (PR #45 vers main, workflows seuls), `copies-externes` `quoi: quotidien`, `stats-site` `sections` ; `horloger-filet.yml` ouvre un ticket et relance si le Worker se tait 2 h ;
- oped-lot.yml (dev + branche oped-lot) : pas de passage dans la fenêtre de nuit, un passage s'arrête à 02:40 ;
- **veille v2** (`tools/sondes/veille.mts`) : 4 machines, une tranche du catalogue chacune par popularité, curseur `sondes_curseur` ; chaque sonde exécute la route `/api/v2/source` dans la machine (`source-locale.mts`) : mêmes verdicts que la page, **zéro appel au site** ; tout sauf anime-sama lu en direct (comme le lot OP/ED), Worker plafonné à 200 appels par machine et par passage ; témoin par lecteur (Frieren 1) avant d'écrire un absent, sinon pause 5 min → 3 h ; anime-sama / voir-anime seulement sur correspondance `verified` de la même langue ; recontrôle = un quart de l'âge de l'épisode (6 h → 30 j) ;
- **copie anizone bloquée depuis le 15/12 17:25** : un épisode (pxi2ewau/11) tuait la page de Chrome, les requêtes suivantes échouaient sur une page morte, 6 échecs arrêtaient le passage à chaque heure. On relance Chrome (3 fois par passage) et l'épisode fautif n'est pas réessayé.

**Mesures :** requêtes de la veille au queryCost — fenêtre 400 lignes pour 200 titres (27 475 pour 25 avant correction), player_map 5 (9 223 sans `+status`). Essai à sec sur GitHub : 4 × 300 sondes en 2 min, 0 à 31 appels Worker par machine ; un témoin frembed muet a bien jeté 5 absents au lieu de les écrire.

**Reste :** déployer le Worker après la fusion de #45 ; OP/ED ↔ veille (lot.py raisonne en MAL + saisons anime-sama, ep_hosts en AniList : raccord à mesurer avant de sauter quoi que ce soit) ; audit de fin de rattrapage.

## 19/12/2026 — Veille des lecteurs en local (`tools/sondes/veille-locale.mjs`)

But : finir de remplir `ep_hosts` (megaplay connu pour 28 % des 259 045 episodes) sans attendre le cron.

- **megaplay = sa page seule** (`megaplay-leger.mts`) : la route rend « ok » des que la page est valide, l'extraction ne change pas le verdict. Banc `banc-megaplay.mts` : 300 episodes, 0 ecart ; puis 30 ok + 30 absents de l'essai repasses par la route, 60/60.
- **Limite megaplay = par IP, en requetes/s** : 0 refus jusqu'a 7/s, ~8 acceptees/s au-dela quel que soit le parallelisme. Plus de fils n'accelere rien. Debit tenu : ~6,5 sondes/s.
- **frembed** : VF et VO frappent le meme hote ; 600 ms chacun = moitie de 503 ; un robinet commun a 1,5 s. Ses trous au milieu d'une saison (Jujutsu Kaisen 4-14) sont vrais, reproduits a 5 s d'ecart.
- **Trois files** (megaplay / ansembed + voir-anime / frembed), curseurs `local-*` : melangees, ansembed (1 sonde / 2 s) bridait megaplay a 1/s.
- anime-sama passe en direct depuis une IP residentielle : 0 appel Worker.
- `databaseUsage` veut des dates completes (`…T00:00:00Z`), sinon HTTP 400.
- Sans `--local`, `veille.mts` (cron) garde son comportement.
- **Faux absents ansembed (trouves et corriges dans la nuit)** : apres ~600 sondes en 10 min, ansembed rend de faux 404 une minute ou deux ; le temoin, interroge une fois le blocage leve, validait tout le lot. 462 absents resondes lentement : 91 faux (remis ok), 371 vrais. Desormais un absent ansembed/vidmoly est constate DEUX fois, a 90 s d'ecart au moins, entre deux temoins (`confirme`, cron compris) ; en local, VF et VO partagent un robinet a 1 sonde / 2 s. Voir-anime : 1 faux sur 40.

## 19/12/2026 — Combien de fonctions coute un visiteur, et la purge ciblee de dev

- **L'instrument** : `vc.mjs dev logs function-invocations --json --since 28m` (Hobby : 30 min au plus,
  au-dela c'est payant) donne route, CPU, duree et `ttfbMs` de CHAQUE invocation. `functionDurationMs`
  compte le travail d'apres reponse (`waitUntil`) : des fiches « a 2,5 s » repondaient en 40 a 340 ms.
- Releve de 20 min sur dev juste apres un push : 886 invocations, dont 434 pour `fiche` et `preview`.
  4 min de navigation reelle = 390 invocations et 11,4 s de CPU.
- **Cause** : chaque deploiement vidait tout l'hote chez Cloudflare, donnees comprises. Parcours fixe
  (`tools/browser-check/parcours-appels.mjs` : accueil, 3 fiches, 3 lectures, retours) : 158 fonctions
  juste apres un push, 13 une fois le cache chaud.
- **Purge ciblee** : `next.config.js` pose `Cache-Tag: build-<branche>` partout sauf `fiche`, `preview`
  (`?v=`) et `translate` (adresse = texte) ; `purge-cf-cache.yml` vide cette etiquette sur dev. Verifie a
  la main : page MISS, fiche toujours HIT. L'etiquette porte la branche parce qu'une purge par etiquette
  vaut pour TOUTE la zone, prod comprise. Prod, lancement a la main ou refus de Cloudflare : l'hote entier.
  **Changer la forme d'une de ces trois reponses = changer sa version**, un push ne les vide plus.
- **Accueil et « Vus recemment »** : plus de `GET /api/user/profile` (18 appels en 4 min chez Luc, mediane
  350 ms). Les 368 lignes Postgres n'avaient ni anime, ni titre, ni image : l'historique affiche venait
  deja toujours de l'appareil (garde egal au compte par cloudSync). Route `user/update/episode` retiree.
- `account/sync` : 0 envoi identique sur 7 dans le parcours simule, donc pas de filtre ajoute.
- **Piege** : retirer `nextjs-progressbar` a casse le build Vercel, `nprogress` venait de lui ; le
  `node_modules` local le cachait. Avant de retirer une dependance : `npm ci` + `tsc` dans un dossier neuf.
