# Transitions et fluidité, plan (07/12/2026)

Demande de Luc : « des transitions partout, le site ne fait pas propre ; le
chargement des pages a beaucoup aidé mais c'est encore un peu lent et ça manque
de fluidité ». Ce plan couvre tout le site, par phase. Chaque phase se mesure
avant et après, et part en un push sur dev.

## État au 07/12/2026 (soir)

Décisions (Luc : « vas-y procède », choix recommandés retenus) : sous `reduce`
on garde les fondus, on retire les grands mouvements ; intensité sobre ;
phase 6 après validation des autres.

| Phase | État |
| --- | --- |
| 0 fondations | ✅ jetons `--as-dur-*` / `--as-ease-*` / `--as-rise` + classes `as-enter`, `as-stagger`, `as-crossfade`, `as-press` (globals.css), clés Tailwind `duration-as1..3`, `ease-as-out/in` ; règle `reduce` généralisée ; banc `tools/browser-check/smooth-measure.mjs` |
| 1 navigation | ✅ fondu enchaîné entre pages par View Transitions accroché à `router.sub` (lib/ui/pageTransition.ts) ; le squelette se fond dans la page |
| 2 contenu | ✅ images en fondu au chargement (lib/ui/imageFade.ts) ; onglets de la fiche (souligné qui glisse, corps en fondu, clic en `startTransition`) ; cascade sur recherche et catalogue. ⏸️ 2.5 (framer hors de l'accueil) **reporté** : ses fonctions d'animation se chargent déjà en différé depuis le 07/12, et le réécrire touche l'élément LCP pour ~30 Ko |
| 3 fenêtres | ✅ `usePresence` + `as-overlay` / `as-dialog` / `as-menu` : confirmation, sens de synchro, connexion, Nouveautés, notifications ; menu du compte au survol |
| 4 micro | ✅ 46 `transition-all` → propriétés explicites (6 gardés : dégradés, panneaux Headless UI) |
| 5 fluidité | 🔎 mesure faite : PC fluide ; à CPU ×4, **recherche** 30 images perdues (p95 25 ms), ouverture de la pop-up fiche 125 ms bloquants. Flous : aucun sur un élément fixe public (5.1 sans objet) |

Mesure de référence (dev, 07/12, avant tout changement, `reduce` actif) :

| Page | PC : perdues / p95 | CPU ×4 : perdues / p95 / LoAF |
| --- | --: | --: |
| accueil | 2 / 4,3 ms | 4 / 8,4 ms / 0 |
| fiche One Piece | 0 / 4,3 ms | 9 / 8,4 ms / 0 |
| recherche | 0 / 8,4 ms | **30 / 25 ms / 6** |
| planning | 0 / 4,3 ms | 0 / 4,3 ms / 0 |
| populaires | 1 / 4,3 ms | 8 / 8,4 ms / 5 |
| clic accueil → fiche (pop-up) | 1 perdue | 6 perdues, 2 LoAF, 125 ms bloquants |

Après les phases 0-4 (dev, 07/12, CPU ×4, une passe) : accueil 5 / 8,4 ms ; fiche
One Piece 10 / 8,4 ms ; **recherche 14 / 12,5 ms** (30 / 25 avant) ; planning 0 / 4,3 ms ;
populaires 10 / 12,6 ms ; clic → pop-up 9 perdues, 164 ms bloquants (rendu React de la
fiche, cf. FICHE-POIDS-PLAN §E). Contrôle au CDP : fondu joué sur 3 navigations, 0 image
restée invisible, page visible après 20 retour/avant, souligné qui glisse, 0 exception.

## 0. Le constat (inventaire du code, 07/12)

| Constat | Où | Effet ressenti |
| --- | --- | --- |
| **Le poste de Luc répond `prefers-reduced-motion: reduce`** (mémoire « poste en reduced-motion ») | 41 règles `reduce` dans le site, dont le squelette de navigation (`.as-route-skeleton`), `as-view-in`, `as-chip-in`, les cartes « reprendre » | Une partie des transitions qui existent déjà **n'ont jamais été vues par Luc**. C'est la première cause possible de « pas propre ». |
| **Aucune transition entre deux pages** | `_app.tsx` : le fondu d'entrée a été retiré le 07/12 (il retardait le LCP) | Clic → l'ancienne page reste figée → la nouvelle remplace d'un coup. Le squelette apparaît en dur après 120 ms (pas de fondu sous `reduce`), puis se fait remplacer en dur à son tour. |
| **Les images apparaissent d'un coup** | ~115 `<img>` et 35 `next/image`, 10 `onLoad` en tout | Les cartes de l'accueil, du catalogue, de la recherche se peignent tuile par tuile, en saccade. |
| **Onglets de la fiche : changement sec** | `components/anime/v2/Tabs.tsx` : `{tab === "x" && …}`, souligné qui saute d'un onglet à l'autre | Le contenu disparaît et le nouveau apparaît sans lien entre les deux. |
| **Fenêtres sans entrée ni sortie** | `RateModal`, `DangerConfirmModal`, `SyncDirectionModal`, `ChangelogModal`, `ReportModal`, menus de la NavBar, `NotificationBell`, `MobileNav` : 0 animation | Elles apparaissent et disparaissent en un seul cadre. |
| **Trois moteurs d'animation** | framer-motion (accueil, planning, `LangPreferenceModal`), Headless UI `Transition` (une vingtaine de fichiers), CSS maison (`as-*`) | Durées et courbes différentes d'un endroit à l'autre ; ~30 Ko de JS framer sur l'accueil. |
| **`transition-all`** | 55 classes Tailwind + 10 `transition: all` | Anime aussi la mise en page (largeur, marges) : travail du fil principal au survol. |
| **90 flous d'arrière-plan** (`backdrop-blur`) | dont la NavBar fixe et des barres collantes | Le flou se recalcule à chaque image du défilement, sous tout ce qui passe derrière. Cause classique de défilement saccadé sur un PC moyen et sur téléphone. |
| **25 écouteurs de défilement** | NavBar, PageScrollbar, HoverPreview (×2 en capture sur `document`), profil, réglages… | La plupart sont déjà en rAF ; certains font une lecture de mise en page par événement. |

Ce qui va déjà bien et qu'on ne touche pas : la liste d'épisodes est virtualisée,
la fiche en pop-up a son ouverture animée, les préchargements au survol, le
cache Cloudflare, `AfterLoad` pour le code non urgent.

## Règles communes à toutes les phases

1. **Le premier affichage ne s'anime pas.** L'image principale (LCP) et le
   contenu servi dans le HTML se peignent tout de suite. Les transitions jouent
   sur ce qui arrive APRÈS : navigation interne, images des cartes, contenus
   chargés, fenêtres. (Leçon du 07/12 : le fondu de l'app-shell coûtait 0,65 s
   de LCP compté.)
2. **Seulement `opacity` et `transform`** (et `clip-path` au besoin). Jamais de
   largeur, hauteur, `top`/`left`, `filter: blur` animés : ils passent par le
   fil principal, qui gèle 0,3-0,8 s à l'ouverture de certaines pages
   (mémoire « animations de la scène = compositeur »).
3. **Pas de phase de sortie qui puisse bloquer la page.** Une transition qui
   n'a pas fini ne doit jamais laisser une page à opacité 0 (bug du retour
   arrière, déjà vu).
4. **Aucun coût serveur.** Tout est côté client : zéro requête, zéro fonction,
   zéro lecture Turso. Aucune nouvelle dépendance.
5. **Tests sur dev.aniscroll.com** au CDP (`tools/browser-check/`), dans une
   VRAIE fenêtre Chrome (en headless, Chrome ignore `reduce`).

## Phase 0 — Fondations (à faire en premier, ~½ journée)

**0.1 Décision `reduced-motion` (à trancher par Luc).** Proposition : sur tout
le site, sous `reduce`, on **garde les fondus et les transitions courtes
(≤ 250 ms)** et on ne retire que les grands déplacements, le parallaxe, le
zoom lent du carrousel et les boucles infinies. C'est déjà ce qui a été décidé
au cas par cas (badges 17/09, cartes 25/10, mur, recul de page) ; ici on le
généralise. Sans cette décision, tout ce plan sera invisible sur le poste de
Luc.

**0.2 Un vocabulaire de mouvement unique**, en variables CSS dans
`globals.css` et en clés Tailwind :

| Jeton | Valeur | Pour |
| --- | --- | --- |
| `--as-dur-1` | 120 ms | survol, appui, couleur |
| `--as-dur-2` | 200 ms | fondu d'image, onglet, menu |
| `--as-dur-3` | 320 ms | entrée de page, fenêtre |
| `--as-ease-out` | `cubic-bezier(.2,.7,.2,1)` | tout ce qui entre |
| `--as-ease-in` | `cubic-bezier(.4,0,1,1)` | tout ce qui sort |

Plus quatre classes utilitaires : `as-enter` (fondu + montée de 6 px),
`as-stagger` (décalage par `--i`, plafonné à 8 éléments, ~30 ms chacun),
`as-crossfade`, `as-press` (`:active` à 0,97).

**0.3 Mesure de référence**, avant de toucher à quoi que ce soit, pour pouvoir
prouver le gain :
- `perf-measure.mjs` (LCP/CLS/TBT) sur les 9 pages du PERF-PLAN ;
- un nouveau banc `tools/browser-check/smooth-measure.mjs` : images perdues
  pendant un défilement scripté (accueil, fiche One Piece, recherche, profil),
  tâches longues pendant une navigation interne, INP d'un clic d'onglet. Au
  CDP, via `Tracing` / `PerformanceObserver('long-animation-frame')`.

## Phase 1 — Passer d'une page à l'autre (le plus visible)

**1.1 La nouvelle page entre en fondu.** Sur `routeChangeComplete` (et
seulement là, jamais au premier chargement), le conteneur de la page reçoit
`as-enter` : 200 ms, opacité + 6 px. Pas de phase de sortie (règle 3).

**1.2 Pendant l'attente, l'ancienne page « répond ».** Au-delà de 120 ms, elle
passe à 60 % d'opacité en 150 ms au lieu de rester figée ; le squelette arrive
en fondu (y compris sous `reduce`, cf. 0.1) et se fond dans la vraie page au
lieu d'être remplacé d'un coup.

**1.3 View Transitions là où les données sont déjà là.** Quand la page
d'arrivée est déjà préchargée (`router.sdc`, fiche chaude), le rendu est
synchrone : on l'enveloppe dans `document.startViewTransition` pour un vrai
fondu enchaîné ancienne → nouvelle page (Chrome/Edge/Safari 18 ; les autres
gardent 1.1). **Jamais** sur une navigation qui attend le réseau : l'API fige
l'écran jusqu'au rendu, c'est pire que l'existant.

**1.4 Défilement à l'arrivée.** Vérifier que chaque page revient en haut sans
saut visible et qu'un retour arrière retrouve sa position AVANT de se peindre
(pas de flash en haut puis saut).

**1.5 Les pages sans squelette** : découvrir, manga, réglages, sources, à
propos. Les ajouter à `RouteSkeleton` (ou décider qu'elles n'en ont pas
besoin, mesure à l'appui).

## Phase 2 — Le contenu qui arrive

**2.1 Images en fondu au décodage.** Un seul écouteur `load` délégué (en
capture sur `document`) pose `is-loaded` sur l'image ; la CSS fait le fondu
de 200 ms sur la couleur de tuile de la carte. Une image déjà en cache
(`complete` au montage) ne s'anime pas — sinon les retours arrière
clignoteraient. Jamais de flou ni de miniature étirée en attendant (mémoire
« pas de basse qualité »). L'image LCP est exclue (règle 1).

**2.2 Grilles et rangées en cascade** : catalogue, résultats de recherche,
chaque nouvelle page du défilement infini, planning, recommandations.
`as-stagger`, seulement pour les éléments qui ARRIVENT (pas ceux déjà rendus
au SSR).

**2.3 Onglets de la fiche** : le souligné glisse d'un onglet à l'autre
(`transform`, mesuré une fois), le contenu fait un fondu enchaîné de 160 ms ;
le changement d'onglet passe dans `startTransition` pour que le clic réponde
même si le corps de l'onglet est lourd (Personnages, Fanarts).

**2.4 Squelette → contenu** partout où un squelette existe (carrousels de
l'accueil, onglets, profil, notes) : fondu enchaîné au lieu d'un échange sec,
et même boîte pour les deux (zéro décalage, CLS vérifié).

**2.5 Accueil et planning sans framer-motion.** Le fondu enchaîné du carrousel
et les entrées du planning passent en CSS (comme les autres pages l'ont déjà
fait) : ~30 Ko de JS en moins sur l'accueil, et une seule courbe partout.
`LangPreferenceModal` suit. framer-motion sort alors de `package.json`.

## Phase 3 — Fenêtres, menus, notifications

Toutes les surfaces qui s'ouvrent reçoivent la même entrée (fondu + échelle
0,96 → 1, 200 ms) et la même sortie (fondu, 120 ms) :
- fenêtres : `RateModal`, `ReportModal`, `DangerConfirmModal`,
  `SyncDirectionModal`, `ChangelogModal`, `LangPreferenceModal` ;
- menus : avatar de la NavBar, `NotificationBell`, listes déroulantes de la
  recherche, menus du profil ;
- palette de recherche, `MobileNav`, `NoticeStack` (empilement qui se décale au
  lieu de sauter quand une notification part).

Technique : un petit hook `usePresence(open, 120)` qui garde l'élément monté
le temps de sa sortie (sans dépendance), ou `@starting-style` pour les entrées
pures. Le voile de fond fait un fondu séparé. Le focus reste géré comme
aujourd'hui.

## Phase 4 — Micro-interactions (le « propre »)

- **Appui** : `as-press` sur boutons, puces, cartes (retour immédiat au clic,
  surtout sur téléphone où il n'y a pas de survol).
- **Survol des cartes** : une seule règle pour toutes (élévation + léger zoom de
  l'image, 200 ms), au lieu des variantes actuelles (`scale-105`, `hover:scale`,
  dégradés à 300 ms).
- **Les 65 `transition-all` → propriétés explicites** (`transform, opacity`,
  ou `color, background-color`). Gain de fluidité au survol.
- **Ouvrir/fermer une section** (accordéons, « voir plus », réglages) : hauteur
  animée sans JS par `grid-template-rows: 0fr → 1fr`.
- **Interrupteurs, cases, curseurs** des réglages : même durée et courbe.
- **Focus clavier** : anneau visible et animé de la même façon partout.

## Phase 5 — Fluidité (défilement et réactivité)

D'abord la mesure (0.3) pour viser juste ; ensuite, par ordre de gain attendu :

1. **Flous d'arrière-plan sur les éléments fixes ou collants** (NavBar, barres
   collantes du profil et des réglages) : flou remplacé par un fond opaque à
   90-95 % pendant le défilement, ou retiré là où il ne se voit pas. Les 90
   occurrences passées en revue une par une, on garde celles des fenêtres
   (statiques).
2. **Écouteurs de défilement** : `IntersectionObserver` partout où l'écouteur
   ne sert qu'à savoir si on a dépassé un seuil (NavBar, bouton « haut de
   page », défilement infini) ; les deux écouteurs en capture de
   `HoverPreviewProvider` ne s'attachent que pendant qu'un aperçu est ouvert.
3. **`content-visibility: auto`** sur les sections longues hors écran (rangées
   de l'accueil sous la ligne de flottaison, pied de page, sections basses de la
   fiche), avec `contain-intrinsic-size` pour ne pas faire sauter la barre de
   défilement.
4. **Réactivité des clics (INP)** : `startTransition` sur les filtres de
   recherche, les tris du profil, les onglets ; découpage des gestionnaires qui
   dépassent 50 ms d'après la mesure.
5. **Re-rendus au survol** : vérifier au React Profiler que survoler une carte
   ne re-rend pas la rangée entière (HoverPreview, carrousels).
6. **Polices** : contrôler que le passage repli → Karla/Outfit ne décale rien
   au chargement (métriques de repli `size-adjust` si besoin).

## Phase 6 — La touche finale (après validation des phases 1-5)

- **La couverture cliquée devient l'affiche de la fiche** : la pop-up s'ouvre
  de façon synchrone, c'est le cas idéal pour une View Transition avec
  `view-transition-name` sur la couverture de la carte et l'affiche de la
  fiche. Retour : l'affiche retourne dans la carte.
- **Lecture → épisode suivant** : `EpisodeTransitionOverlay` aligné sur le même
  vocabulaire.

## Ordre, pushs, vérification

| Phase | Pushs sur dev | Vérifié par |
| --- | --: | --- |
| 0 fondations + mesure de référence | 1 | chiffres de référence dans ce fichier |
| 1 navigation | 1 | CDP : fondu à l'arrivée, aucune page bloquée à opacité 0 après retour arrière ×20 |
| 2 contenu | 1 | CDP : CLS inchangé, LCP inchangé, framer absent du bundle de l'accueil |
| 3 fenêtres | 1 | chaque fenêtre ouverte/fermée au CDP, focus intact |
| 4 micro-interactions | 1 | `grep transition-all` = 0 |
| 5 fluidité | 1-2 | `smooth-measure.mjs` avant/après |
| 6 touche finale | 1 | Luc |

Chaque phase est testée sur dev avec `reduce` actif (le poste de Luc) ET sans,
sur PC et sur téléphone (`mobile-audit.mjs`). Le devlog du domaine reçoit une
entrée par phase.

## À trancher par Luc avant de commencer

1. **`reduced-motion`** : généraliser « fondus gardés, grands mouvements
   retirés » (recommandé), ou ignorer complètement ce réglage, ou le respecter
   strictement (et alors Luc ne verra presque rien).
2. **Intensité** : sobre (fondus courts, 6 px, ce que propose ce plan) ou plus
   marquée (glissements plus amples, cascades plus longues).
3. **Phase 6** : la couverture qui se transforme en fiche, oui ou non.
