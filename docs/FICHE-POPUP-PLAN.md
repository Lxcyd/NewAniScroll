# La fiche anime en pop-up, sur tout le site : plan (04/12/2026)

Objectif de Luc : un clic sur un anime n'ouvre plus une nouvelle page mais une
pop-up quasi plein écran au-dessus de la page en cours, avec une croix pour
revenir. Elle doit s'ouvrir quasi instantanément, avec la bonne bannière en
bonne qualité dès la première image, sans alourdir la page d'accueil.

Essai existant : `/fr/lab/fiche-popup` ([pages/en/lab/fiche-popup.tsx](../pages/en/lab/fiche-popup.tsx), dev
seulement). Les 20 styles à comparer : https://claude.ai/artifact/M8ZyJP4qCP9ip9Psij3ZBP

---

## 0. Choisir le style (Luc)

Le canevas compare 16 styles bureau et 4 téléphone. Les deux questions qu'il
tranche :

1. **Quelle part de l'écran ?** Tous les styles prennent ≥ 85 % de la surface.
   Ceux qui laissent voir un bord de la page dessous (02, 04, 05, 09, 12, 16, 17,
   20) disent « tu es toujours sur l'accueil » sans un mot ; le plein écran pur
   (01, 07, 13, 18, 19) gagne 5-10 % de place mais doit le DIRE (barre « Retour à
   l'accueil », pilule « Fermer la fiche »).
2. **Comment montrer la sortie ?** Une croix seule ne suffit pas en plein écran.
   Ce qui se lit le mieux : un mot (« Fermer », « Retour à l'accueil ») à côté
   de l'icône, placé là où l'œil arrive (haut gauche comme un retour, ou bas
   centre sous le pouce), plus la page dessous visible quand c'est possible.

Recommandation : **05 (pile, l'accueil recule)** au bureau et **17 (feuille +
poignée)** au téléphone. On voit la page dessous, le geste de fermeture est
naturel (glisser vers le bas, Échap, clic sur le bord), et la fiche garde 95 %
de la largeur. Dans les deux cas, garder aussi le Retour du navigateur.

---

## 1. Où passe le temps aujourd'hui (constaté dans le code)

| Étape | Aujourd'hui |
| --- | --- |
| Données de la fiche (`/_next/data/<build>/en/anime/<id>.json`) | ~70-75 Ko pour un gros titre ; parties au survol (150 ms) ou à l'appui |
| Code de la fiche | chunk de la page + chunk `InfoPageMobile` à part |
| Bannière | choisie par `resolveHeroBanner` (AniList si ≥ 1700×350, sinon TMDB `w1280`) |
| Couverture | `extraLarge` (460×636, ~84 Ko) dans la fiche ; `large` (230 px) partout ailleurs |
| Logo du titre | fanart.tv via wsrv.nl : 1er appel d'une image ~5 s, puis 0,16 s |
| Coupure à chaque déploiement | tout le cache Cloudflare est vidé, `/_next/data` change d'URL (build id) |

### Pourquoi « mauvaise qualité » ou « pas la bonne bannière »

1. **L'accueil (héros) prend TMDB d'abord** (`tmdb.backdrop || bannerImage`,
   [pages/en/index.tsx:184](../pages/en/index.tsx)), la fiche prend AniList d'abord. Depuis le héros, la
   fiche montre TOUJOURS une autre image.
2. **L'aperçu de chargement étire la couverture 230 px** en bannière quand il
   n'a pas encore la bannière (`peek.banner || peek.cover`, [AnimeSkeleton.tsx](../components/shared/route-skeletons/AnimeSkeleton.tsx)) :
   c'est l'image floue. Fréquent au téléphone (pas de survol).
3. **Couverture en deux temps** : `large` (230 px) dans l'aperçu, puis
   `extraLarge` dans la fiche.
4. **Les copies de l'aperçu de survol vivent plus longtemps** (24 h + 24 h, et
   la mémoire de l'onglet sans fin) que celles de la fiche (6 h + 24 h) : une
   bannière changée s'affiche ancienne puis nouvelle.
5. **TMDB `w1280`** étiré sur un écran de plus de 1440 px : légèrement mou.
6. **La barre de navigation change de couleur** après coup (`/api/v2/banner-tone`
   mesuré après l'arrivée de la bannière).
7. Logo : premier passage par wsrv.nl ~5 s.

---

## 2. Le principe : deux étages de données

Précharger la fiche ENTIÈRE de chaque carte visible serait lourd (70 Ko × ~70
cartes = ~5 Mo de JSON par visite de l'accueil). Mais pour que l'ouverture
PARAISSE instantanée, il suffit d'avoir **le haut de la fiche** : bannière,
couverture, logo, titre, genres, note, format, épisodes, synopsis. Environ 1 Ko
par titre.

- **Étage 1, le haut de fiche** : préchargé pour toutes les cartes visibles.
  Il existe déjà en grande partie : `/api/v2/preview/<id>` est déjà demandé pour
  chaque carte visible ([lib/preview/viewportPrefetch.ts](../lib/preview/viewportPrefetch.ts)), avec la bannière
  résolue, et sa bannière est déjà téléchargée. Il lui manque la couverture
  `extraLarge`, le logo et le ton de la bannière.
- **Étage 2, la fiche complète** : au survol (150 ms), à l'appui, à l'ouverture,
  et au repos pour les 6 premières cartes visibles seulement.

À l'ouverture, la pop-up peint tout de suite le haut de fiche (images déjà
décodées) ; les onglets et le reste arrivent sous la ligne de flottaison sans que
rien ne bouge.

---

## 3. Coûts : précharger le haut de fiche de tout ce qui est visible

Volume : l'accueil montre ~83 titres à un visiteur anonyme (8 héros + 5
carrousels × 15), dont ~55-70 distincts ; jusqu'à ~160 pour un compte connecté
(listes perso).

### Par requête `/api/v2/preview/<id>` qui manque le cache Cloudflare

| Ressource | Coût | Remarque |
| --- | --- | --- |
| Vercel | 1 invocation courte | réponse ~1 Ko |
| Turso | ~3 lignes (anime, tmdb_images_cache, bannerSize) | +1 avec le logo (requête `LIMIT 1`, à mesurer avec `queryCost`) |
| Upstash | 0 | sauf si la ligne Turso est périmée : 1-2 commandes |
| AniList | 0 | sauf ligne Turso périmée : 1 point |

Le cache Cloudflare garde la réponse 24 h : un titre ne coûte qu'une fois par
jour et après chaque déploiement, quel que soit le nombre de visiteurs.

### Estimation mensuelle (hypothèses, pas des mesures)

Hypothèse : 2 000 titres distincts vus par jour. Chaque titre manque le cache 2
fois par jour pour le haut de fiche (expiration à 24 h, déploiement). La fiche
complète expire au bout de 6 h et a 2 variantes (bureau et `__m=1`) : on compte
4 manques par jour. Cela donne ~120 K manques par mois pour le haut de fiche et
~240 K pour la fiche complète.

| Compteur | Plafond | Haut de fiche pour tout le visible | Fiche complète pour tout le visible |
| --- | --: | --: | --: |
| Turso (lignes lues) | 500 M | ~0,5 M (0,1 %) | ~3-4 M (< 1 %) ; One Piece seul lit 208 lignes de fanarts |
| AniList (points) | 30 / min | ~0 : c'est la base Turso qui répond | 0 si Redis et Turso sont chauds ; jusqu'à ~30 points par franchise froide (chaînes de saisons) |
| Upstash (commandes) | ~500 K | négligeable | **~250-500 K, soit le mois entier** |
| Vercel Fluid CPU | 4 h | négligeable (une lecture en base) | **à 0,1 s par rendu, ~6-7 h : au-dessus du plafond** |
| Données côté visiteur | — | ~70 Ko de JSON ; les bannières (~3 Mo) sont déjà téléchargées aujourd'hui | ~5 Mo de JSON par visite de l'accueil |

Conclusion : **précharger le haut de fiche de tout ce qui est visible est
réalisable et quasi gratuit** (base Turso, pas de jetons AniList). Précharger
la fiche complète de tout ce qui est visible ne l'est pas : on garde celle-ci
au survol et à l'appui.

Mesuré en local le 04/12/2026 : précharger aussi les 6 premières cartes
visibles a vidé les 30 points AniList de la minute dès le premier chargement
(une fiche froide = plusieurs appels AniList), et le catalogue suivant a pris
un 429. Ce budget est partagé par tout le serveur : en prod, quelques visiteurs
simultanés suffiraient. Ce préchargement à la vue est retiré.

À MESURER avant d'élargir l'étage 2 : le temps CPU d'un rendu de fiche manqué
(`makeTimer` de la page envoie déjà ses étapes en Server-Timing) sur une dizaine
de titres froids.

Pas d'appel AniList depuis le navigateur pour ça : chaque visiteur dépenserait
ses propres points (30/min par IP) et rien ne serait mis en cache.

---

## 4. Les chantiers, dans l'ordre

### A. Images (gain visible tout de suite, sert aussi la fiche normale)
1. Une seule règle de bannière partout : le héros de l'accueil passe par
   `resolveHeroBanner`, comme la fiche et l'aperçu.
2. L'aperçu de chargement n'étire plus jamais la couverture : à défaut de
   bannière, un fond tiré de `coverImage.color` (déjà dans les données de
   carte), puis la vraie bannière en fondu.
3. Couverture sans double téléchargement : l'aperçu affiche la `large` déjà en
   cache, et la fiche pose `extraLarge` PAR-DESSUS une fois décodée (pas de
   remplacement visible).
4. TMDB en `srcset` (`w780` téléphone, `w1280`, `original` au-delà de 1440 px).
5. Le ton de la bannière (`banner-tone`) calculé côté serveur et rendu avec le
   haut de fiche : plus de changement de couleur de la barre.
6. Logos : préchauffés au même moment que la bannière, pour sortir des ~5 s du
   premier passage wsrv.
7. Après chaque vidage Cloudflare : réchauffer `/api/v2/preview` des titres de
   l'accueil, en plus du HTML (`tools/cache/warm-pages.mjs`). Environ 70 appels
   par déploiement.

### B. Le haut de fiche (étage 1)
1. `/api/v2/preview/<id>?v=3` : ajouter `coverImage.extraLarge`, le logo choisi
   (même `pickTitleImage` que la fiche, requête fanarts `LIMIT 1`, coût mesuré
   par `queryCost` et ajouté à `query-cost.mjs`), le ton de la bannière, le
   synopsis.
2. `AnimeSkeleton` devient un vrai haut de fiche : logo, genres, note, boutons,
   synopsis, aux cotes exactes du Hero (PC et téléphone). À l'arrivée de la fiche
   complète, rien ne bouge.

### C. La pop-up partout
1. Dans `_app.tsx`, un écouteur unique intercepte les clics sur les cartes
   d'anime (`data-anime-preview`, déjà posé partout) et ouvre la pop-up au lieu
   de naviguer. Le code de la pop-up (~3 Ko) part au repos ; le code de la fiche
   est le MÊME chunk que la navigation normale, donc la page d'accueil ne s'alourdit
   pas.
2. Une URL partageable : `/fr/anime/<id>` poussée dans l'historique. Un
   rechargement ou un lien direct donne la vraie page (rendu serveur, SEO
   inchangé). Retour du navigateur, Échap, la croix et le clic à côté ferment.
3. La page dessous garde son défilement et son état : c'est le gain principal
   par rapport à une navigation.
4. À traiter : `useRouter()` dans la fiche (Hero, RelationsGraph, la page)
   renverrait la route de la page dessous. Il faut un `RouterContext` local qui
   présente `/en/anime/[...id]` avec `query.id`. Un lien de la fiche vers un autre
   anime (relations, recommandations) remplace le contenu de la pop-up ; un lien
   vers la lecture ferme la pop-up et navigue. Il faut aussi : piège du focus,
   restauration du focus sur la carte, et compter les vues (analytics) à la main.
5. Interrupteur dans les réglages, pour comparer pop-up et page pendant le rodage.

### D. Le préchargement (étage 2)
- Garder le survol (150 ms) et l'appui.
- ~~Au repos : les 6 premières cartes visibles~~ : retiré le 04/12/2026, il
  vidait le budget AniList du serveur (voir § 3). À reconsidérer seulement si
  la fiche cesse d'appeler AniList quand Turso a le titre.
- **Fait le 04/12/2026 autrement : le paquet de fiches.** `/api/v2/fiche-bundle`
  sert la fiche complète (+ traduction, relations, ton) de 12 cartes en une
  requête, sans AniList (Redis puis Turso `IN`, garde `lib/anilist/offline.ts`).
  Les titres qu'il ne peut pas servir hors ligne gardent survol/appui. Voir
  devlog/site.md.
- Ce qui est préchargé est donné au routeur (`router.sdc`, déjà fait par
  `warmAnimeData`) : une vraie navigation en profite aussi.

### E. Plus tard : les autres pages
Même mécanique pour le profil d'un membre et le planning, une fois la fiche
rodée. La recherche et la lecture restent des pages.

---

## 5. Mesurer

- Avant / après : `tools/browser-check/perf-measure.mjs` (accueil et fiche,
  bureau et téléphone en 4G lente).
- Nouveau : temps du clic jusqu'à la bannière peinte dans la pop-up (CDP, trois
  cas : titre froid, titre survolé, titre déjà ouvert). Objectif : moins de
  100 ms quand le haut de fiche est préchargé.
- Coût : `queryCost` sur la requête logo ; rapport `usage-monitor` (Turso par
  base, Upstash) une semaine après la mise en ligne sur dev.
- Tous les tests navigateur se font sur dev.aniscroll.com.
