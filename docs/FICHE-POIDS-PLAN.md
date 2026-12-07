# La fiche anime : poids et mémoire, plan (07/12/2026)

Demande de Luc : alléger la page d'info, et que les pages précédentes ne
restent pas « par-dessous » à ralentir la page, **sans ralentir le
chargement**. Chaque chantier ci-dessous dit pourquoi il n'ajoute aucune
attente, et comment le mesurer avant et après.

## État au 07/12/2026 (soir)

| Chantier | État |
| --- | --- |
| A. Page dessous endormie | ✅ fait (`503fd392`) : `content-visibility: hidden` après le fondu, vidéos muettes arrêtées, héros suspendu (`setUnderAsleep`) |
| B. Plafond mémoire | ✅ fait (`503fd392`, `a133944b`) : LRU de 40 fiches, routeur à l'intention seulement, plus de re-parse |
| C. Données allégées | ✅ fait (`51c6abd0`) : One Piece 75,7 → 32,2 Ko (11,3 → 5,7 Ko br), Frieren 23,8 → 16,8 Ko ; `FICHE_V` 2 |
| D. CSS bloquant | ⏸️ **pas fait, volontairement** — voir §D « Pourquoi pas maintenant » |
| E. Rendu de la fiche | ⏸️ **mesuré, rien à gagner** — voir §E |
| F. JS commun | à faire en CI |

Vérifié au CDP sur dev (accueil → fiche → croix) : page dessous en
`content-visibility: hidden`, barre du héros en pause, **0 image** téléchargée
en 10 s de fiche ouverte (une bannière de 250-350 Ko toutes les 8 s avant),
défilement rendu exact (900 px), `router.sdc` 15 → 1 copie à l'ouverture,
34 fiches préchargées sur l'accueil : 183 → 134 Ko.

---

## 0. Ce qui est gardé en mémoire aujourd'hui (constaté dans le code)

| Quoi | Où | Combien de temps | Verdict |
| --- | --- | --- | --- |
| **Les fiches précédentes** (fiche ouverte depuis une fiche) | — | rien : la feuille ne monte qu'UNE fiche à la fois (`<Page key={openId}>`, [FicheSheet.tsx:728](../components/fiche/FicheSheet.tsx)). Retour la remonte depuis ses données | ✅ pas d'empilement dans le DOM |
| **La page sous la fiche** (accueil, recherche…) | `#__next`, figé en `position: fixed` ([FicheSheet.tsx:294](../components/fiche/FicheSheet.tsx)) | tant que la fiche est ouverte | ⚠️ **entière et vivante** : le carrousel du héros avance toutes les 8 s ([index.tsx:479](../pages/en/index.tsx)), télécharge la bannière suivante (250-350 Ko), sa barre de progression s'anime ; le navigateur continue de la mettre en page et de la peindre |
| **Les données des fiches préchargées** | `ready` ([lib/fiche/store.ts](../lib/fiche/store.ts)) **et** `router.sdc` ([warmAnimeData.ts:handFicheToRouter](../lib/navigation/warmAnimeData.ts)) | 30 min chacune | ⚠️ **sans plafond de nombre** : jusqu'à 360 fiches préchargées par page vue (120 + 240), et le compteur repart à zéro à chaque page. Chaque fiche est gardée **trois fois** : l'objet de `ready`, le texte JSON re-sérialisé, et un second objet re-parsé pour le routeur |
| Les images décodées | `decoded` (store.ts) | toute la session | mineur : des promesses résolues ; le navigateur gère seul son cache d'images |
| Le CSS de la fiche | `<style data-fiche-css>` | toute la session | normal (une seule copie) |

Ordre de grandeur, mémoire de l'onglet : une fiche moyenne fait 25-75 Ko de
JSON, soit ~3× en objets JS. Trois copies ≈ 200-500 Ko par fiche ; **70 fiches
préchargées sur l'accueil ≈ 15-35 Mo**, et ça s'additionne d'une page à
l'autre pendant 30 min. Sur un téléphone d'entrée de gamme, c'est ce qui finit
par rendre l'onglet lourd (ramasse-miettes plus longs, onglet tué en arrière-plan).

## 1. Ce que pèse la fiche (mesuré sur dev le 07/12, une passe)

| | One Piece (21) | Frieren (154587) |
| --- | --: | --: |
| HTML | 192 Ko brut / **22 Ko br** | 120 Ko / 15,5 Ko br |
| dont données (`__NEXT_DATA__`) | **76 Ko** / 11,5 Ko br | 24 Ko / 5,2 Ko br |
| dont balisage | ~116 Ko | ~95 Ko (795 balises, 70 SVG en ligne = 14 Ko) |
| `/api/v2/fiche` (préchargement) | — | 28,5 Ko / 5,8 Ko br |

Données de One Piece, poste par poste : `relations` **38,7 Ko** (65 liens, chacun
avec bannière, deux tailles de couverture, trois titres), `tags` **14,6 Ko** (72
tags avec leur description complète), `bonusFilms` 6,9 Ko, `recommendations`
5,8 Ko, `externalLinks` 2,7 Ko.

Code et style chargés par la fiche (br) :

| Fichier | br | brut | Remarque |
| --- | --: | --: | --- |
| `_app` | 69 Ko | 249 Ko | commun à tout le site |
| **CSS global** | **39 Ko** | **285 Ko** | **bloque l'affichage** ; la fiche n'utilise que 177 de ses 3 015 classes (6 %) |
| framework + main | 73 Ko | 272 Ko | Next/React, incompressible |
| chunks partagés (690, 2651, …) | ~60 Ko | ~210 Ko | |
| chunk de la page | 7,5 Ko | 24 Ko | déjà petit (onglets en chunks à part) |

Le CSS global ([styles/globals.css](../styles/globals.css), 6 369 lignes) par
blocs, en gzip : socle 6 Ko, **lecteur 22 Ko** (l. 413-2320), **studio du profil
47 Ko** (l. 2321-5696), **gestionnaire de listes 13 Ko** (l. 5697-fin). Plus de
80 % de ce que la fiche attend avant de peindre ne la concerne pas.

---

## 2. Les chantiers, par ordre de gain / risque

### A. La page dessous dort pendant que la fiche est ouverte ⭐ (la demande de Luc)

1. **`content-visibility: hidden` sur `#__next`** une fois le fondu d'ouverture
   terminé (`openDone`), retiré au début du fondu de fermeture, AVANT de
   restaurer le défilement. Le navigateur cesse de mettre en page, peindre et
   composer la page dessous, mais garde son état de rendu : elle reparaît sans
   recalcul complet. Les images `loading="lazy"` dessous ne partent plus.
2. **`setSheetCovering(true)` pour TOUTE fiche ouverte**, pas seulement
   l'adoption ([FicheSheet.tsx:449](../components/fiche/FicheSheet.tsx)).
   L'accueil l'écoute déjà ([index.tsx:375](../pages/en/index.tsx),
   [content.tsx:208](../components/home/content.tsx)) : y ajouter
   `covering` à `railHeld` pour **suspendre l'avance du héros** (le mécanisme
   de reprise exacte existe déjà, `remainingRef`) et ne pas charger la bannière
   suivante.
3. Même règle pour tout ce qui tourne en boucle dessous (vidéos, intervalles) :
   un `useSheetCovering()` suffit. Inventaire à faire page par page (accueil,
   planning, recherche, profil).

*Pas de ralentissement* : rien ne se passe avant que la fiche soit peinte ; à la
fermeture la page est réaffichée depuis son état gardé.
*Risque* : l'ordre « retirer `content-visibility` → `scrollTo` » (sinon le
document n'a plus de hauteur et le défilement revient à 0) ; le fondu de
fermeture doit voir la page dessous dès sa première image.
*Mesure* : enregistreur image par image (CDP, cf. `frame-truth.mjs`) pendant
30 s de fiche ouverte sur l'accueil : temps de peinture et octets reçus
avant/après ; fermeture : aucune image blanche, défilement exact.

### B. Un plafond à la mémoire des fiches préchargées

1. **`ready` devient un LRU de ~40 fiches** (Map + suppression de la plus
   ancienne), en plus des 30 min. La fiche ouverte et celles qui ont reçu une
   intention sont rafraîchies dans l'ordre, donc jamais évincées en premier.
2. **Le routeur ne reçoit plus une fiche à la simple VUE**, seulement à
   l'intention (survol 150 ms, appui) et à l'ouverture. Le routeur ne sert qu'à
   une vraie navigation (lien suivi hors pop-up, Retour depuis une autre page) ;
   la pop-up lit `ready`. Une fiche vue mais jamais visée = une seule copie au
   lieu de trois.
3. Dans `handFicheToRouter` : remettre au routeur l'objet déjà parsé (`json` =
   `{ pageProps: props }`) au lieu de re-parser le texte qu'on vient de
   sérialiser.

*Pas de ralentissement* : le clic depuis la pop-up lit toujours `ready` ; une
vraie navigation vers une fiche vue sans intention refait une requête de bord
(~60-100 ms), le cas rare.
*Mesure* : `performance.memory` / Mémoire de DevTools (instantané du tas) sur
l'accueil après 2 min de défilement de carrousels, avant/après.

### C. Des données de fiche plus légères (HTML, `/_next/data`, `/api/v2/fiche`, paquet, Redis)

Un seul endroit à toucher : la sortie de `buildFicheProps`
([lib/anime/ficheProps.ts](../lib/anime/ficheProps.ts)), qui alimente la page,
la fiche préchargée et le paquet. La ligne Turso et `hasInfoShape` ne changent
pas (on allège à la sortie, pas à la lecture).

1. **`relations`** : garder par lien `id`, `relationType`, `node.{id, title,
   format, type, status, episodes, seasonYear, coverImage.large}`. Retirer
   `bannerImage` (aucun lecteur dans la fiche) et la 2ᵉ taille de couverture :
   les URL AniList `cover/large/…` et `cover/medium/…` portent le **même nom de
   fichier**, l'autre taille se déduit (même idée que
   [lib/profile/packEntries.ts](../lib/profile/packEntries.ts)). One Piece :
   38,7 → ~18 Ko attendus. Vérifier les lecteurs : RelationsGraph
   (l. 823, voisins de l'entrée), seasonChain, `mediaMeta` du préchauffage
   du lecteur ([id].tsx:474), InfoPageMobile.
2. **`tags`** : la description (tooltip au survol) sort des données. Un
   dictionnaire `id → description` des ~400 tags AniList, fichier statique
   immuable (`/data/tags-desc.<hash>.json`, ~40 Ko, cache 1 an), chargé au
   PREMIER survol d'un tag. 14,6 → ~4 Ko sur One Piece.
3. **`recommendations`, `bonusFilms`** : même déduction de la 2ᵉ taille de
   couverture (`coverUrl(…, "card")` n'en lit qu'une).
4. **Chaînes d'URL** : préfixe `https://s4.anilist.co/file/anilistcdn/media/anime/`
   factorisé (dictionnaire de préfixes, comme le profil).

Gain attendu : One Piece 76 → ~35 Ko de données, une fiche moyenne −40 %. Ce
n'est pas que le HTML : **chaque fiche préchargée sur l'accueil** (des dizaines
par visite) et chaque copie Redis (octets Upstash) diminuent d'autant, et le
parse JSON sur téléphone avec.

*Pas de ralentissement* : moins d'octets, même nombre de requêtes ; le
dictionnaire des tags ne part qu'au survol d'un tag.
*Coût de mise en ligne* : `FICHE_V` change, donc une vague de MISS au bord
(chaque fiche refaite une fois : quelques lignes Turso, pas d'AniList si Redis
a le titre). Pas de script sur le catalogue.
*Mesure* : script de mesure de ce document (taille `__NEXT_DATA__` par poste)
sur 5 titres (One Piece, Frieren, Naruto, un film, un titre court).

### D. Le CSS bloquant : 285 Ko → ~40 Ko pour la fiche

Sortir de `globals.css` ce qui n'appartient qu'à une page :

| Bloc | gz | Où il va |
| --- | --: | --- |
| Lecteur (l. 413-2320 : épisodes, découpe, plein écran, sous-titres, Vidstack, Watch2gether) | 22 Ko | chargé par la page de lecture |
| Studio du profil (l. 2321-5696) | 47 Ko | chargé par le profil |
| Gestionnaire de listes (l. 5697-fin) | 13 Ko | avec le composant qui l'utilise |

Next (routeur pages) refuse le CSS global hors `_app` : chaque bloc devient un
module CSS (`*.module.css` avec `:global(...)` sous une classe racine) importé
par sa page ou son composant, et Next le charge avec le chunk. La pop-up pose
déjà elle-même les feuilles de style de la fiche (`loadFichePage`) : même
traitement pour ce qui reste nécessaire à la fiche.

*Pas de ralentissement* : moins de CSS à télécharger et analyser avant la
première peinture, **sur toutes les pages** sauf lecture et profil, qui ne
chargent que leur propre bloc (déjà dans leur chunk).
*Risque* : le plus élevé du plan (spécificité changée par la classe racine,
une règle partagée oubliée). Un bloc à la fois, comparaison visuelle
`pc-regression.mjs` / `compare-captures.mjs` sur les pages concernées. Vérifier
d'abord qui utilise « menus statut / listes » : si l'éditeur de liste ouvert
depuis la fiche en dépend, ce bloc suit l'éditeur (chunk `dynamic` déjà à part).
*Mesure* : `perf-measure.mjs --compare` (FCP/LCP mobile 4G lente), fiche et
accueil.

**Pourquoi pas maintenant (07/12/2026).** En y regardant de près :
- le CSS global est UN fichier immuable partagé par toutes les pages : le gain
  ne vaut qu'à la toute première visite du site, plus jamais ensuite ;
- les blocs utilisent `@apply` / `@layer` (Tailwind) et Next refuse le CSS
  global hors `_app` : il faudrait soit réécrire des milliers de lignes en
  modules CSS purs (régressions visuelles lecteur et profil), soit un fichier
  construit à part — qui ne se recharge plus à chaud quand Luc itère sur le CSS
  du studio en local, et peut laisser la page de lecture un instant sans style
  sur une navigation interne ;
- les bornes de blocs ci-dessus sont approximatives : l. 1335-1570 (« visual
  primitives ») sert tout le site, pas le lecteur.
À reprendre seulement avec un chiffre : FCP mobile première visite, avec et
sans le bloc profil (Coverage de DevTools), et si le gain dépasse ~150 ms.

### E. Moins de travail de rendu dans la fiche elle-même

1. **`content-visibility: auto` + `contain-intrinsic-size`** sur les sections
   sous la ligne de flottaison (détails, tags, sites externes, recommandations,
   films) : elles existent dans le DOM (SEO, Ctrl+F) mais ne sont mises en page
   qu'en approchant. La boîte du graphe des relations a déjà sa place réservée
   (380 px) : même principe.
2. **SVG en ligne → `<use href="#…">`** d'un sprite unique posé une fois :
   70 SVG / 14 Ko de balisage sur Frieren, répétés dans chaque fiche peinte.
3. Les épisodes sont déjà virtualisés (`eps.slice(start, end)`) et les onglets
   déjà en chunks préchargés au repos : rien à faire.

*Pas de ralentissement* : `contain-intrinsic-size` aux cotes réelles évite
tout saut de la barre de défilement ; à mesurer avec le CLS.

**Mesuré, pas fait (07/12/2026).** 795 éléments sur Frieren : loin du seuil où
la mise en page coûte. Les 70 SVG sont 28 icônes répétées (17 étoiles, 17
« lecture ») : 14 Ko bruts, presque rien une fois compressés — un sprite ne
gagnerait pas 1 Ko br. Et `content-visibility: auto` sur les recommandations
couperait leur préchargement à la vue (les IntersectionObserver de
lib/fiche/viewport ne voient pas un contenu sauté) : leur ouverture serait
plus lente, l'inverse du but.

### F. Plus tard : le JS commun

`_app` fait 69 Ko br pour toutes les pages. Analyse à lancer **en CI**
(`ANALYZE=true next build` dans un workflow) : jamais de `next build` dans le
dépôt pendant que :3123 tourne, ni de worktree avec jonction `node_modules`.
Cible : ce que `_app` importe d'office et qui pourrait partir au repos (comme
FicheSheet l'est déjà).

---

## 3. Ordre proposé et livraison

1. **A** (page dessous endormie) + **B** (plafond mémoire) : petits, ciblés,
   et c'est exactement le symptôme décrit. Un push dev.
2. **C** (données allégées) : un push, avec la mesure avant/après sur 5 titres.
3. **E** (rendu de la fiche) : un push.
4. **D** (CSS), bloc par bloc : lecteur d'abord (le plus isolé), puis listes,
   puis profil. Un push par bloc, captures comparées à chaque fois.
5. **F** quand le reste est mesuré.

Chaque étape : `perf-measure.mjs --compare` (fiche + accueil, bureau + mobile
4G lente) et `window.__ficheTrace` (clic → bannière peinte) pour vérifier que
l'ouverture d'une fiche n'a pas pris une milliseconde.
