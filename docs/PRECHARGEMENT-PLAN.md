# La fiche en pop-up instantanée sur tout le site : plan (validé le 04/12/2026)

## Contexte

Le lab `/fr/lab/fiche-popup` ouvre la vraie fiche par-dessus une grille en
~60-180 ms. Il y arrive en préchargeant les fiches complètes par lots de 12
(`/api/v2/fiche-bundle`, sans AniList).

Luc veut :
- la **pop-up partout** sur le site (décidé) ;
- un préchargement page par page ;
- un clic qui prend la priorité sur tout le reste ;
- un ordre de chargement réfléchi ;
- les onglets et les liens internes préchargés avec mesure ;
- un graphe réduit par défaut, avec le fil rose de la première à la dernière
  saison.

Priorités : **1. les quotas** (Vercel 4 h de CPU et 1 M d'invocations par mois,
Turso 500 M lignes, Upstash ~500 K commandes, AniList 30 points/min) ;
**2. moins de 200 ms** du clic à la fiche peinte.

## Ce que la revue a changé par rapport à la v1 (et pourquoi)

Mesuré le 04/12 :
- une fiche = **6 Ko compressés** (props 4,6 Ko + arbre 1,2 Ko + traduction) ;
- bannière **200-360 Ko**, couverture **125 Ko**, temps CDN 0,1-0,3 s.

1. **Unité de cache = UN titre, plus un lot de 12.**
   - Un même anime apparaît sur l'accueil, le catalogue, la recherche, le
     profil, les recommandations et le graphe. Avec des lots, chaque
     composition est une clé Cloudflare différente : les tendances se réordonnent
     toutes les heures, et les listes personnelles sont uniques à chaque
     visiteur. Le même titre est donc rebâti N fois, et chaque manqué est une
     invocation Vercel.
   - Par titre, la clé est la même partout et pour tout le monde :
     `/api/v2/fiche/<id>?lang=fr&v=1`.
   - Vercel ne voit qu'un manqué par titre et par durée de vie, quel que soit
     le nombre de pages ou de visiteurs. Les requêtes servies par Cloudflare
     (offre gratuite) ne coûtent rien.
   - 100 petites requêtes passent sans problème en HTTP/2. Le client les
     limite à 4-6 en parallèle, dans l'ordre de priorité.
2. **Pas de `/_next/data` comme source de préchargement**, même s'il est déjà
   rangé par titre :
   - son URL contient l'id de build, donc tout le cache meurt à chaque
     déploiement ;
   - à froid, il appelle AniList ;
   - il ne contient ni la traduction, ni le ton, ni l'arbre ;
   - `/fr` et `/en` sont deux entrées de cache.

   La nouvelle route a une version fixe (`v`), tourne hors ligne et a le même
   contenu que le paquet. Elle reste donnée au routeur pour qu'une vraie
   navigation en profite aussi.
3. **Images : seulement à l'intention, jamais pour tout le visible.**
   - Le lab préchargeait bannière, couverture et logo de chaque fiche du lot :
     ~0,5 Mo par titre, **~50 Mo** pour l'accueil, en concurrence avec le clic.
   - Désormais : données pour tout le visible (600 Ko pour 100 cartes) ; images
     au **survol de 80 ms** (bureau) et à l'**appui** (téléphone). Un survol
     précède le clic de 200-500 ms, et une bannière arrive en 0,1-0,3 s.
   - En plus, sur bureau et au repos, les images des ~4 cartes au centre de
     l'écran.
   - **Jamais d'image en basse qualité** (Luc) : pas de couverture floutée ni
     de petite taille étirée à la place de la bannière. Si elle n'est pas
     décodée au clic, la pop-up attend jusqu'à 150 ms (comme le lab). Au-delà,
     elle peint la couleur dominante seule, et la vraie bannière arrive en
     fondu, en pleine qualité.
4. **L'arbre des relations n'est dans la fiche que s'il est petit**
   (≤ 25 nœuds). Sinon il est demandé à l'approche du graphe, comme
   aujourd'hui (une entrée Cloudflare par id, 24 h). One Piece n'alourdit plus
   les préchargements.
5. **Levier gardé en réserve, pas fait maintenant** : faire bâtir les fiches
   des titres chauds par le cron GitHub et les ranger dans Cloudflare R2.
   L'origine Vercel sortirait alors entièrement du chemin de lecture. À
   déclencher seulement si les mesures de l'étape 1 montrent que les manqués
   pèsent sur le CPU Vercel. Ça coûte : de l'exécution TypeScript dans le cron,
   et un compte R2.

---

## Étape 0 — Point de retour
1. `git fetch`, puis `git log origin/dev..dev` : lire ce qui part (règle du
   03/12), puis `git push origin dev` (décidé par Luc).
2. Tag local `avant-prechargement`.

## Étape 1 — Serveur : une fiche par titre, sûre et bon marché

Fichiers : nouveau `pages/api/v2/fiche/[id].ts` (logique sortie de
`pages/api/v2/fiche-bundle.ts`), `lib/anime/ficheProps.ts`,
`lib/anilist/offline.ts`, `lib/db/fanarts.ts`, `tools/turso/query-cost.mjs`.

1. **Hors ligne complet** : Jikan (`getMalMeta`), TMDB et ani.zip
   (`getTmdbAnimeImages`) et `isBannerLowRes` passent par `blockedCalls()`. Une
   copie absente renvoie « manquant » (404 court, `no-store`). Restent :
   Google (traduction) et le ton, qui gardent le budget de 350 ms et
   `waitUntil`.
2. **Fanarts légers** :
   - la fiche n'a besoin que des nombres et du logo choisi : `COUNT … GROUP BY`
     + `LIMIT`, au lieu de toutes les lignes (One Piece : 208 lignes, objectif
     moins de 20) ;
   - même fonction pour la page et la route ; mesuré avec `queryCost` et
     plafonné dans `query-cost.mjs` ;
   - à vérifier : la fiche ne lit que `fanartsMeta` et `initialTitleImage`.
3. **Cache** :
   - en-têtes bord : **24 h** + SWR 7 j pour un titre terminé, **1 h** + SWR 1 h
     pour un titre en diffusion ;
   - copie Redis `fentry:v1:<lang>:<id>` pour survivre au vidage Cloudflare
     de chaque déploiement : un manqué Cloudflare coûte 1 GET Upstash au lieu
     d'un rebâtissage.
4. **Garde-fous** :
   - limite par IP (`memoryThrottle`, `lib/auth/throttle.ts`) ;
   - `lang` limité aux langues du site ;
   - 429 au-delà de la limite ; le client ralentit.
5. **Mesure avant toute ouverture** : CPU par manqué (`process.cpuUsage` dans
   `Server-Timing`), lignes Turso, commandes Redis.
   - **Seuil pour continuer : moins de 15 ms de CPU par fiche manquée.**
   - Réparer la clé de l'API de gestion Upstash (401 depuis septembre) pour avoir
     le total réel.
6. `fiche-bundle` reste pour le lab, puis disparaît quand le lab passe sur
   `lib/fiche/`.

## Étape 2 — Client : `lib/fiche/` (le moteur, sorti du lab)

`lib/fiche/store.ts` (fiches en mémoire, remises au routeur),
`lib/fiche/scheduler.ts`, `lib/fiche/sheet.tsx`.

1. **Une seule file pour tout le site**, par priorité :
   - **P0** : la fiche cliquée (données, code, bannière, couverture, logo) ;
   - **P1** : données des cartes à l'écran (vues 300 ms) ;
   - **P2** : images des cartes avec intention (survol, appui, centre de
     l'écran au repos) ;
   - **P3** : données des cartes à moins d'un écran ;
   - **P4** : onglets de la fiche ouverte ;
   - **P5** : liens de la fiche ouverte.
2. **Clic ou appui = mode premier plan** :
   - plus aucune tâche sous P0 ne démarre ;
   - les requêtes de données en vol continuent (6 Ko, le serveur les met en
     cache de toute façon) ;
   - les images en vol perdent leur priorité ou sont abandonnées (source vidée) ;
   - la file reprend quand la fiche est peinte et que le navigateur est au
     repos.
3. **Budget par page** : au plus **120 fiches** préchargées par page vue.
   Au-delà, survol et appui seulement. Rien en économie de données ni en 2G.
   Sur une liste de 2 000 titres, seul ce qu'on regarde coûte.
4. **Les manquants** : la fiche au survol ou à l'appui par `/_next/data` (comme
   aujourd'hui). Jamais de rendu AniList automatique (le `warmMissing` du lab
   est retiré). C'est le cron (étape 8) qui les supprime à la source.
5. **Remise au routeur** : chaque fiche reçue va dans `router.sdc` (forme
   `handToRouter`, `lib/navigation/warmAnimeData.ts`, URL `__m=1` sur
   téléphone), gardée 30 min.
6. **Téléphone** : on précharge aussi les données des cartes vues
   (`viewportPrefetch` n'est aujourd'hui actif que sur bureau). Les images ne
   partent qu'à l'appui.

## Étape 3 — La pop-up sur tout le site

Fichiers : `pages/_app.tsx`, `lib/fiche/sheet.tsx` (feuille + `HeroHead` du
lab), `pages/en/anime/[...id].tsx`.

1. **Un écouteur global de clics** :
   - il intercepte `a[href]` vers `/(en|fr)/anime/<id>` ;
   - pas avec Ctrl, Cmd, Maj ou le clic du milieu, ni quand `clickTarget` vaut
     « lecture » ;
   - la feuille est montée au premier clic (son code part au repos ; la fiche
     utilise le même chunk que la navigation).
2. **Repris du lab** : URL poussée (état `__N` + `labPopup`), Retour, Échap et
   ✕, liens vers un autre anime dans la feuille, page dessous figée puis rendue
   à son défilement, fondu de 160 / 120 ms, Inter chargée d'avance, vrai Hero et
   vrai graphe avant la fiche.
3. **À ajouter** :
   - un `RouterContext` local (`/en/anime/[...id]`, `query.id`) pour que la fiche
     ne voie pas le routeur de la page dessous ;
   - le piège du focus ;
   - les vues comptées ;
   - `<Head>` de la fiche pendant l'ouverture ;
   - un lien vers la lecture ferme la feuille et navigue ;
   - un rechargement ou un lien direct donne la vraie page (SEO inchangé).
4. **Téléphone** : la même feuille ; `InfoPageMobile` chargé avec la fiche.
   Synopsis : une seule fonction pour `MOverview` et le serveur
   (`lib/anime/synopsis.mjs`), sinon la traduction amorcée est ratée.
5. **Interrupteur** dans les réglages, « Fiches en pop-up » : activé sur dev,
   pour comparer.

## Étape 4 — Pages, une par une (mesure avant / après, Luc valide chacune)

| # | Page | Préchargé | Notes |
| - | --- | --- | --- |
| 4.1 | Accueil | données du héros (8) + rangées vues | ~70 fiches, ~420 Ko, toutes communes à tous les visiteurs |
| 4.2 | Fiche : recommandations | étape 6 | — |
| 4.3 | Catalogue | page affichée + suivante à l'approche du bas | — |
| 4.4 | Recherche | résultats vus | — |
| 4.5 | Planning | jour affiché ; `previewAnchor` sur la vue en frise | jamais la semaine entière |
| 4.6 | Profil, ma liste | lignes vues 300 ms, plafond 120 ; `previewAnchor` sur les 3 vues de `ProfileList` | une liste de 2 000 titres ne coûte que ce qu'on regarde |
| 4.7 | Découvrir, palette, lecture, notifications | appui et survol seulement | — |

## Étape 5 — Onglets de la fiche ouverte (P4, après le haut de fiche, au repos)

- **Personnages** : préchargés (1 ligne Turso, Cloudflare 12 h).
- **Épisodes** : déjà préparés par la préparation du lecteur ; `episode-meta`
  (Jikan, 7 j) préchargé.
- **Notes** : au survol de l'onglet seulement. Le préchargement a été retiré
  exprès en septembre.
- **Illustrations** : la liste (`/api/v2/fanarts`, 1 h), pas les images ; les 6
  premières vignettes au survol de l'onglet ; Wallhaven jamais d'avance.

## Étape 6 — Liens de la fiche ouverte (P5)

1. **Recommandations** :
   - données au repos, après les onglets (≤ 25 fiches, déjà en cache commun) ;
   - `MRecs` (téléphone) reçoit `previewAnchor` et `clickTarget`.
2. **Graphe, seulement à l'intention** :
   - la souris reste 1,5 s dans le plateau, ou il est déplacé, zoomé ou passé
     en plein écran (`onPointerEnter` + minuterie sur `canvasRef`,
     `touchedView`, `open`) ;
   - **≤ 24 cartes visibles** : on précharge leurs données ; **au-delà** (One
     Piece, Fate) : la carte survolée 150 ms seulement ;
   - les cartes ouvrent la pop-up (l'écouteur global les prend).

## Étape 7 — Le graphe des relations (indépendant : peut passer en premier)

Fichiers : `lib/anilist/franchiseTree.ts`, `franchiseTreeVersion.ts`,
`components/anime/v2/RelationsGraph.tsx`.

1. **Plus de ponts par les clips** :
   - un `format MUSIC` devient une feuille (comme les mangas) ;
   - `rootOf` ne choisit que les formats principaux ;
   - `FRANCHISE_TREE_V` passe à 6. Les arbres sont de toute façon remarchés
     toutes les 24 h : à pousser hors d'un jour de lot.
2. **Par défaut, la franchise proche** :
   - la ligne principale (SEQUEL entre formats principaux, dans les deux sens) ;
   - plus ce qui y est accroché en un saut (SIDE_STORY, PARENT, CONTAINS,
     SUMMARY, COMPILATION, SEQUEL vers un spécial ou un OVA) ;
   - sans MUSIC ;
   - une puce « Toute la franchise » rend la vue actuelle ;
   - l'Apothicaire : les 3 saisons + les spéciaux.
3. **Fil rose de la 1re à la dernière saison** :
   - `chainStart` remonte les SEQUEL entre formats principaux (le plus long
     chemin, protégé contre les boucles) ;
   - il sert de graine à `dist`, `reach` et `order` ;
   - `selected` ne garde que l'anneau « vous êtes ici » ;
   - hors de la ligne principale (spécial, OVA) : comportement actuel.

## Étape 8 — Les manquants supprimés à la source (cron GitHub, 0 Vercel)

Dans `refresh-cache.mjs`, un passage garde au chaud les titres de l'accueil,
des tendances et de la saison :
- copie `anime` dans Turso ;
- `season_cache` ;
- `malMeta` ;
- `tmdb_images_cache`.

Le cron a son propre budget AniList (autre IP que Vercel) ; arrêt après 10
échecs de suite. Ces titres ne sont plus jamais « manquants ».

## Étape 9 — Images : le format le plus léger, sans aucune perte de qualité

Mesuré le 04/12 :

| Image | Aujourd'hui | Constat |
| --- | --- | --- |
| Bannière AniList (1900×400) | JPEG 358 Ko | AniList ne sert que du JPEG ; wsrv bloque son domaine ; Cloudflare Images est limité à 5 000 variantes par mois. Réencoder un JPEG = perte. **On sert la source telle quelle.** |
| Bannière TMDB | `w1280`, déjà en WebP par négociation (188 Ko au lieu de 210 Ko en JPEG) | **Étirée et floue au-delà de 1280 px** d'écran. |
| Couverture AniList `extraLarge` | JPEG 125 Ko | Source ; on la garde. |
| Logo (fanart.tv) | AVIF par fanart-proxy (5 000 par mois), puis wsrv **WebP q85 avec perte** | Perte inutile sur un PNG transparent. |
| Émojis du site (`public/emojis/anime`) | 252 PNG/GIF, 19 Mo, jusqu'à 1,3 Mo pièce | Affichés en petit ; des fichiers bien trop gros. |

1. **TMDB en `srcset`** (`lib/images/heroBanner.ts`, Hero, `HeroHead`) :
   `w1280` jusqu'à 1280 px réels (largeur × densité de pixels), `original`
   (1920×1080, 322 Ko en WebP) au-delà. C'est un **gain** de qualité sur les
   grands écrans. Le préchargement à l'intention prend la même taille que celle
   que le Hero choisira.
2. **Logos sans perte** (`lib/images/imgProxy.ts`) : wsrv en WebP **sans
   perte** au lieu de q85. Mesurer la taille sur 10 logos avant de basculer.
   Si le gain est inférieur à 10 % par rapport au PNG d'origine, servir le PNG
   (via le proxy).
3. **Émojis** : script hors ligne (`tools/images/`).
   - Redimensionnés à 2× leur plus grande taille d'affichage (à relever dans le
     code ; invisible à l'écran, même en haute densité).
   - Convertis en **WebP sans perte**, et WebP animé sans perte pour les GIF.
   - Les originaux restent dans git.
   - Vérification : comparaison pixel à pixel à la taille d'affichage.
4. **Fonds vidéo** (`public/fonds/*.webm`, jusqu'à 24 Mo) : hors du chemin de
   la fiche. Ce chantier est noté à part (règle « jamais raccourcir » : un
   réencodage est permis, une coupe jamais).
5. **Pas d'optimisation d'images par Vercel** (`images.unoptimized: true`
   reste) : elle facture des transformations et contournerait les CDN des
   sources.

## Le budget, en chiffres (à confirmer à l'étape 1.5)

Hypothèse : 2 000 titres distincts vus par jour ; titres terminés 24 h,
titres en diffusion 1 h ; 2 variantes (bureau, téléphone).

- **Vercel** : environ 2 000 × 2 × (1 à 4) manqués par jour, soit
  **≤ ~16 K invocations par jour, < 50 % du million mensuel au pire, ~10-15 %
  attendu**. À 15 ms de CPU chacun : ~2 h par mois au pire. C'est le compteur
  qui décide du levier R2.
- **Turso** : ~10 lignes par fiche bâtie (avec les fanarts légers) → **< 5 M
  par mois (1 %)**.
- **Upstash** : 1 GET par manqué Cloudflare, et 1 SET + 1 MGET par rebâtissage.
  Environ 50 K par mois à confirmer : il faut l'API réparée.
- **AniList** : 0 (la route est hors ligne, le cron réchauffe).
- **Visiteur** : ~420 Ko de données pour l'accueil ; les images seulement à
  l'intention.

**Seuil d'arrêt** : plus de 10 % d'un compteur mensuel en une semaine
(`usage-monitor`, `infra-health`) → retour au survol seul pour la page en
cause.

## Vérification

- **Vitesse** : script CDP du clic jusqu'à la fiche peinte (fiche préchargée,
  carte jamais vue, fiche depuis une fiche), bureau et téléphone en 4G lente.
  Objectif : **< 200 ms**.
- **Priorité au clic** : clic pendant le préchargement de l'accueil ; mesurer
  le temps de la fiche cliquée et les tâches lancées après le clic (0
  attendu).
- **Stabilité** : positions des textes image par image ; rien ne bouge.
- **Coûts** :
  - `node tools/turso/query-cost.mjs` ;
  - `Server-Timing` (CPU) et `x-bundle` ;
  - `[redis-cmd]` dans `vercel logs` ;
  - `usage-monitor` le lendemain de chaque page ouverte.
- **Hydratation** : `tools/browser-check/hydration-check.mjs` sur une fiche
  normale à chaque étape.
- **Tests navigateur** : sur dev.aniscroll.com, une page à la fois.
