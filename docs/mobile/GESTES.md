# Gestes

| Geste | Effet | Où |
| --- | --- | --- |
| Bord gauche, bouton retour | Ferme la couche du dessus, sinon recule d'UNE page | `lib/mobile/backStack.ts` |
| Tirer vers le bas | Ferme le panneau | `Sheet` |
| Tirer la fiche vers le bas, depuis le haut | Comme la croix : vide la pile et ramène à la page principale | `usePullDismiss`, `PageCloseButton`, `pile.ts` |
| Appui long sur un animé (listes, accueil) | Le contenu de la carte du PC, bande-annonce comprise, dans un panneau | `PreviewSheet` |
| Glisser dans le graphe, images comprises | Le déplace tout de suite. Arrivé au bord, le geste suivant fait défiler la page | `RelationsGraph` |
| Appui, ou appui long, sur l'affiche de la fiche | L'agrandit ; un appui, un tirer ou le geste retour la ramène | `AfficheEnGrand` |
| Tirer l'en-tête du menu du studio | L'étire, le réduit ou le range en bas | `useTiroir` |
| Glisser sur le contenu | Change d'onglet, de jour (programme) | `useSwipeTabs` |
| Pincer, double appui, glisser | Graphe, notes en plein écran, images | `RelationsGraph`, `ScoresTab`, `ImageViewer` |
| Lecteur : appui | Montre ou cache les commandes | `lib/player/usePlayerGestures.ts` |
| Lecteur : double appui | Avance ou recule du pas choisi dans les réglages (`seekStep`), chaque appui de plus en ajoute ; plein écran au centre | idem |
| Lecteur : glisser de côté | Rien (26/12/2026, Luc). La barre, elle, se glisse toujours | idem |
| Lecteur en plein écran | Tirer vers le bas en sort ; pincer remplit l'écran, l'image suit les doigts puis finit seule | idem |
| Tourner le téléphone | Plein écran, et retour en redressant (pas sur tablette) | `useTouchFullscreen` |
| Appui | Le bouton s'enfonce et revient | `lib/mobile/pressFeedback.ts` |
| Glisser une notice de côté | La chasse | `NoticeStack` |
| Appui long sur une notification | Rien (25/12/2026, Luc) : toucher ouvre la fiche, glisser supprime | `notifications/Glisse` |
| Glisser une notification vers la gauche | Découvre une corbeille ; passé le tiers, elle grossit et lâcher enlève. « Annuler » 5 s. Jamais depuis le bord gauche. À la souris : 220 px au plus pour armer, puis la carte résiste ; elle passe devant la marge, jamais coupée | `notifications/Glisse` |
| Appui sur l'onglet ouvert | Ferme la fiche ouverte, sinon remonte en haut | `BarreOnglets` |

## Le retour

Safari gère lui-même le balayage depuis le bord : **ne pas le réécrire**. Chaque
couche pousse une entrée d'historique, et le geste natif la retire.

- `pushLayer(close)` rend la fonction à appeler quand la couche se ferme
  autrement. `Sheet` le fait déjà.
- `PopStateEvent.hasUAVisualTransition` (iOS 18+) : Safari a déjà joué son
  animation, on ne rejoue pas la nôtre.
- La fiche en pop-up (`FicheSheet`) a son propre historique, plus ancien. Les
  panneaux passent avant elle.
- `backStack` doit s'inscrire à `popstate` **avant le routeur de Next** : il est
  donc importé par `MobileRuntime`. L'importer plus tard laisse Next rejouer la
  page et remonter le défilement.
- `lib/mobile/pile.ts` numérote les entrées et retient la dernière page principale
  (accueil, découvrir, recherche, ma liste, profil, programme) : `basePile()` dit de
  combien reculer. Sans page principale dans la pile (lien direct), on va à l'accueil.
- **Pages gardées** (`lib/mobile/gardees.ts`, au doigt) : ouvrir la vidéo ne démonte pas
  la page d'avant, qui dort (`data-gardee`). `revient()` la réaffiche et remet le
  routeur de Next d'accord, sans requête. Ce qui tourne tout seul (vidéo, minuterie,
  écouteur de `hash`) doit s'arrêter avec `useGel()` (`lib/mobile/gel.ts`).
- `racinePage()` donne l'élément à figer ou à flouter sous un panneau : jamais
  `#__next` en dur.
- Ne jamais appeler `history.back()` à la main pour fermer une couche.

## La page derrière, et le zoom

`lib/mobile/dialogLock.ts`, posé une fois par `MobileRuntime` :

- sous une fenêtre, un geste qui n'a rien à faire défiler est retenu. Une nouvelle
  fenêtre porte donc `role="dialog"` ;
- la page ne se zoome pas (`touch-action` sur `html`, `gesturestart`). Un écran qui
  zoome (graphe, images) gère son pincement lui-même ;
- `overscroll-behavior-y: none` va sur `html`, **jamais sur `body`** : Chrome Android y
  arrête le geste et la page ne défile plus. Contrôle : `SEUL=defile` de `mobile-gestes.mjs`.

## Le retour d'appui

Un écouteur pour tout le site, sur la propriété `scale` : les `transform` et les
transitions du bouton ne sont pas touchés. `data-no-press` l'exclut, `as-press`
l'ajoute à un lien. Au-delà de 120 px de haut, rien ne bouge. Les liens et les
cartes s'assombrissent (`:active`, `mobile.css`) : jamais les deux à la fois.

## Rotation

`lib/mobile/viewport.ts` attend la taille définitive, puis envoie **un seul**
`resize` : un composant qui mesure s'abonne à `resize`, sans minuterie à lui. Une
hauteur se donne en CSS (`dvh`, `--as-tab-h`, `--as-nav-h`) quand c'est possible.
Vérifier avec `mobile-rotation.mjs` : l'arrivée doit égaler le départ.

## Le lecteur

- **Deux habillages, un seul montage** (`TouchChrome.tsx`) : en portrait, lecture au
  centre et tous les boutons en bas ; en plein écran, titre et sortie en haut,
  reculer / lecture / avancer au centre. Le CSS choisit (`data-fullscreen`) :
  tourner ne remonte rien.
- Les commandes s'arrêtent aux bords de l'**image** (`--as-cote-g/-d`, calculés de
  `--as-ratio`), pas de l'écran.
- Au doigt, Vidstack reste dans sa forme large (`smallLayoutWhen: false`) ; l'autre
  forme sème ses boutons en haut à droite.
- Réglage rare : dans « Plus », pas dans la première page du menu.
- Image dans l'image (`lib/player/pip.ts`) : la méthode de Safari d'abord. Un site
  ouvert depuis l'écran d'accueil se la voit refuser : le bouton y est caché.
- Les gestes de Vidstack sont cachés par `.as-touch-player` : les siens et les
  nôtres partaient ensemble. Ce qui doit garder son appui dans le lecteur porte
  `data-no-gesture`.
- Vidstack montre lui-même les commandes à chaque appui : lire leur état **avant**
  (`pointerdown`), jamais au relâchement.
- Ses menus sont créés par lui : `useTouchMenus` leur ajoute le voile, le geste
  retour et le tirer-pour-fermer ; `mobile.css` leur donne la forme d'un panneau.
- Sauter de X secondes **pendant la lecture** ne montre que « +5 s » : `data-saut` fait taire
  les commandes dès le premier appui sur un côté, le temps de savoir s'il y en a un second.
- Volume : un seul bouton, son activé ou coupé. La vidéo reste à 100 % et ce sont les boutons
  du téléphone qui règlent (`volumeDuTelephone`). Ni curseur ni message : demandé le 24/12/2026.

## Barre de défilement de la page

- `PageScrollbar` tient la poignée, `lib/mobile/barre.ts` prévient la page. Le doigt donne une
  part de la course, reposée à chaque image sur la hauteur **du moment**.
- **Tirer ne doit rien créer, ni rien demander au réseau.** Les lignes se montent par tranches
  dès que l'onglet est calme (`listeFenetre.ts`), les petites affiches sont gardées par le
  service worker (`affiches-liste`), et `lib/fiche/viewport.ts` attend le lâcher.
- Au doigt, une longue liste utilise `LienLeger` : `next/link` observe chaque ligne.
- **Barre en main, ni flou ni fond animé** (`html[data-tire-barre]`, `mobile.css`) : c'était la
  vraie cause des saccades. `requestAnimationFrame` ne voit pas ce coût ; `mobile-barre.mjs`
  mesure le processus graphique.
- La hauteur de l'écran change en plein geste (barre d'adresse) : la course suit, la poignée non.
- Un flou de carte se pose sur `.as-voile` (la taille de l'écran), jamais sur toute la liste.
- **Toutes les lignes d'une vue ont la même hauteur** (`[data-rangs]`, `mobile.css`) : Safari
  ne rattrape pas, comme Chrome, un contenu qui change de taille au-dessus de l'écran.
- Aucun texte à côté de la barre : demandé le 24/12/2026.

## Rien ne se sélectionne à l'appui long

Le texte n'est pas sélectionnable au doigt. Un texte qu'on peut vouloir copier porte
`data-copiable`.
- Un lecteur en iframe garde sa propre interface : aucun de ces gestes n'y passe.

## Glisser entre onglets

`useSwipeTabs(corps, onglets, onglet, setOnglet)`. Ignorés : les 26 premiers
pixels à gauche (Safari), ce qui défile déjà à l'horizontale, les champs, et tout
ce qui porte `data-no-swipe`. La barre d'onglets reste le chemin sans geste.

## Profil et studio

- Un bloc en réorganisation : appui = réglages en panneau, appui long = déplacer,
  coin = agrandir. Un lâcher produit aussi un clic : `droppedAt` l'ignore.
- Listes à réordonner : `data-drag-row` sur la ligne (elle défile), `data-grip`
  sur la poignée (elle attrape).
- Le menu du studio s'agrandit par sa poignée (appui ou glisser) et monte seul
  au-dessus du clavier (`data-kb`, `--as-studio-kb`).
- Cadrage de l'avatar : un doigt cadre, deux doigts zooment, double appui recentre.

## Règles

- Cible d'au moins 44 px, champ de saisie d'au moins 16 px (sinon Safari zoome).
- Un `touchmove` qui bloque le défilement doit être posé avec
  `{ passive: false }` ; React ne le permet pas.
- `touch-action: none` sur ce qui se glisse, et `data-no-sheet-drag`.
- Aucune fonction accessible **seulement** par un geste : toujours un bouton.
