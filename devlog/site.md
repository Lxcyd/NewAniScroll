# DEVLOG — Pages, saisons, relations & sources de donnees

Le catalogue et les pages : numerotation des saisons, graphe de franchise,
hero, navbar, onglets de la fiche, et les sources d'images (TMDB, fanart,
ani.zip, Fribb).

Le plus recent en premier. L'index general est dans `README.md`.

## 2027-01-02 — Programme et sorties : un seul menu

- `/en/schedule` porte deux sections, « Semaine » et « Année » (`?vue=annee`, navigation `shallow`) ; `/en/releases` y redirige. Choix de Luc sur 2 × 20 maquettes.
- **Les jours se rangent chez le visiteur** : le serveur les rangeait à l'heure UTC, un épisode de minuit tombait la veille. Il envoie dix jours à plat
  (`new_schedule:v3`), pour qu'une copie d'un jour couvre encore sept jours partout.
- Les titres « adulte » d'AniList sont retirés : en grande bannière, sur une page publique, ils se verraient.

## 2026-12-31 — Ce qui casse, page par page

`tools/browser-check/parcours-erreurs.mjs` : 25 pages, en invite, avec un compte au telephone, toutes les API en panne, et
hors ligne. Aucune exception.

- **Liste des episodes** : un refus laissait son squelette tourner sans fin. Une seconde demande seule, puis « Reessayer ».
- **`Isole`** autour des fenetres, bandeaux et apercus de `_app` : s'ils plantent, la page reste. Une page qui plante etait
  deja reprise par `_error`, maintenant traduit.

## 01/01/2027 - Douze thèmes de plus

- Assassins, Surpuissants, Antihéros, Zombies, Dragons, Donjons, Extraterrestres, Androïdes, Sur la route, Familles, Football, Jeux et paris : 36 thèmes, 214 playlists. Animes choisis à la main à partir des étiquettes AniList, 18 à 24 chacun.
- `tools/playlists/themes.json` les décrit, `ajoute.py` les pose. Le dessin des titres sort de `fabrique.py` vers `titres.py`, partagé : trois titres existants redessinés, identiques à l'octet.

## 31/12/2026 (5) - Univers rangés par popularité

- Les 130 univers vont du plus connu au moins connu : popularité AniList, corrigée à la main pour ce qu'elle sous-estime en France (Dragon Ball, Pokémon, Conan, Saint Seiya, Captain Tsubasa), et les séries proches côte à côte. L'ordre est dans `tools/playlists/ordre-univers.json`, appliqué par `ajoute.py`.

## 31/12/2026 (4) - Univers : les séries courtes reviennent, 41 très connus de plus

- **Luc revient sur la règle du (3)** : une série courte a sa place, du moment qu'elle est très connue et qu'elle a plusieurs saisons. `check-playlists` accepte donc un univers dès 2 titres (5 pour les autres familles).
- Remis : les 21 retirés.
- Ajoutés : 41, de Frieren et Les Carnets de l'apothicaire à The Devil Is a Part-Timer!. 130 univers, 202 playlists. Absents faute de deuxième saison : Chainsaw Man, Death Note, Violet Evergarden.
- Le logo de 86 n'est pas sur TMDB : il vient de Crunchyroll (`#86.png` en fin d'adresse, `ajoute.py` lit l'extension là).

## 31/12/2026 (3) - Univers : seulement les connus qui ont beaucoup à regarder

Retour de Luc : images parfaites, mais trop de titres peu connus ou trop courts. 21 retirés (Steins;Gate, Kaguya-sama, Assassination Classroom, Noragami,
Made in Abyss, SNAFU, Bunny Girl Senpai, Psycho-Pass, K-ON!, Clannad, Madoka, Date A Live, Durarara!!, Gurren Lagann, Index, Mahouka, Danganronpa,
Higurashi, Free!, Laid-Back Camp, Natsume), 5 ajoutés (Beyblade, Doraemon, Shin-chan, Yo-kai Watch, Kingdom) : 68 univers, 140 playlists.

## 31/12/2026 (2) - Cinquante univers de plus : 84 en tout, 156 playlists

À la suite de Sailor Moon, de Steins;Gate à Captain Tsubasa. Même règle de contenu, au moins 5 titres : c'est ce qui écarte Frieren, Chainsaw Man,
Solo Leveling, Blue Lock et Vinland Saga, trop courts pour une liste. `ajoute.py` gagne `clair` (logo noir passé en négatif, pour Steins;Gate) et
8 tâches de front. Logos Clannad, Date A Live, Ghost in the Shell et Mushoku Tensei réduits à leur nom par `garde`.

## 31/12/2026 - Vingt univers de plus dans les playlists

À la suite de Monogatari : Black Clover, Hunter x Hunter, Fairy Tail, One-Punch Man, Tokyo Ghoul, Fullmetal Alchemist, Sword Art Online,
Re:Zero, Haikyu!!, Seven Deadly Sins, Code Geass, SPY x FAMILY, Dr. Stone, Slime, KonoSuba, Gintama, Overlord, Blue Exorcist, Détective Conan,
Sailor Moon. `tools/playlists/univers.json` décrit chacun (image, recadrage, logo, animes), `ajoute.py` les pose sans toucher aux 86 autres.
Règle de contenu : celle des univers existants (24 plus suivis, sans clips ni croisements, dans l'ordre de sortie) ; Conan garde tous ses films.
Logo Code Geass réduit à son nom : l'original portait le titre japonais.

## 30/12/2026 (12) - « Apparaît dans » et « A aussi doublé » en base

Demande de Luc : la fenêtre d'un personnage ne doit plus dépendre d'AniList. Deux tables, `perso_animes` et `comedien_roles`, sont l'index inverse
de `anime_characters` : `tools/cache/distribution.mjs` les recalcule à la fin du relevé de nuit, sans une seule demande à AniList. Tout est recalculé
puis comparé, seules les lignes changées sont écrites (~180 000 lignes lues par nuit, 1 % du quota) ; si plus d'un dixième des lignes devait
disparaître, rien n'est écrit. Titres et affiches viennent de `anime` à la lecture. La fenêtre passe par `/api/v2/distribution`, et retombe
sur AniList quand la base ne sait pas. `FORMAT_DU` (refresh-characters.mjs) : l'avancer refait tout le catalogue quand le format gagne un champ.

## 30/12/2026 (11) - Fiche : les voix à la place des personnages

Onglet Personnages : un choix « Personnages | Voix » remplace chaque personnage par la personne qui le double (demande de Luc), en japonais,
et en français quand AniList l'a. `anime_characters` garde maintenant les voix (`vj`, `vf`) et la colonne `voix` (NULL = pas encore relevé) ;
`refresh-characters.mjs` les rattrape par popularité, après les expirés (`persos_minutes` du workflow pour aller plus vite). La lecture fait
`SELECT *` : nommer la colonne avant qu'elle existe aurait ramené l'onglet à 25 personnages. Un anime sans voix connue n'a pas le choix.

La carte qui se retourne au survol a été essayée puis refusée (30/12). À la place, un clic ouvre une fenêtre (`FenetrePerso`) : le personnage et sa
voix en bannière, puis les animés du personnage ou les autres rôles du comédien. AniList est lu du navigateur au clic (`lib/anilist/distribution.ts`) :
ni Vercel ni Turso. 8 pages par demande (son plafond d'alias) : Yuuki Kaji, 516 rôles, passe de 21 demandes à 3 ; à 25 lignes par demande, descendre
jusqu'en bas atteignait la limite de 30 par minute. Le relevé garde aussi l'identifiant du comédien ; d'ici là, il est retrouvé par le personnage et le nom.
À gauche de la bannière, celui de la section d'où l'on vient ; bas en dégradé, bord des photos net, page floutée derrière sur PC (`as-voile-flou`).

## 30/12/2026 (10) - Rien ne défile derrière une fenêtre

Fenêtre ouverte (« i », réglages communs, connexion, changelog, ma liste, note…), la page défilait encore derrière sur PC. `AdaptiveDialog`
ne bloquait rien, et les autres posaient `overflow: hidden` sur `<body>`, sans effet : c'est `<html>` qui défile. Un seul verrou compté,
`useScrollLock` (`lib/ui/scrollLock.ts`, sorti du profil), sert partout ; le panneau de droite est figé en CSS (`[data-fenetres]`).
Au doigt, `lib/mobile/dialogLock` le faisait déjà. Essai : `tools/browser-check/verrou.mjs`.

## 30/12/2026 (9) - Paramètres : tout s'assombrit et se floute derrière une fenêtre

Une fenêtre ouverte depuis les paramètres n'assombrissait que la page, jamais le panneau de droite, et ne floutait rien. Son voile
couvre maintenant tout l'écran, panneau en petit ou en étendu, avec le style de la proposition de notifications (`as-voile-flou`).
Une seule règle, sur `[data-fenetres]` : les fenêtres du compte (suppression, inscription) y passent aussi. L'éditeur de
raccourcis se monte seul dans la page : il reçoit `reglages`.

## 30/12/2026 (8) - Les images fixes ne tremblent plus

Accueil, fiche et playlists sur PC : l'image restait en place par une animation (`translateY` = défilement) qui n'arrivait pas toujours sur la
même image affichée que le défilement ; elle sautait puis revenait. Elle est maintenant en `position: sticky`, comme au doigt. Pour ça, `<body>`
et la racine de la fiche passent de `overflow-x: hidden` à `clip` : `hidden` en faisait des conteneurs où rien ne colle.

## 30/12/2026 (7) - Accueil : les meilleurs de la saison en classement

Choisi par Luc dans l'artefact « Amis et meilleurs de la saison » : une bannière par rang (n° 1 à 9), l'image de l'anime choisi derrière
toute la carte, et au clic l'image en fondu de cinéma (choix de Luc, n° 10 sur 15). Sort des onglets d'« En ce moment », dont les
panneaux ont tous la même hauteur. Le lot de l'accueil (`index_server_v6`) garde en plus les images TMDB et les logos des neuf : lus une
fois toutes les 2 h, et un titre lent n'efface plus les images des autres.

Le même jour, retour de Luc : l'image de chaque bannière va sur toute sa longueur (plus de couleur unie à gauche), plus aucun mouvement au
survol, et le bloc prend toute la largeur de l'écran au lieu d'une carte de 1 250 px. ⚠️ La compilation réécrit `0%` en `0` dans un
`color-mix`, ce qui annule tout le dégradé : écrire la couleur transparente en clair (`#0c0d1000`).

## 30/12/2026 (6) - Steel Ball Run : une saison 7 de 12 épisodes

- AniList coupe la saison en trois fiches (190327 : 1 épisode ; 210482 : 11 ; 220622 : partie 2, juin 2027). Le site en
  faisait les saisons 7, 8 et 9. **`lib/anilist/saisonsFusionnees.ts`** réunit les deux premières et nomme la troisième « Saison 7 Partie 2 ».
- **C'est un affichage.** Lecture, progression, listes et notes gardent la vraie fiche et le vrai numéro ; les deux fiches restent
  ouvrables (Luc). Ne pas appliquer le registre dans `resolveSeasonChain` ni `fribbMap` : `/api/v2/source` y choisit le fichier vidéo.
- **Images absentes** : Fribb n'a pas d'id TMDB pour 210482, et ani.zip range les 12 épisodes sous 190327. Le registre donne la
  source et le décalage (+1, et +12 pour la partie 2). Caches renouvelés pour ces fiches seulement (`versionImages`).
- MAL n'a qu'une fiche (61469) pour les deux : titres et notes suivent déjà la numérotation 1-12. En revanche nos durées par lecteur
  se mélangent sur l'épisode 1 (`dureeAmbigue`) : la liste montre alors l'estimation d'AniList.
- **Piège** : la fiche est aussi gardée toute faite (Redis `fentry`, 24 h, et le bord), liste des saisons comprise. Dev et prod partagent
  Redis : `versionFiche` donne leur propre clé aux fiches JoJo, sinon la prod y remettrait les saisons 8 et 9.
- **Historique faussé au changement de fiche** (toutes les séries) : la page de lecture inscrivait le nouveau numéro sous l'ancienne
  fiche, le temps d'un rendu (`infoPerimee`). « Reprendre » pouvait viser un épisode absent.
- Contrôle : `tools/checks/check-saisons-fusionnees.ts`.

## 30/12/2026 (5) - Fiche : les amis qui regardent cet anime

- La liste n'existait que sur l'accueil. `AmisFiche.tsx` la met sous « Partager », sur PC et téléphone : l'épisode, la date, « en ce moment ».
- **Une seule demande pour toutes les fiches** (`GET ?seen=1`, `amisOntVu`) : l'historique « Vu récemment » de chaque ami, réduit à
  [anime, épisode, date, fini], gardé cinq minutes. Même tri de confidentialité que l'accueil (`historiques`), sans la limite de 30 jours.
- Pas visible : profil privé, blocs « Vu récemment » et « Reprendre » retirés, épisode ouvert moins d'une minute, au-delà des 40 derniers animes.

## 30/12/2026 (4) - Accueil : amis plus lisibles, triés, et ce qu'ils aiment

- **Photo coupée** : `.as-accueil .as-large small` coupe les textes trop longs, et rognait aussi l'anneau et le cadre. Rouvert pour ces
  cartes ; c'est le nom seul qui se coupe. Photo de 40 px, texte de 16 px.
- **Rangée complétée jusqu'à 12 cartes** (`amisAiment`, lib/auth/friends.ts) par les favoris et les notes de 8 et plus de chacun, tirés de la
  sauvegarde `taste`. Elle ne se remplit que quand l'ami ouvre son propre profil : sans elle, rien d'inventé. Profil privé, blocage : rien.
- **« Tous » ou un ami** : le `Bloc` à onglets, sans nouvelle requête.
- Fonds TMDB lus en une fois dans `tmdb_images_cache` ; six manquants au plus sont cherchés après la réponse, pour la visite suivante.

## 30/12/2026 (3) - Accueil : « Pour toi », image fixe des playlists, images d'épisodes des amis

- **La grande carte propose de tout** (`PourToi.tsx`, `lib/home/propositions.ts`) : suites, conseils, animes laissés en route, « À voir ».
  Toujours une seule requête AniList par jour depuis le navigateur ; elle demande aussi les relations des derniers finis. Les rangées
  « Parce que tu as aimé » et « Dans ta liste » disparaissent.
- **Une carte à la fois** : `scroll-snap` au doigt ; à la souris et aux flèches les crans sont coupés le temps du mouvement
  (`glideScroll.ts`), sinon Chrome recale chaque image et la carte saute.
- **Image fixe des playlists** : les règles de la fiche. Elle n'est plus dans `.as-pl-tete` ; pendant le vol, `data-vole` cache les deux.
  Au doigt, `sticky` se décolle dès que `<body>` a un `overflow` : classe `as-pl-ouverte`.
- **Amis** : images lues dans `tmdb_stills_cache`, une lecture par clé pour tous, sans appel à TMDB.

## 30/12/2026 (2) - Accueil : reprendre d'abord, une recommandation, des cartes plus grandes

- Luc : « Reprendre » et « Vu récemment » faisaient double emploi. La grande carte devient une recommandation (`Recommandation.tsx`), nourrie
  par `useParceQue` (déjà appelé pour la rangée du dessous : aucune requête de plus) ; sans notes, les mieux notés de la saison.
- « Nouveaux épisodes » est fondu dans « En cours ». Onglets gardés pour Playlists et En ce moment seulement.
- Affiches 220 px, épisodes 390, tuiles 350 sur PC.

## 30/12/2026 - Accueil en six blocs, ouverture des playlists refaite

- **17 rangées → 6 blocs à onglets** (`components/home/Bloc.tsx`), un panneau monté à la fois. Aucune requête de plus. `content.tsx`
  ne sert plus à l'accueil. « En cours » sort aussi de la liste du site, sans compte AniList.
- **Le retour ne s'animait pas si la visite commençait ailleurs que sur l'accueil** : `envol.ts`, chargé après le routeur, voyait
  `popstate` après `routeChangeStart`. Plus aucun ordre d'écouteurs : la croix et Échap lancent le retour, et un retour du
  navigateur se reconnaît à l'adresse, déjà changée quand la navigation commence. Fondu et glissement de page s'écartent s'il y a un `.as-envol`.
- **« Bords sombres »** : le voile gardait la taille de la tuile pendant que l'image grandissait. **Saccades** : `clip-path`
  se redessine à chaque image. Deux cadres emboîtés, `transform` précalculé en 40 étapes, joué par la carte graphique.
- **Images de playlist en 1920 px** : 85 sur 86 refaites depuis leur source, même cadrage vérifié (`net.json` à côté des sources).

## 29/12/2026 - Nouvel accueil, playlists et ouverture

- **86 playlists** (`lib/playlists/`, images et titres en `public/playlists/`) : une page statique chacune, aucune fonction Vercel à la
  visite. Contenu et notes figés dans `contenu.json`, refaits par `tools/playlists/rafraichis.mjs`. `contenu.ts` ne s'importe que
  dans une fonction serveur de `pages/` (sinon 965 animes partent chez le visiteur : `check-playlists`).
- **L'ouverture** (`envol.ts`) est un calque impératif hors de React : l'image vole pendant que Next change de page dessous, puis
  s'efface sur la même. `transform`, `clip-path` et `opacity` seulement. Un retour pendant le vol le renverse.
- **Accueil** : 17 rangées, une par fichier (`components/home/`), ordre dans `index.tsx`. Clé `index_server_v5` : un seul lot AniList,
  les images larges TMDB (films, n° 1 de la saison) résolues une fois et rangées avec. Le HTML du serveur ne porte aucune heure
  (`useMaintenant` y vaut `null`).
- **« Meilleurs de la saison » prend la saison d'il y a 25 jours** : au 1er janvier, celle qui commence n'a pas de notes.
- **« Tes amis regardent »** (`amisRegardent`) : retirer « Vu récemment » de son profil est le seul moyen de ne pas publier sa
  lecture, donc la rangée lit aussi la disposition. Les gros historiques ne sont lus qu'après ce tri, 16 amis au plus.
- Turbopack ne démarre pas ce projet (`__webpack_require__` dans `lib/ui/morceaux`) : `next dev` tout court.

## 27/12/2026 - Menu du profil sur PC : verre, avec Nouveautés, Discord et Signaler

- `MenuCompte` : la carte du visiteur, puis une ligne par lien (Luc, n° 20 parmi 20 mélanges). Les trois icônes quittent la
  barre du haut ; la langue n'est plus que dans les paramètres (`LanguageToggle` supprimé).
- Le fondu est sur l'élément flouté lui-même : une opacité sur un parent coupe son `backdrop-filter` jusqu'à la fin.
- 28/12 : le verre des cartes du profil (flou 13 px), moins transparent (0,74 → 0,66 au lieu de 0,34 → 0,2 ; 0,48 → 0,36 ne se voyait pas), et `display: none` au doigt, même si le navigateur annonce un
  survol (`pointer: coarse` ajouté à `TOUCH_MENU`) : `AccountSheet` y est le seul menu.

## 27/12/2026 - « /my-list » supprimée

- Adresse et page retirées (Luc). Avec un compte, c'était une vieille liste en double du profil. Sans compte, c'était le
  seul endroit où voir son profil et sa liste : il vit maintenant à `/profile/me` (`MOI`, lib/profile/href.ts).
- Lumières d'ambiance : les taches rondes deviennent un fond d'écran animé, des couleurs qui remplissent l'image et ondulent.
- Des trous sombres ou gris y passaient (Luc) : une couleur presque noire, et turquoise + rouge qui donne du gris. Les
  taches portent maintenant une place dans une gamme vive ; on mélange les places, jamais les couleurs.

## 27/12/2026 (nuit) - Une seule fenêtre de réglages à la fois

- Deux « i » ouverts à la suite se superposaient : le panneau de droite passe au-dessus du voile, donc rien n'empêchait
  le second clic. `useUneSeule` ferme la précédente, pour les « i » comme pour Langues, Lecteurs ou une confirmation.
- Délai avant l'aperçu au survol : 0,5 s pour tout le monde (Luc). Clé `aniscroll:preview:delay:v3` : les délais déjà
  choisis, sur l'appareil ou dans le compte, ne sont plus lus.

## 27/12/2026 - Lumières d'ambiance : une image inventée

- Le combat de Frieren divulgâchait (Luc) : plus de vidéo ni de YouTube dans cette explication. Des taches de couleur
  dessinées sur un canvas filent et rebondissent ; la lumière est ce même canvas, copié en 32×18 et flouté.

## 27/12/2026 (nuit) - Lumières d'ambiance sur un combat, synchro lisible

- **La scène chargeait deux fois** : Vidstack partait de zéro puis sautait au passage, avec une seconde vidéo pour la
  lumière. Une iframe directe avec `start=`, montée tout de suite, préparée dès l'approche du « i ». La lumière vient des
  couleurs du passage relevées d'avance (`aides/couleurs.ts`), donc elle suit aussi au téléphone.
- **YouTube ne livre que 60 s aux navigateurs qu'il juge suspects** (mesuré en Chrome sans écran, arrêt net à 59,94 s) :
  un extrait se choisit avant. Autre piège : une vidéo en pause se capture en noir.
- Un nombre qui passe d'un site à l'autre se montre en trois temps : il monte, le « +1 » voyage, il monte là-bas.
- « On » / « Off » en français aussi dans les scènes et leurs titres (Luc). Les phrases gardent « Éteint ».

## 27/12/2026 - Les « i » montrent le vrai site

- **Dix explications au lieu de treize** (qualité, économie et suites retirées). Les dessins en CSS faisaient « bidons »
  (Luc) : chaque scène affiche les vrais composants, dessinés à 560 px (400 au doigt) puis réduits d'un bloc.
- Composants ouverts pour ça, sans changer leur rendu : `DetailedList`, `CompactList`, `Row`, `Case`, `CorpsCarte`,
  `TexteLecteur`, `Pastilles`, `EpisodeLists` (`demo`), `TrailerVidstack` (`demo`). Le flou passe par le contexte
  `DemoSpoilers` : le réglage de la personne n'est pas touché.
- **La « grille » de la fiche ne montre que des numéros**, rien à cacher : la scène des spoilers montre la liste compacte.
- Extrait vidéo : la bande-annonce officielle par YouTube, rien d'hébergé. Une seule vidéo au doigt (deux faisaient
  fermer la page à Safari).

## 26/12/2026 (soir) - Parametres : curseurs sur une ligne, « i », sommaire juste

- **Le sommaire disait AniList dans Compte** : l'`IntersectionObserver` ne signale que ce qui change. En remontant, la
  section d'avant était déjà dans la bande, rien ne la rallumait. Calcul des positions à chaque défilement à la place.
- **Curseurs** : texte, rail et case sur une ligne, unité dans la case, réglé par `@container` (`.as-ligne`).
- **`flex-auto` dans `Choix`** corrigeait le débordement mais rendait les cases inégales. Grille à colonnes égales,
  même largeur partout, et « Pas encore vus » devient « Non vus ».
- **13 petits « i »** (`Aide`), dessins en CSS chargés à l'ouverture.
- **La mise en pause des inactifs ne se faisait jamais à l'ouverture du site sans synchro AniList** (retour anticipé dans
  `_app`). Trouvé en écrivant son explication, corrigé.

## 2026-12-26 — Paramètres, retouches de Luc

- Dix sections : AniList sous Compte (son logo en icône), Langue et Apparence séparées, Badges à part (une animation sur
  le site n'est pas une notification). « Qui voit mon profil » dans la carte du compte. Appareils repliés sous une flèche.
- **« Pause quand tu quittes l'onglet » retiré** : jugé inutile. Ne pas le remettre.
- **Classer les lecteurs « ne marchait pas »** : poignées bloquées tant qu'« Auto » était allumé, et mon banc l'éteignait
  avant de tirer. **Leçon** : essayer depuis l'état d'office. Geste du gestionnaire de listes sorti dans `useTri`.
- Débordement des choix : `flex-1` donnait la même largeur à « Tous » et « Pas encore vus » (`flex-auto`), et `max-sm:`
  regarde l'écran, pas le panneau de droite (`flex-wrap`).
- **Sortie d'un épisode** : deux interrupteurs, « sort » et « sort en VF », rangés dans les anciennes clés. La VF guette
  aussi « À voir » : une carte à la toute première VF (`vfNees`), relue une fois par jour.

## 2026-12-26 — Paramètres : 11 sections → 8, une seule logique

- Luc : « la même logique partout ». Interrupteur + options = `Groupe` ; éteint, les options sont bloquées (`disabled`
  et `inert`), jamais cachées. Curseurs tous pareils, sur le modèle des filtres du profil.
- `Reglages.tsx` (1 650 lignes) découpé : une section par fichier, lignes dans `Lignes.tsx` (`check-composants` y veille).
- Le pourcentage « compte comme vu » reste hors du groupe d'à côté : l'historique et la télé s'en servent aussi.
- Une fenêtre ouverte depuis les paramètres passe par `<Fenetres>` : le panneau de droite la couperait sinon.

## 2026-12-26 — Recherche : langues et affiches cassées ; formats courts, spoilers « pas encore vus »

- **Affiches cassées** : AniList répond sans autorisation CORS à une image chargée normalement, et sans `Vary`. Le
  navigateur garde cette copie 31 jours ; le service worker la redemandait en CORS et échouait. Donc cassé seulement pour
  les animés déjà vus. `cache: "reload"` dans la règle `affiches-liste`. **Leçon** : toute règle du service worker qui
  demande en CORS une image aussi affichée par la page a ce piège
  (`affiches-vues` et `bannieres-vues`, posées le même jour, l'avaient) ; `check-sw.mjs` le refuse.
- **Langues** : « VOSTFR », « VF », ou les deux, seulement ce que nos copies de lecteurs contiennent, sinon rien. Plus de
  « Sub » nulle part. Une requête par recherche (`langues?ids=`, 16 au plus), gardée 6 h dans Redis : la cloche s'en sert
  pour la VF, 24 h l'auraient trop retardée.
- **Formats courts** (< 15 min) cachés du programme sur demande ; durée inconnue : gardé. Clé Redis `new_schedule:v2`.

## 2026-12-26 — Paramètres : grand ménage

Luc : trop de réglages inutiles, et des boutons de mise au point. Ne pas les remettre.

- **Partis** : export du compte (`?export=1` aussi), fiches en pop-up (toujours en pop-up), démarrer en sourdine, se
  placer sur l'épisode en cours (toujours), l'interrupteur des langues (seul l'ordre reste), les mesures des lecteurs,
  tous les essais de notifications, « Installer l'app », le diagnostic iPhone et son journal.
- **Une ancienne valeur « coupé » n'est plus lue**, sauf `aniscroll:serverPerf:enabled` : qui avait refusé l'envoi des
  mesures ne doit pas recommencer à en envoyer. Le classement mesuré continue pour les autres.
- **L'ordre des langues existe en trois copies** : `langPref.ts`, et deux fois dans `earlySource.ts` (dont un script en
  ligne). Les changer ensemble, sinon le préchargement vise un autre lecteur que la page.
- **« Annoncer les badges »** remplace « Animation ». Éteint, `announce()` ne met rien en file : badge obtenu, rien à
  l'écran, rien de rejoué en rallumant.

## 2026-12-26 — Fiche : les titres des blocs sont là d'office

Luc : Relations, Synopsis, Tags… arrivaient après la page, en animation, « Détails » non. Animation `.as-blur-h2` et
`useBlurReveal` supprimés. Ne pas la remettre.

## 2026-12-25 — Fiche : les titres des blocs avaient disparu (Chrome 159)

`.as-blur-h2` partait avec `clip-path: inset(0 100% 0 0)`. Chrome récent compte cette découpe dans la surface vue par
l'IntersectionObserver : ratio 0, sous le seuil de 0,1, donc `data-revealed` jamais posé. Avant l'animation, seule
l'opacité cache le titre. **Ne jamais observer un élément découpé par son propre `clip-path`.**

## 2026-12-23 — Fiche : nouvelle palette (fond #0e0e16), PC et mobile

Luc : reprendre les fonds, box et couleurs secondaires de son autre site (s00295653.github.io/AniScroll),
garder le rose. Essayée d'abord sur une page de test (`/en/lab/palette`, supprimée), puis passée ici.
`#0e0e16` deviendra le fond de TOUT le site, plus tard : accueil, réglages, lecture et profil gardent le leur.

- **Une seule source** : `.fiche` (components/anime/v2/styles.module.css). À poser aussi sur ce que la fiche
  ouvre hors d'elle (panneaux, plein écran). `.tokens` n'a pas bougé : la page de lecture l'emprunte.
- La fiche mobile écrivait ses couleurs en dur : elle lit maintenant les variables. Le trait de la barre
  d'onglets reste en dur dans `MTabs` (chantier mobile en cours), couvert par `.fiche :global(.as-fiche-tabs)`.
- Le graphe en plein écran et la fenêtre OP/ED du PC n'avaient aucune variable : ils portent `.fiche`.
- **Piège** : une page qui rend la fiche avec `pageProps.info` à la racine est adoptée par la pop-up
  (`PageCloseButton`), qui la remplace. L'essai a d'abord montré l'ancienne palette pour cette raison.

## 2026-12-20 — Profil : les widgets du bas attendent qu'on approche

Accord de Luc. `WidgetGrid` montait les blocs visibles puis TOUS les autres, un par image. La suite
dépend maintenant du défilement : un demi-écran d'avance au repos, un écran et demi dès que la page
bouge, toujours un bloc par image. Cartes, titres et hauteurs sont là d'emblée : rien ne bouge.

- Au repos : 5 blocs sur 12 montés sur PC, 3 sur 12 sur mobile. Jusqu'en bas en 1 s : au pire un bloc
  visible vide 58 ms (PC, local), 0 sur mobile.
- En réorganisation, tout monte comme avant (on voit la grille entière).
- **Mesuré sur dev** (mobile, CPU ×4, médianes) : à 695 titres, blocage 1,6-1,8 → 0,6-0,7 s, fin du
  travail 5,2-5,4 → 2,1-2,7 s, éléments 2 388 → 1 183. À 3 475 titres, 1,8 → 0,6 s et 5,3 → 2,3 s.
  Le poids de la liste ne se voit plus à l'ouverture.
- **Méthode** : témoin = le MÊME build, `IntersectionObserver` forcé à une marge énorme pour nos
  blocs, en alternance. Rejouer la page d'un ancien build ne marche pas (fichiers partis, 0 ms).
- **Piège** : le code des blocs (`preloadBlocks`) reste chargé d'avance, sinon le premier défilement
  attendrait le réseau.

## 2026-12-19 — Profil : les grosses listes ne coûtent plus au chargement

Luc : « optimise énormément le chargement du profil, beaucoup de gens ont beaucoup d'anime ».
Le serveur n'était pas en cause (~260 ms) : le navigateur montait tout.

- **« En cours » et la vitrine** (`useGrowing`, widgets/common.tsx) : 24 cartes, puis la suite par
  tranches au défilement, en transition. Compteurs et glissements calculés sur la liste entière ;
  une carte rendue par le défilement n'est pas une nouvelle venue (ni fondu ni dépliage).
- **Transport v3** (`packEntries`) : colonnes transposées, titre double écrit une fois, id ôté de
  l'adresse de la couverture. 66,9 → 55,4 Ko compressés pour 695 titres, sans perte
  (`tools/checks/check-pack.ts`). `profile_digest` reste en v1 : la prod le lit.
- Vérifié en local à 695 et 3 475 titres : toutes les cartes arrivent, sans doublon.
- **Mesuré sur dev** (mobile, CPU ×4, médianes de 3) : à 3 475 titres, blocage 2,8 → 1,9 s, fin du
  travail 7,3 → 6,1 s, éléments 5 161 → 2 591. À 695 titres, blocage INCHANGÉ (1,7 s) : il vient de
  la page elle-même (tous les widgets montés, calculs de style et de mise en page), pas de la liste.
  Onglet Badges : 1,8 → 2,2 s au même banc, artefact probable : le 20/12, le même build donne tantôt
  0,06 s, tantôt ~1,9 s (une tâche tardive tombe dans cet onglet ou dans le suivant).
- **Piège** : en défilement automatique la vitrine doit rendre tout (elle boucle) : couper sur
  `more`, pas sur `limit`.

## 2026-12-19 — Accueil : l'image du carrousel reste fixe et s'assombrit au défilement

Luc : le même effet que la bannière de la fiche. Mêmes classes (`as-hero-fixe`, `as-hero-voile`,
`as-calque-barre`), au compositeur, PC seulement (mobile et Firefox inchangés).

- Le fond de la diapo est sorti dans `HeroFond` (pages/en/index.tsx), peint deux fois : sous les
  rangées (`-z-10`, conteneur en `isolate`) et dans le calque fixe sous la barre transparente.
- **Sous une fiche ouverte**, la fenêtre défile pour la fiche : l'image aurait sauté pendant le fondu
  d'ouverture et de fermeture. `FicheSheet` pose `data-fige` et `--as-fige-y` sur `#__next`, le CSS
  en déduit la position et l'ombre (même courbe que `as-hero-voile` : changer l'une = changer l'autre).
- **Rangées** : les dégradés pleins sous les flèches faisaient une bande sur l'image. Retirés, le
  masque `as-fade-x` fait déjà le bord.
- **Piège, en local seulement** : fermer « Nouveautés » arrête l'avance automatique du carrousel
  (déjà le cas avant ce changement ; dev.aniscroll.com tourne). Ne pas le chercher dans le héros.

## 2026-12-19 — Fiche : lumières de la bande-annonce rallumées à la bonne couleur, bannière fondue plus doucement

- **Lumières** (Luc : « elles reviennent de la mauvaise couleur, celle du thumbnail ») : éteindre le
  réglage démontait `TrailerGlow`, donc sa copie YouTube. Au rallumage la vignette éclairait la vidéo
  le temps du rechargement. La copie reste maintenant montée, en pause et cachée (prop `allume`), et
  le halo ne revient qu'une fois son horloge ANNONCÉE à moins de 0,3 s de celle du lecteur. Mesuré en
  local : retour après ~0,3 s en lecture, immédiat en pause, vignette jamais remontrée. Réglage allumé
  en pleine lecture pour la première fois : rien avant que la copie soit calée (non testé).
- **Bannière** (Luc : « transition encore plus smooth ») : la rampe finissait à pleine pente, on voyait
  où l'image s'arrêtait. Courbe en S et image jusqu'à 460 px (360 avant), contenu inchangé. Pas plus
  haut : une bannière AniList fait 1900×400. `lib/images/heroFade.ts`, partagé par le Hero, le calque
  sous la barre et le squelette. Fiche mobile inchangée.

## 2026-12-19 — Accueil : retour instantané et visible d'abord

Luc : « elle est très longue, surtout pour charger les images, et quand on y revient elle se recharge ».

- **Retour** (`lib/home/homeStore.ts`) : props, listes AniList, « Ajouts récents », diapo et rangées
  gardés dans l'onglet, puis remis au routeur sur `routeChangeStart` (`installHomeReturn`). Tout est
  dans le PREMIER rendu : c'est la hauteur fausse qui faisait tomber Retour 750 à 990 px trop bas.
  Props 30 min, listes 5 min, relues dès qu'une entrée change. Copie légère en `localStorage`
  (`aniscroll.home`) pour F5, effacée à la déconnexion.
- **Piège** : marquer la copie « à jour » au DÉPART de la requête perdait la réponse si la page
  était remontée entre-temps. Un numéro de version, posé à l'arrivée (`modifs()`).
- **Sans survol, plus de** bannières d'aperçus (1,45 Mo) ni de lecteur YouTube. Cartes cachées à
  droite : après `load`, rangée à moins de 200 px (au lieu de 1 200).
- **Mobile** : l'image principale, demandée à 0,35 s, finissait à 4,4 s : une trentaine de fichiers
  de fond partaient à l'hydratation. Ils attendent `apresChargement()`. La fenêtre de connexion était
  chargée fermée, sur toutes les pages : `dynamic` ne suffit pas, il faut `useMountedOnce`.

| dev, médianes | avant | après |
| --- | --: | --: |
| Retour : position | 750 px d'écart | exacte |
| Retour : requêtes de données | 2 (3 avec un compte) | 0 |
| Mobile 4G lente, LCP | 4,7 s | 3,1 s |
| PC, poids | 7,9 Mo | 5,6 Mo |

- **Non tenu** : PC visé à 3,5 Mo. Restent 1,5 Mo d'affiches qu'AniList ne sert qu'en PNG (wsrv bloque
  son domaine) et 0,76 Mo de vidéo des nouveautés, à la première visite seulement.
- Outils : `tools/browser-check/retour-accueil.mjs` (connecte / modifie / panne),
  `tools/checks/check-accueil.ts` (build-test), `lourdes` et `avant` dans `perf-measure.mjs`.

## 2026-12-15 — La bannière de la fiche clignotait au retour du lecteur

Luc : bouton retour du lecteur → la grande image du haut de la fiche « s'enlève et réapparaît ». Filmé sur dev (`tools/browser-check/retour-fiche.mjs`, une visite : fiche → Regarder → retour, écran image par image et opacité des grandes images) : l'animation venait de la `<img>` elle-même, opacité 1 → 0 en 200 ms puis 1 d'un coup.

- Cause : le fondu d'arrivée du site (`lib/ui/imageFade.ts`, 07/12) appelait `img.animate([{ opacity: 0 }])`. Une image-clé seule est l'**arrivée** de l'animation, pas le départ : toute image retenue par le fondu s'affichait, s'effaçait, puis revenait. Ça touchait tout le site depuis le 07/12, pas que la fiche. Correctif : `offset: 0`.
- Et la bannière n'aurait pas dû passer par le fondu : elle est en cache. Mais une image en `srcset` n'est jamais `complete` à son insertion (la taille se choisit après). L'outil garde maintenant les adresses déjà peintes dans l'onglet (`seen`) et ne retient plus celles-là.
- Vérifié sur dev après déploiement (L'Attaque des Titans, One Piece) : bannière et affiche à opacité 1 dès la première image de la fiche, aucun creux.
- Pas touché : le logo du titre (clearart) rejoue son entrée en fondu au retour (`MM_FADE_UP_CSS` du Hero), c'est voulu.

## 2026-12-14 — « Sortie » et « À JOUR » sur la même carte

Widget « En cours de visionnage » : bandeau « Sortie », et « À JOUR » à droite alors que l'épisode n'était pas vu. La liste du profil vient d'une copie (jusqu'à 24 h) : `nextAiringEpisode` y reste celui d'avant la sortie. Le bandeau lisait l'heure, mais « À JOUR » et « N restants » comptaient toujours `nextEpisode - 1`.

- `lastAired(e, now)` (lib/profile/aired.ts) : heure passée = épisode sorti. Utilisé par le widget, « Reprendre » (qui taisait l'épisode du jour) et « ép. X / Y+ » de Ma liste. Contrôle : `tools/checks/check-aired.ts`, dans build-test.
- Épisode sorti et déjà vu : « À JOUR » seul, sans bandeau (le suivant n'est pas encore connu).
- « Sortie » s'affiche à l'heure pile, plus une minute avant.
- Vérifié en local, horloge du navigateur avancée de 8 jours, cartes normales et petites.

## 2026-12-07 — Transitions partout et fluidité (docs/FLUIDITE-PLAN.md)

Luc : « des transitions partout, le site ne fait pas propre ». Phases 0 à 4 du plan faites
le même soir (`1b1dc01a`), contrôlées au CDP sur dev avec `reduce` actif.

- **Cause n°1 trouvée** : le poste de Luc répond `prefers-reduced-motion: reduce`, et une
  partie des animations existantes y étaient coupées (squelette de navigation, panneau de
  widget, pulsations de squelette). Règle généralisée : sous `reduce`, fondus gardés,
  amplitude à 0 (`--as-rise`), boucles décoratives retirées.
- **Fondu enchaîné entre pages** : `lib/ui/pageTransition.ts` enveloppe `router.sub` (appelé
  par Next une fois les données arrivées, promesse résolue au commit) dans
  `document.startViewTransition`. Lancer la transition au CLIC aurait figé l'écran pendant
  l'attente réseau. La fiche pop-up qui recharge l'accueil sous elle l'écarte
  (`skipNextPageTransition`). Piège de test : `router.push("/en/x")` atterrit sur `/fr/x`.
- **Images en fondu** : `lib/ui/imageFade.ts`, un MutationObserver après `load` ; Web
  Animations à image-clé unique `{opacity: 0}` pour ne rien écraser des transitions des
  composants et respecter une opacité 0 voulue.
- Onglets de la fiche (souligné qui glisse, corps en `startTransition`), fenêtres et menus
  (`usePresence` + `as-overlay`/`as-dialog`/`as-menu`), cascade recherche/catalogue,
  46 `transition-all` → propriétés explicites.
- **Mesure** (`tools/browser-check/smooth-measure.mjs`, vraie fenêtre, geste de défilement
  CDP) : sur PC le défilement était déjà fluide ; à CPU ×4 la recherche passe de 30 à 14
  images perdues (p95 25 → 12,5 ms). Le reste est dans le bruit d'une passe.
- Reporté : framer-motion hors de l'accueil (touche l'élément LCP pour ~30 Ko déjà différés).

## 2026-11-26 — BGM : la bande originale dans le menu Musique

Luc : « L no Theme » et les autres pistes celebres de Death Note manquaient au studio, alors que
MKissa les a. Nos trois sources (AnimeThemes, AnisongDB, AniPlaylist) ne connaissent que les
morceaux CHANTES. MKissa est de la famille AllAnime (id `RezHft5pjutwWcE3B`, CDN
`youtube-anime.com`) : un champ `show.musics` dans leur GraphQL (`api.mkissa.net` /
`api.allanime.day`), mp3 heberges chez eux, le tout derriere un defi Cloudflare interactif. Ecarte.

- **Chaine** (`tools/ost-resolver/bgm.py`) : compositeurs AniList (role `Music` exact, staff 50
  premiers) → albums Deezer dont l'ARTISTE est un compositeur et dont le nom, titre de l'anime
  retire, n'a que des mots generiques AVANT « soundtrack » (apres : sous-titre d'album libre,
  « - chainsaw edge fragments - ») → pistes jouees par un compositeur (ecarte « the WORLD (TV
  Size) ») → 30 plus ecoutees (`rank` Deezer) → YouTube via Piped : chaine = compositeur, duree a
  ±2 s de Deezer (meme master : L no Theme 184 s des deux cotes), titre proche ou corroboree par
  une 2e requete. Seules les pistes sures sont ecrites ; une video en double garde la plus ecoutee.
- Pieges mesures : JJK S1 prenait les OST de la saison 2 (« Hidden Inventory ») et du jeu
  (« Phantom Parade ») → regle des mots generiques ; AniList « Yuuki Hayashi » / Deezer « Yuki » →
  voyelles longues repliees ; « HUNTER×HUNTER (2011) » vs « HUNTER x HUNTER » ; natif
  « 東京喰種 トーキョーグール » (lecture katakana) ; « サウンドトラックCD » colle.
- Resultat top 50 AniList : 21 animes, 476 BGM, aucun album faux releve. Rates : compositeur non
  credite (Frieren, Demon Slayer), collectif ((K)NoW_NAME), OST absente de Deezer (JJK S1) ou de
  YouTube Music (Tokyo Ghoul : seules des reprises, rejetees). Franchise numerotee melangee
  (Dr. STONE S1 recoit les volumes 3/5/6) : non distinguable par le titre.
- Site : `anime_bgm` (une ligne par anime, `lib/db/animeBgm.ts`), ajoutees en fin de liste par
  /api/v2/anisongs (`kind: "bgm"`, slug `BGM1…`, `youtubeId`), comptees par theme-counts. Studio :
  pastille BGM turquoise, `music.url = ""` + `videoId` (comme un lien colle : pas de bascule TV /
  complete). Le bloc « génériques favoris » (ExtraBlocks) les ecarte : son lecteur est un `<audio>`.
  Caches montes : `as-music-cache-v10`, anisongs `?v=7`, theme-counts `&v=4`.
- Cron `resolve-anime-bgm.yml` (04:00 UTC, 200 animes, `checkout ref: dev`) : ne tourne que depuis
  main. Un vide se refait apres 60 jours.

## 2026-11-17 — Audit des sources du studio : Wallhaven mal range, mappings fanart perdus, musiques en double

Controle chiffre contre les sites eux-memes (API Wallhaven, fanart.tv, AniList, MyAnimeList,
itemshop.gg, TMDB), pas contre nos totaux.

- **Wallhaven, couverture** : 88 902 images en base pour 88 904 sur le site aux filtres de la
  galerie (SFW, paysage, >= 1920x1080). Par serie, 97-100 % (le reste : < 4 favoris). Les « 250 000 »
  de memoire = categorie Anime avec le sketchy (265 336) ; SFW toutes tailles = 164 738.
- **Wallhaven, rangement — le gros defaut** : la franchise etait une union-find sur les relations
  AniList, et un crossover soude deux series (« Dream 9 Toriko & One Piece & Dragon Ball Z » : 101
  animes dans la « franchise » de DBZ, 1 121 images Dragon Ball sous One Piece ; Nisekoi sous
  Bakemonogatari ; Love Live sous Yohane). Desormais un parcours par image : SEQUEL/PREQUEL suivis,
  PARENT/SIDE_STORY/SUMMARY seulement si l'oeuvre d'arrivee est nommee par les tags (serieConfirmee).
  Et la parenthese d'un titre AniList est retiree (« Hunter x Hunter (2011) » : 12 images -> 159).
  `attribuer.mjs --diff [--appliquer]` n'ecrit que les ecarts : applique le 17/11, 259 000 lignes
  retirees, 3 800 ajoutees, + 4 123 lignes jamais etiquetees de l'ancienne recherche par titre (dont
  157 images devenues sketchy chez Wallhaven, collees a Lilac, Violet!?, ONE…).
- **fanart.tv** : 20 titres compares a l'API, identiques a l'image pres. MAIS le script qui posait
  `anime.tvdb_id/tmdb_id` a disparu en mai : aucun anime entre depuis n'avait d'identifiant, donc
  refresh-fanarts ne le voyait jamais (SnK avait meme perdu le sien). refresh-fribb comble
  maintenant ces trous depuis fribb_map (229 animes, dont SnK, Mushoku III, Edgerunners 2,
  Kusuriya 3) et n'ecrit plus que les lignes Fribb changees (0 au lieu de 20 924 par passage). Les
  films tournent aussi par septiemes (ils n'etaient revus que via /movies/latest). `--ids=` pour un
  rattrapage ponctuel (lance sur les 1 929 animes mappes sans aucune image).
- **Musique** : AnimeThemes en 503 le 17/11 -> theme-counts rendait `{}` (tout jete) et themes/[id]
  rendait 0 theme malgre un cache d'une semaine. Corriges : comptes sans AnimeThemes, cache perime
  servi. Doublons de romanisation entre AnisongDB et AniPlaylist (« Chu, Tayousei. » / « Taiyousei »,
  « 2-oku » / « Nioku », « Haru » / « Hareru ») : `sameSong` (meme artiste + distance d'edition).
  Contre MAL sur 14 titres : rien ne manque hors 2 ED absents d'AnisongDB (HxH « Understanding »,
  Steins;Gate « Fake Verthandi »), a revoir quand AnimeThemes reviendra.
- **Personnages** : identiques a AniList (comptes par pages ; le `pageInfo.total` d'AniList dit 500
  partout, il ment). **Cadres** : 693/698 — `sync-avatar-frames.yml` (et `anilist-catalog.yml`)
  ne sont pas sur main, leur cron n'a jamais tourne.
- **Base** : index retires (idx_fanart_anime couvert par l'UNIQUE, idx_fanart_label par
  idx_fanart_classifier, idx_wh_atag / idx_wh_frais des scripts remplaces) — query-cost inchange.
  La copie morte d'`anime_fanarts` dans la base CACHE (123 918 lignes, figee au 31/10) supprimee
  apres verification : toutes ses lignes sont dans la base fanarts. Consequence : le repli de
  turso-fanarts.ts sur la base principale rend desormais des galeries vides, plus des images figees.
- Fanart par saison : loadFanarts ecarte les `season*` numerotees pour une autre saison TVDB que
  celle de l'entree (fribb_map.tvdb_season) — SnK S1 montrait les affiches de la Final Season.
- **Studio** : Echap annule un glisser, une perte de focus le termine ; `bingoCells`/`bingoSeason`
  bornes a 6000 car. (un 5x5 de tags longs depassait 800 et la grille etait jetee en silence).

## 2026-10-31 — Wallhaven : toute la categorie Anime, attribuee par les tags

Etat trouve : l'aspiration du 13/09 avait tourne une fois, puis plus rien (ni tags, ni increment).
Et elle ne trouvait que **34 690 images distinctes sur 88 625** que Wallhaven a dans la categorie
Anime aux filtres de la galerie (SFW, paysage, >= 1920x1080) : elle cherchait anime par anime avec
le titre anglais, et Wallhaven ne rend rien pour « Attack on Titan Season 2 », « Howl s Moving
Castle » (apostrophe aplatie) ou « HAIKYU » (au lieu de « Haikyuu ») — 170 des 500 animes les plus
populaires sans une image. Les 126 000 lignes de `wallhaven_image` comptaient chaque image une fois
par membre de franchise ; l'ancien etiquetage refaisait donc la meme requete ~3,5 fois.

Nouvelle chaine (workflow `wallhaven`, 3 creneaux de jour, 40 requetes/min) :
`catalogue.mjs` (toute la categorie dans `wallhaven_brut`, 3 693 pages) -> `etiquette.mjs` (une
requete par image, les plus aimees d'abord, rien sous 4 favoris : jamais affichable) ->
`attribuer.mjs` (aucune requete : tags et leurs alias -> titres AniList exacts -> franchise par les
relations SEQUEL/PREQUEL/PARENT/SIDE_STORY/SUMMARY). La galerie lit toujours `wallhaven_image` :
rien ne change cote site. Regles fixees sur un essai de 90 images : nom complet seulement dans les
categories qui rangent des oeuvres (Series, Anime & Manga, Movies, Games…) — `umbrella`, « looking
back » et l'alias `pigtails` de « twintails » donnaient des animes homonymes ; la parenthese d'un
personnage compte toujours (« Guts (Berserk) ») ; tags `(hentai)` ignores. 64 des 90 images ne
nomment aucune serie (personnages originaux) : elles n'appartiennent a aucun anime, c'est attendu.
Anciennes lignes de la recherche par titre : gardees si les tags confirment la serie, retirees s'ils
la dementent. crawl/tags/quotidien.mjs marques remplaces.

## 2026-10-20 — Studio : un épisode en fond de profil

Le menu Vidéo passe en accordéon comme Image : un anime ouvert déplie sa bande-annonce puis tous ses épisodes (/api/v2/episode). Un épisode choisi se découpe au rail de la barre, et un menu Lecteur ne propose que les lecteurs qui ont l'épisode, langue entre crochets ([VOSTFR], [VF], [MULTI]).

RIEN N'EST STOCKÉ EN URL : un flux d'épisode est un HLS signé qui expire en 1-4 h, et celui de Vidmoly/Ansembed ne vaut que pour l'IP qui l'a obtenu. Le profil garde `episode: {n, server}` + `animeId` (`lib/profile/dressing.ts`), et chaque visiteur résout le flux au chargement (`lib/profile/episodeStream.ts` : `/api/v2/source`, extraction navigateur pour Vidmoly/Ansembed), lu par hls.js dans `PlateBackground`, muet.

Coût accepté par Luc : 1 appel `/api/v2/source` par visite d'un profil à épisode, ~27 ms de Fluid CPU (mesure du 22/09) — ~5,6 % des 4 h à 1 000 visites/jour. Vérifié en local : Frieren ép. 1, Frembed (direct) et Megaplay (proxy) lus par hls.js, saut au début de l'extrait compris.

## 2026-10-17 — Case musique du profil : petit carré, égaliseur

La case YouTube du profil (`YouTubeMusic`, `card.minimizable`) : grande
(240 px) 5 s à l'arrivée, puis carré de 48 px aux bords arrondis ; le survol
la rend grande. Tout en `transform` : animer width/height remettait en page
à chaque image une iframe 200 fois plus grande (saccades). L'iframe ne capte
plus la souris (`pointer-events-none`), sinon le survol du petit carré
n'était vu qu'en retard. Deux lumières (grande, petite) qui suivent la case en
transform + fondu ; jamais de flou animé.

Témoin de lecture : 8 barres au pied de la case, resserrées, chacune avec
quatre hauteurs et sa durée tirées du morceau (motif qui ne se répète pas).
Elles ne suivent PAS le son. Un vinyle a été essayé à la place, puis Luc a
gardé les barres.

Mouvement : d'abord des animations CSS par rôle (idée de pill-player, qui
ne lit pas non plus YouTube). Vu image par image, c'était faux : les barres
d'un même rôle bougeaient d'un bloc et la caisse claire creusait un trou au
milieu. Remplacé par un calcul à chaque image (`lib/profile/eqMotion.ts`),
calé sur le temps du lecteur : battement du morceau, grosse caisse / caisse
claire / charleston reçues par chaque barre selon sa place (cloches larges :
voisines liées, jamais en bloc), fond qui baisse vers les aigus, bruit lent
par barre, énergie sur ~16 temps, montée vite et retombée douce. Banc :
un film de 30 images à 0,08 s rendu en Chrome sans tête, avant de pousser.

**Ce qui a été essayé puis retiré le même jour, pour ne pas le refaire :**
- le son d'une iframe d'un autre site est hors d'atteinte d'une page ; seules
  les extensions et la capture d'onglet (fenêtre à chaque visite) y arrivent ;
- une COPIE servie par un Worker (`worker-ytaudio/`, l'extracteur InnerTube
  des trailers ressuscité, `lib/profile/musicAnalyser.ts` + `AnalyserNode`) :
  déployée, puis refusée en bloc par YouTube (`LOGIN_REQUIRED` sur deux
  morceaux, deux clients, avec et sans identité). YouTube juge l'ADRESSE de
  datacenter, pas le volume. Worker supprimé, variable retirée ;
- une ESTIMATION tempo (Deezer) + structure (paroles synchronisées LRCLIB) :
  mesurée sur 69 génériques AnimeThemes, 25 % seulement ont l'un des deux.
  Non construite.

Détail des sources dans `docs/RESSOURCES.md` (section égaliseur).
Piège en route : une variable passée à `vercel env add` par un tube
PowerShell reçoit un BOM en tête (adresse invalide, échec muet).

## 2026-10-13 — Studio : fonds à motifs sur la plaque de couleur

Treize motifs (`lib/profile/patterns.ts`), retenus par Luc parmi les 100 d'un
catalogue en artefact (« Fonds à motifs », numéros d'origine en commentaire ;
une série 2 de 50 dégradés/glow/néons y attend son tri). Tout en CSS :
dégradés et tuiles SVG `data:`, rien à servir ni à mettre en liste blanche.
Stocké : l'identifiant seul, dans `Dressing.pattern`, gardé uniquement avec
`kind: "color"` ; le dessin se recalcule à l'affichage dans la couleur
choisie, sur le fond sombre `#15161d` (la base « Sombre » du catalogue).
Le sélecteur de couleur suit aussi la largeur du panneau (requête de
conteneur), plus celle de la fenêtre.

Puis, même jour : zoom ×1–×8 au dixième (défaut ×4, les px de la valeur CSS
sont multipliés : rendu net), couleurs PLEINES pré-mélangées au fond (deux
traits qui se croisent ne s'additionnent plus), défilement infini d'une
période exacte par motif (`PERIOD`, translation CSS, vitesse en px/s), mosaïque
d'une seule grande tuile. « Diagonales fines » retiré, Kikkō hanabishi et Tokusa
ajoutés (série wagara du catalogue), liste triée du plus simple au plus
chargé. Le sélecteur remplit la colonne (`grow`), le carré prend le reste.

## 2026-09-24 (suite 18) — La date à égale distance du haut et de la droite

La ligne a `py-3` (12 px) et `px-3.5` (14 px). La colonne de la date prend
`mt-0.5` : 14 px des deux côtés.

## 2026-09-24 (suite 17) — La date toujours en haut de la ligne

Sans bouton Détail, la colonne de la date suivait l'`items-center` de la ligne
et se retrouvait au milieu. Avec `self-start`, la colonne est toujours collée en
haut, avec ou sans bouton.

## 2026-09-24 (suite 16) — La date d'obtention au-dessus du bouton Détail

Posée sur la ligne du titre (suite 14), la date flottait au milieu de la ligne,
à gauche du bouton Détail. Elle forme maintenant une colonne à droite avec lui :
la date en haut, le bouton dessous (`flex-col items-end`). Sans bouton Détail,
elle est seule dans la colonne. `components/profile/ProfileBadges.tsx`.

## 2026-09-24 (suite 15) — La condition du badge débloqué passe à la ligne

Dans l'animation d'obtention (`components/shared/AchievementToast.tsx`), une
condition trop longue finissait en ellipse. Elle passe maintenant à la ligne
(`whiteSpace: normal`). Sa largeur est fixée à celle de la carte ouverte moins
ses marges (`CARD_W - 48`, soit 312 px) : sinon le texte se replierait à chaque
pixel de l'ouverture en largeur. La carte grandit en hauteur et reste centrée
sur le jeton (`alignItems: center`). Le nom garde son ellipse.

## 2026-09-24 (suite 14) — Détail pour les faits de liste, date en haut à droite

- **Plus de badges avec détail**, en liste d'anime, avec les règles de
  `derive.ts` : « Titre à rallonge » (titres > 100 caractères), « D'un coup »
  (commencé et fini le même jour, plus d'un épisode), « Par la fin », « Impatient »
  (titres pas encore sortis), « Jamais deux sans trois » (les plus revus d'abord),
  la taille de la liste, et les compteurs d'anime terminés, notés et revus.
  `Derived` expose `entries` (toute la liste) et `fuzzyDay` est exporté. Les
  épisodes, les minutes et les séries de jours n'ont pas de liste à montrer : pas
  de détail. Les faits oui/non sont vérifiés comme « liste non vide = acquis »
  dans check-catalog (1160 assertions).
- **La date d'obtention** remonte sur la ligne du titre, à droite : le milieu de
  la ligne est laissé aux boutons Détail et paliers.

## 2026-09-24 (suite 13) — Pas de détail sur un badge à un seul anime non obtenu

Le bouton **Détail** est retiré d'un badge dont la cible vaut 1 (« Pépite
méconnue ») tant qu'il n'est pas obtenu : sa liste ne pourrait être que vide. Les
badges à seuil ou à cases (années, A-Z…) le gardent, même non obtenus. Une
première version (9eaf6632) le retirait de TOUS les badges non obtenus, un
malentendu corrigé dans la foulée. `components/profile/ProfileBadges.tsx`.

## 2026-09-24 (suite 12) — Le détail d'un badge : quelles cases manquent, et quels anime remplissent les autres

« Toutes les années » à 22 / 57 pose aussitôt « lesquelles ? ». Un bouton
**Détail** sur les lignes concernées ouvre un panneau (même coque que celui des
paliers, sortie en `PopShell`) :

- **grille** pour les ensembles à couvrir — années (1970 → année en cours),
  lettres A-Z, tous les genres, tous les tags, tous les lecteurs — et le
  classement des studios. Case manquante en pointillés, case remplie teintée
  avec son nombre d'anime ; un clic la déplie en liste (vignette, titre, année,
  lien). Filtres Tous / Manquants / Couverts quand il y a des deux ;
- **liste** des anime qui comptent pour un seuil — genre, tag, films, avant une
  année, pépites peu vues, studio nommé.

`lib/badges/detail.ts` rejoue la mesure avec les MÊMES règles que `derive.ts`
(`titleOf` exporté pour l'initiale ; `vocab` et `displayedHosts` ajoutés à
`Derived`). Calculé à l'ouverture seulement. Chez soi seulement (les données
sont celles de l'appareil) et jamais sur un secret verrouillé.
`check-catalog.mjs` vérifie pour chaque badge à détail que les cases remplies
égalent le courant de `measure` : 1 122 assertions.

## 2026-09-24 (suite 11) — L'avancement des badges de temps dans l'unité de leur plaque

Les compteurs de temps sont en minutes (`metric.of: "minutes"`) : « Cent jours
d'anime » lisait « 126 982 / 144 000 » sous une plaque « 100 J ».
`progressText` lit l'unité sur le seuil — multiple de 1 440 minutes → jours
(1 J … 365 J), sinon heures (10 H) — et arrondit vers le BAS (143 999 minutes
ne font pas cent jours) : « 88 / 100 j ». La barre reste calculée sur les
minutes brutes. Liste et panneau des paliers passent par la même fonction ;
clés `badges.ui.unit.{h,d}` (j / d).

## 2026-09-24 (suite 10) — Une barre à zéro est vide

`Bar` (widgets/common) pose un plancher — 2 % de la piste, et au moins sa
hauteur — pour qu'un PETIT avancement se voie. Appliqué à zéro, il dessinait un
bout de barre sous « 0 / 20 ». À zéro, plus de remplissage du tout ; le
plancher reste pour tout ce qui est au-dessus. Vaut pour tous les usages
(badges, blocs de liste, blocs d'appareil).

## 2026-09-24 (suite 9) — La date d'obtention : centrée, et rien qu'elle

La pastille était posée sur la ligne du titre, donc collée en haut à droite
d'une case de ~120 px. Elle passe dans la rangée principale (`items-center`),
centrée comme le chevron des paliers. Elle perd sa coche et « Obtenu · » :
redites du jeton coché et de la case teintée. Même composant dans le panneau
des paliers, qui suit. Clé `badges.ui.obtained` retirée (plus aucun usage).

## 2026-09-24 (suite 8) — La liste du profil : le flou, et un clic qui ne gèle plus la page

**Mesuré au CDP sur dev** (profil de 682 titres, visiteur) : page en 1,3 s
(TTFB 237 ms, `__NEXT_DATA__` 272 Ko), vignettes paresseuses (17 requêtes à
l'ouverture, la pire à 386 ms). Ce qui est lent, c'est le CLIC : l'onglet
rendait les 682 lignes d'un bloc, une tâche longue de ~140 ms pendant laquelle
rien ne répond — la pilule des onglets ne part qu'après, puis tout arrive
d'un coup.

- 40 lignes rendues tout de suite, le reste dans une `startTransition` (React
  la découpe et l'interrompt) ; la clé filtre|note fait repartir de 40 à
  chaque nouvelle sélection sans rendu de remise à zéro.
- `.as-list-row` : `content-visibility: auto` + `contain-intrinsic-size: auto
  77px` (hauteur réelle d'une ligne), les lignes hors écran ne sont ni mises en
  page ni peintes.
- Le flou : les blocs de la liste, les pastilles de statut inactives et la file
  « À suivre » prennent `as-stat-card` (la file aussi sur /my-list, où la
  classe ne pose que son fond sombre, faute de papier peint).
- Lueur de « Toutes les raretés » ramenée à celle d'une pastille : six ombres à
  22 % (1 − 0,78⁶ ≈ 0,77) au lieu de six pleines.

À re-mesurer une fois déployé : la tâche longue au clic doit disparaître.

## 2026-09-24 (suite 7) — Le menu de rareté sans défilement ; la pilule des onglets glisse

- **Menu de rareté** : `.le-dd-compact` plafonne la liste à 240 px (fait pour
  les listes de l'utilisateur, en nombre libre) — les sept choix fixes en
  débordaient d'un. `.as-dd-full` lève le plafond pour ce menu seul.
  « Toutes les raretés » reçoit une lueur des six couleurs : une ombre par
  rareté, décalée vers l'angle où la roue conique porte sa couleur (le
  `Dropdown` accepte un `glow`).
- **Onglets du profil** : la pilule rouge est UN élément qui glisse vers
  l'onglet actif (`transform` + `width`, 420 ms), au lieu d'un fond par bouton.
  Au premier rendu (serveur compris) le bouton actif porte encore son propre
  fond ; la pilule le relaie au même endroit après mesure, sans transition,
  puis seulement ensuite glisse. Un `ResizeObserver` la recale quand un libellé
  change de largeur (le compteur de « Ma liste », la police).

## 2026-09-24 (suite 6) — Les pastilles du menu de rareté sont les anneaux ; les cases du panneau ont un bord

- **Pastilles** : elles prenaient `RARITY[r].ic`, la couleur de l'ICÔNE, pâle
  (pêche pour Mythique, lavande pour Épique), alors qu'on retient d'un jeton la
  couleur de son ANNEAU. Les dégradés des anneaux sortent de BadgeDefs pour
  vivre dans `rarity.ts` (`RING_STOPS`) : le SVG du jeton et la pastille CSS
  (`ringSwatch`, 153° comme le vecteur x2=.5/y2=1) lisent la même source et ne
  peuvent plus dériver. `RING_HUE` donne le milieu exact de chaque anneau pour
  la lueur et la teinte du bouton, là où un dégradé ne se mélange pas.
  « Toutes les raretés » : une roue des six. Le `Dropdown` accepte un `swatch`.
- **Bord des cases du panneau** : une case obtenue reprend la carte de
  l'onglet — anneau `inset` teinté (une ombre : pas de bordure sous laquelle le
  fond se répéterait, cf. suite 5) et une plaque sur toute la largeur. Le
  dégradé seul s'éteignait à 70 % et la case n'avait plus de bord droit.

## 2026-09-24 (suite 5) — Le panneau des paliers : un vrai flou, et plus de trait à droite

Mesuré au CDP sur dev, panneau ouvert :

- **Le trait vertical au bord droit de chaque case** venait de la bordure
  transparente de 1 px des lignes. Un fond se cale sur la boîte intérieure
  (`background-origin: padding-box`) et se RÉPÈTE sous la bordure : la colonne
  de droite reprenait le début du dégradé `90deg`, sa partie teintée, d'où un
  trait de la couleur de la rareté. Présent avant la refonte de l'après-midi.
  Bordure retirée : le cadre de sélection porte la sienne.
- **Le flou du panneau ne se voyait pas** : même image avec ou sans son
  `backdrop-filter`. Le voile derrière floutait déjà (10 px) et assombrissait à
  0,62 : le panneau floutait une surface déjà floue et presque noire. Le voile
  ne floute plus et n'assombrit qu'à 0,42, le panneau passe à 0,40 → 0,34 de
  teinte : la page se devine floutée au travers, comme sur les cartes du profil
  (page nette autour, flou dans la carte). Prévisualisé en injectant le CSS sur
  dev avant d'écrire le correctif.

## 2026-09-24 (suite 4) — Le panneau des paliers se sélectionne ; filtre par rareté ; onglets floutés

**Barre d'onglets du profil** : seule surface sans `as-stat-card`, donc sans le
flou du studio — l'illustration restait nette derrière « Aperçu / Ma liste /
Statistiques / Badges ». Elle prend la classe comme les autres.

**Filtre par rareté** (d'abord livré comme un tri, remplacé à la demande dans
l'heure) : menu à côté des filtres, « Toutes les raretés » puis chacune des six,
avec sa pastille. Une échelle montre le palier DE la rareté choisie, même quand
ce n'est pas le palier du moment (sous « Mythique », « Légende » plutôt que
rien) ; « streak » a deux paliers peu communs, d'où la même règle que le palier
du moment : le premier non atteint, sinon le dernier. Un secret verrouillé ne
répond à aucune rareté (son jeton la cache, le ranger sous l'une la donnerait).
C'est le menu des réglages de widget (`Dropdown`, désormais exporté de
WidgetSettings) : il a appris à se fermer au clic à côté et à Échap, ce qui
profite aussi aux réglages. L'en-tête passe en `z-20`, sinon les cartes
suivantes (chacune son contexte d'empilement) recouvraient le menu.

**Panneau des paliers** :
- fond en verre (translucide, `blur(24px) saturate(1.4)`). Le voile est
  devenu un calque FRÈRE du panneau : parent, il était la racine de fond du
  panneau, dont le flou n'aurait vu que sa teinte unie ;
- le défilement de la page ne gelait pas : `overflow: hidden` était posé sur
  `body`, mais `html` porte `overflow-x: clip`, donc la valeur de `body` ne
  remonte plus à la fenêtre. Posé sur `html` aussi (même remède qu'Artworks) ;
- un clic sélectionne un palier : UN cadre unique glisse vers lui en prenant la
  couleur de sa rareté, son jeton grandit (dessiné à 66 px, réduit par
  `transform` pour que la taille s'anime), sa condition et sa barre se déplient
  (`grid-template-rows` 0fr → 1fr) et la barre se remplit. Le trajet du cadre
  est en JS parce que sa cible bouge pendant qu'il voyage : chaque image vise la
  position COURANTE de la ligne. Un palier obtenu montre une barre pleine ;
- survoler un autre palier fait grossir TOUTE SA CASE (2,5 %, léger
  dépassement). Par la propriété `scale` et pas `transform` : l'arrivée des
  lignes anime `transform` en `fill-mode: both`, et une animation l'emporte sur
  un `transform` de survol, qui aurait été ignoré ;
- les paliers non obtenus portent les pointillés de l'onglet, sauf sélectionnés
  (le cadre dessine déjà le bord).

Aucune de ces animations n'est coupée sous `prefers-reduced-motion` : le Chrome
de l'utilisateur répond `reduce` sans qu'il l'ait demandé (cf. mémoire).

## 2026-09-24 (suite 3) — Le flou du studio remplit de nouveau toute la carte

**Le symptôme** : sur l'onglet Badges, « le blur ne fait pas la taille de la
box entière », et sur toutes les cartes.

**Mesuré au CDP** (profil Lucyd-952364, flou réglé à 11 px, ligne de badge
1248 × 124) : le `::before` couvre bien toute la carte, mais son masque (deux
dégradés croisés, fondu `min(1,5 × flou + 4 px, 30 %)`) le faisait s'éteindre
sur 20,5 px à chaque bord. L'illustration restait donc NETTE sur une bande tout
autour de chaque carte, et se lisait comme un flou plus petit que la boîte.
Capture sans le masque : flou d'un liseré à l'autre, rien d'autre ne bouge.

**Le correctif** : le masque est retiré, le calque garde son `backdrop-filter`
jusqu'au bord. Ce masque datait du matin même (entrée « Le bord du flou
n'était pas celui du badge ») : il répondait au « rectangle flou à bord
franc ». Or chaque carte a son liseré (anneau, ou pointillés pour un badge non
obtenu) : c'est lui qui dessine le bord, et le flou s'y arrête comme un verre
dépoli s'arrête à son cadre. L'aperçu du studio (`.as-frost`) partage la règle
et suit sans modification.

## 2026-09-24 (suite 2) — Les noms des badges, relus un par un par l'utilisateur

La première réécriture (plus bas) misait sur l'humour et les répliques de
fandom ; à l'écran, l'échelle des épisodes (« Le pilote → Tu dors quand ? »)
ne se lisait pas comme une progression. Règle retenue : **le nom dit ce que le
badge récompense, et une échelle se lit comme une progression**.

Les 176 noms ont été proposés dans une page de relecture (artifact claude.ai)
où l'utilisateur validait, modifiait ou redemandait chaque nom : 172 validés,
les autres gardent leur nom actuel (règle « pas touché = nom actuel »), sauf
`fin-200`, dont le nom actuel « Vétéran » aurait doublonné `ep-5000`. Aucun
doublon fr ni en, vérifié sur les locales générées. Conditions inchangées.

## 2026-09-24 (suite) — Les 176 badges renommés, et une condition qui mentait

**Tous les noms et toutes les conditions sont réécrits, en français et en
anglais**, dans `tools/badges/catalog.data.mjs` puis régénérés par
`gen-catalog.mjs`. Ids, icônes, pastilles et métriques n'ont pas bougé : rien
ne change dans les données des utilisateurs, un badge obtenu le reste.

La direction : des noms qu'un fan donnerait, pas un catalogue. Les paliers
écrivaient leur chiffre en toutes lettres (« Deux cent cinquante épisodes »)
alors qu'il est déjà sur la plaque du jeton ; ils racontent maintenant une
progression (« Le pilote → Tu dors quand ? »). Les secrets d'œuvres passent par
les répliques que le fandom reconnaît (Tatakae, Plus de 9 000 !, Mille moins
sept). Les conditions sont à l'impératif et au tutoiement, comme le reste de
l'onglet (« Ce que tu as débloqué »). Plus aucun tiret cadratin dans les
libellés.

**`big-three` promettait autre chose que ce qu'il mesure.** La condition disait
« Commencer un anime du big 3 », mais la métrique `works` compte les anime
TERMINÉS, en mode `any` (`lib/badges/measure.ts`). Elle dit maintenant
« Termine One Piece, Naruto ou Bleach. » La rareté (peu commun) reste à
revoir : terminer Naruto, c'est 220 épisodes.

Trois conditions resserrées au passage, lues dans le code et non dans
l'ancien libellé :

- `night-12` : une grappe d'épisodes d'un seul tenant, pas une nuit du
  calendrier → « dans la même séance ».
- `oav` : le drapeau tombe aussi sur le format `SPECIAL` → « un OAV ou un
  épisode spécial ».
- `two-voices` : `noteLang` accepte les deux ordres → « en VO et en VF », plus
  « VO puis VF ».

Piège noté : `gen-catalog.mjs` réécrit « Vérifié le <aujourd'hui> » dans
`lib/badges/works.ts` à chaque lancement, même sans `check-works.mjs`. Le
tampon a été annulé, les ids n'ayant pas été revérifiés.

## 2026-09-24 — Le bord du flou n'était pas celui du badge : c'était la carte d'à côté

**Trois versions du voile de la notification ont corrigé un bord qui n'était pas
le sien.** Les captures des 23 et 24/09 (« on voit la bordure de la box »,
« démarcation nette ») montraient toutes la même zone : le bord de la **carte de
stats à gauche de « 5261 »**, dans le héros du profil — intérieur flou,
extérieur net. Ce flou était celui de la carte elle-même : le curseur « Flou »
du studio de bannière (11 px sur ce profil) pose un `backdrop-filter` sur toutes
les `.as-stat-card`, coupé net à leur bord. Le voile, lui, s'étend à 260 px du
centre ; cette carte finit à 257 px à gauche du centre. Taille fixe, trois
voiles, six anneaux `clip-path` : chaque version se défendait, aucune ne pouvait
toucher ce bord.

Mesuré sur dev, à défilement identique (énergie de Laplacien, la netteté
locale) : **10,6 juste au-dessus du bord haut de la carte, 1,6 juste en
dessous.** Une marche, exactement ce que montraient les captures.

**Le correctif est sur la carte, et il n'ajoute aucune couche.** Le flou passe
sur un `::before` masqué par deux dégradés CROISÉS (`mask-composite:
intersect`) qui l'éteignent jusqu'à zéro avant le bord, sur les quatre côtés —
fondu de 1,5 × le rayon + 4 px, plafonné à 30 % du côté. Un radial n'aurait
flouté qu'une amande au centre d'une ligne de badge de 900 × 60. La carte garde
son liseré et sa teinte ; `isolation` et `position` (sous `:where()`, donc à
spécificité nulle, `sticky` et `absolute` gardent la main) lui rendent les deux
rôles que lui donnait son filtre, contexte d'empilement et bloc conteneur.

**Au passage, un gain pour tous les autres profils** : `blur(var(--as-plate-blur,
0px))` n'était pas gratuit. Un filtre nul reste une couche que le compositeur
relit à chaque image, et il y en avait une par carte sur TOUS les profils — 176
sur l'onglet Badges. Le calque n'existe plus que sous `.as-plate-frosted`,
posée sur `<html>` par ProfileHero avec la variable. L'aperçu du studio prend le
même calque (`.as-frost`) : il montrait encore le rectangle à bord franc.

Ce qu'il faut en retenir :

- **Avant de corriger un « bord », situer l'élément** — par des coordonnées,
  pas par une impression. Centre − 260 contre centre − 257 : trente secondes de
  calcul auraient évité trois versions.
- **Quand le reproche revient intact après un correctif mesuré juste, c'est que
  le correctif vise le mauvais objet.** Les mesures de la veille étaient
  exactes — sur le voile.
- Les « éclairs » au survol de la liste des badges, mis sur le compte du masque
  du voile, sont peut-être de la même famille : chaque ligne portait ce flou.
  Non vérifié.

## 2026-09-23 (fin) — Le carillon est abandonné, et la pluie finit avec le jeton

**LE SON DU BADGE EST RETIRÉ. `lib/badges/chime.ts` n'existe plus**, ni son
interrupteur dans les préférences, ni ses traductions. Ce n'est pas un
renoncement technique : le module marchait, ne coûtait rien et se déclinait par
rareté sans un octet d'asset. C'est le résultat qui n'a jamais convaincu, après
**cinq versions** (arpège de cinq cloches → souffle résolu en quinte → fanfare
montante → descente d'une octave → retrait de la basse) et **deux bancs d'essai
de vingt et vingt-quatre variantes**.

Ce qu'il faut en retenir, parce que ça vaut au-delà du son :

- **Le raisonnement inventé coûte trois itérations.** La v2 suivait une règle
  écrite par moi — « un son de récompense se REFERME, il ne s'ouvre pas » — qui
  n'existe nulle part. La convention du genre (Zelda, Xbox, Mario 1-UP, Celeste)
  est l'inverse exact : montante, consonante, brève. Une recherche de cinq
  minutes avant la v1 aurait économisé les v2 et v3.
- **Quand chaque version est juste et que le reproche revient quand même, le
  problème n'est pas dans les réglages.** Les cinq versions étaient correctes
  dans leur forme ; ce qui était en cause est l'existence même d'un son
  qu'on reçoit sans l'avoir demandé, sur un site où l'on est le plus souvent
  déjà en train d'écouter un épisode.
- Il reste **un** interrupteur dans les préférences, celui de l'animation, et
  c'est lui le vrai correctif à `prefers-reduced-motion`. La clé
  `aniscroll:badges:sound` n'est plus lue ; elle n'est pas nettoyée chez ceux
  qui l'ont écrite — une clé orpheline dans `localStorage` ne coûte rien, le
  code qui irait la supprimer coûterait plus.

**Les confettis du mythique tombent maintenant sur une durée calculée.** Ils
sont passés par trois états, et les deux premiers étaient les deux bouts du même
défaut : une salve unique vidait l'écran pendant les trois dernières secondes —
c'est-à-dire pendant la POSE, le moment où on regarde — et `infinite` réglait ça
mais faisait disparaître d'un coup, en plein vol, tous ceux qui n'avaient pas
fini quand la notification se démonte.

Le nombre de cycles est donc calculé pour que la dernière chute sorte par le bas
au moment où le jeton repart. Un nombre entier de cycles ne tombe évidemment pas
juste tout seul : **c'est la durée qui est recalée dessus** (`dur = fin /
cycles`, `cycles` = l'entier le plus proche du tirage). L'écart ne dépasse
jamais quelques pourcents, et reste différent d'un confetti à l'autre, donc rien
ne se resynchronise. **Le détail qui fait tout** : `fin` retranche un retard
propre à chacun, jusqu'à 700 ms — sans lui, les 46 derniers cycles finiraient
sur la même image, c'est-à-dire un rideau, exactement ce que le semis passe son
temps à éviter ailleurs. Avec lui, la pluie se tarit. Et elle se **fige avec la
pose au survol**, sans quoi garder le badge à l'écran allongerait la
notification sans allonger la pluie.

**Le piège CSS de la veille, pour mémoire** : les confettis semblaient marquer
une pause à mi-chute. Une fonction d'interpolation s'applique **entre chaque
paire de keyframes**, pas sur toute la durée — la courbe décélérait jusqu'au
keyframe à 50 %, puis repartait. `linear`, et c'est réglé (c'est aussi le plus
juste : un rectangle de papier atteint sa vitesse limite en quelques
centimètres).

## 2026-09-23 (suite) — Un flou qui n'en était pas un, et la récompense qui mène enfin quelque part

**LE BUG LE PLUS INSTRUCTIF DE LA JOURNÉE : on avait écrit « un flou, pas une
boîte », et on affichait une boîte.** L'en-tête du composant expliquait
longuement que le voile sombre avait été remplacé par `brightness(.5)` sur le
`backdrop-filter`, et que du coup on ne peignait plus rien. C'est vrai au sens
strict — aucune couleur n'est peinte — et complètement faux à l'écran :
`brightness` sur un backdrop-filter **assombrit**, et ce que l'œil voit est une
tache sombre à bords adoucis, c'est-à-dire exactement la boîte qu'on croyait
avoir supprimée. Le flou, lui, ne comptait pour presque rien dedans. Trois
états successifs, donc, dont les deux premiers étaient la même chose :
voile opaque → filtre qui assombrit → **`blur(30px) saturate(118%)` et rien
d'autre**.

**Le prix de la version honnête est réel : un flou seul NE FONCE PAS.** Sur une
bannière claire, du blanc flouté reste du blanc, et rien n'est lisible. La
lisibilité est donc entièrement reportée sur le texte — un **contour sombre
autour des lettres** (`-webkit-text-stroke` + `paint-order: stroke fill`), comme
un sous-titre d'anime. C'est la seule technique qui tienne sur n'importe quelle
image sans rien peindre derrière, et c'est pour ça que le sous-titrage l'utilise
depuis quarante ans. **`paint-order: stroke fill` est LA ligne qui compte** :
sans elle le trait se peint par-dessus le remplissage, mange la moitié de
l'épaisseur des lettres par l'intérieur, et un texte de 20 px devient illisible
bien avant d'être contrasté.

Le rayon monte de 18 à 30 px, parce que sans l'assombrissement un flou discret
ne se voit tout simplement plus. Le kicker « BADGE DÉBLOQUÉ » part (il ne disait
rien que le reste ne disait déjà, et l'essai en dix traitements a tranché) ; le
nom récupère la place et passe à 20 px.

**Le carillon, deuxième chose jetée.** L'arpège montant de cinq cloches durait
presque une seconde, **annonçait au lieu de conclure**, et sonnait comme une
notification bancaire. La règle qui en sort : *un son de récompense se referme,
il ne s'ouvre pas*. Le remplaçant est un motif en deux gestes — 150 ms de bruit
dans un passe-bande qui monte de 600 Hz à 4 kHz (il ne porte **aucune note** :
il prépare l'oreille comme la gerbe prépare l'œil, et c'est lui qui rend le son
reconnaissable), puis **une quinte juste frappée d'un coup**, l'intervalle le
plus stable qui existe, donc celui qui conclut. Les deux se chevauchent de
20 ms : c'est ce recouvrement qui en fait un seul geste et non deux événements
qui se suivent. **La rareté n'ajoute pas de notes** — ce serait retomber dans
l'arpège : elle ouvre l'accord vers le haut sur des rapports simples (1,5 puis
2 puis 3, des harmoniques déjà présentes dans le spectre de la fondamentale) et
allonge la queue. Un mythique est le même son, plus large.

**Et quatre features, un seul sujet : une récompense qui ne menait nulle part.**

- **Le clic** ouvre l'onglet Badges sur ce badge, défile dessus et le surligne
  deux fois. Passe par `#badge-<id>` et non par un magasin en mémoire : le
  fragment **survit au changement de page**, au rechargement, au lien partagé,
  et ne demande rien aux deux pages de profil que `location.hash` ne donne déjà.
  L'adresse est toujours `/en/profile/me`, jamais l'URL finale — c'est la
  redirection qui sait si le visiteur a un compte, et elle **fait suivre le
  fragment**, sans quoi le lien déposerait sur l'onglet Aperçu. L'onglet est
  choisi dans un EFFET et pas dans l'état initial : `location` n'existe pas au
  rendu serveur.
- **Le vol vers l'avatar.** Le jeton file vers la navbar et y laisse une
  pastille cliquable. **Piège mesuré** : le vecteur doit se calculer en
  `useLayoutEffect` au tout début de la sortie, pas avant — la carte se referme
  pendant `textOut` et, le bloc étant centré, le jeton dérive de presque la
  moitié de la largeur de la carte en se recentrant ; un vecteur calculé plus
  tôt vise 160 px à côté. Pas de quai en vue (page de visionnage, navbar
  rétractée) → départ par le haut comme avant. Les non-vus sont **une liste
  d'ids et pas un compteur** : un entier qu'on incrémente dérive avec deux
  onglets ouverts, et ne dit pas lesquels surligner.
- **Le mythique** ralentit toute la ligne du temps de 30 % (le ralenti le moins
  cher qui existe : aucune image de plus, les mêmes courbes lues plus lentement),
  double la gerbe et la projette trois fois plus loin, et fait tomber 46
  confettis sur toute la largeur derrière la carte. Jusqu'ici, seul le nombre
  d'étoiles le distinguait d'un commun.
- **Deux interrupteurs** (son, animation) dans une section Badges des
  préférences. C'est le **vrai correctif au `prefers-reduced-motion`** qu'on
  avait délibérément cessé de suivre le 17/09 en écrivant, en toutes lettres,
  que le remède serait un réglage du site. Le système n'est pas relu comme
  défaut : c'est précisément parce qu'il mentait sur ce poste qu'on l'a
  abandonné.

**Deux choses essayées et retirées le même jour**, notées pour qu'on ne les
repropose pas : une **carte à fond franc** avec liseré de rareté (parfaitement
lisible, et refusée — c'est une boîte), et une **jauge de temps restant** sous
le texte (elle rendait la pause au survol lisible, mais mettre un compte à
rebours sous une récompense est exactement ce qu'on ne veut pas faire lire).

## 2026-09-23 — La notification de badge se tait pendant l'épisode, et se laisse retenir

**Ce qui a été retiré, et c'était une fonctionnalité assumée.** La notification
allait chercher le spectateur jusque dans le lecteur en plein écran : portal
dans la surface du lecteur pour le plein écran iOS (où la vidéo prend l'écran et
où plus rien du document n'est visible), z-index au-dessus du 9999 de
`.aniscroll-player-fs` sinon. Toute cette mécanique est morte : **plus aucun
badge ne s'affiche tant que le lecteur possède l'écran.** Une gerbe
d'étincelles en haut de l'image pendant qu'on regarde est une interruption, pas
une récompense.

**Le badge n'est pas perdu, et c'est le point à retenir.** `evaluate.ts`
l'accorde et le persiste indépendamment de l'affichage ; `announce()` le met
dans la file ; la ligne du temps ne démarre simplement pas. `usePlayerSurface()`
est donc toujours lu par `AchievementToast`, mais il ne répond plus à « où
portaler » — il répond à « faut-il se taire ». À la sortie du plein écran,
`muted` passe à faux, l'effet se relance et le badge part ; trois badges tombés
pendant l'épisode défilent l'un après l'autre. Rien de nouveau à écrire côté
store, la file faisait déjà ce travail.

**(La carte « redevenue une carte » decrite ici a ete DEFAITE le jour meme :
voir l'entree du 23/09 (suite) juste au-dessus. Le fond franc etait lisible et
c'etait une boite ; la jauge de la pose est partie avec.)**

**La pose se suspend au survol, et la jauge existe POUR ça.** Le temps restant
est mémorisé et décrémenté dans le nettoyage de l'effet (qui tourne aussi bien
à l'arrivée de la souris qu'à la fin de la pose : une seule branche, aucune date
à tenir ailleurs), donc on reprend où on en était — on ne repart pas de zéro.
Sans le trait sous le texte, une carte qui s'arrête sous la souris ressemble à
une carte bloquée. **Piège** : la durée de la jauge est `HOLD_MS` EN DUR et pas
le temps restant — changer la valeur du raccourci `animation` d'un rendu à
l'autre relance l'animation depuis zéro, et la jauge sauterait à plein à chaque
survol. C'est `animation-play-state: paused` qui fait le travail, et le minuteur
JS comme l'animation CSS comptent le même temps réel : ils ne peuvent pas
diverger. Une croix (et Échap) déclenche la vraie sortie animée — on abrège, on
ne coupe pas.

**(Tout le paragraphe qui suit décrit un module SUPPRIMÉ : le carillon a été
abandonné le 23/09 au soir, voir l'entrée « fin » en tête de fichier. Il reste
ici parce que les deux garde-fous WebAudio qu'il décrit valent pour n'importe
quel son qu'on rebrancherait un jour.)**

**Le carillon est synthétisé, pas téléchargé** (`lib/badges/chime.ts`). Un .mp3
serait un asset dans `public/`, une requête, du quota de déploiement, et un son
figé qu'il faudrait décliner six fois pour que le mythique ne sonne pas comme le
commun ; quarante lignes de WebAudio font la même chose et la rareté ne change
qu'un tableau de fréquences (pentatonique de Do — deux badges à une seconde
d'écart ne peuvent pas sonner faux ensemble). Deux garde-fous : **un seul
`AudioContext`**, partagé et créé à la première demande et jamais à l'import
(les navigateurs en plafonnent le nombre et n'en libèrent pas toujours), et
**échec silencieux** si l'autoplay le laisse `suspended` — un badge muet est un
défaut mineur, une exception qui remonte dans le rendu ne l'est pas. Coupure par
`localStorage["aniscroll:badge-sound"] = "off"`, en attendant un vrai réglage.

## 2026-09-21 (suite) — Jikan comble ce qu'AniList n'a pas (et seulement ça)

**Comparaison faite avant de coder** (Frieren, One Piece, AoT) : les synopsis
ne sont PAS les mêmes (AniList reprend le texte éditeur, MAL a sa propre
réécriture), et épisodes/durée/source/genres/titres principaux/streaming font
doublon. Les studios aussi : AniList les sépare déjà via `isMain`. Retenu
uniquement ce qui n'a pas d'équivalent AniList :

- **Par épisode** (liste d'épisodes de la fiche) : badge **Filler / Récap**
  (tuile en pointillés dans la grille), **date de première diffusion**, et le
  **titre MAL quand le fournisseur n'en a pas** (le sien reste prioritaire).
  Zéro appel Jikan en plus : c'est la même page `/anime/{idMal}/episodes` que
  la grille des scores, qui jetait ces champs. Clé Redis `jikan:eps:v2 → v3`.
  Nouvelle route `/api/v2/episode-meta/{idMal}` (clés courtes, edge 7 j, SW
  CacheFirst) ; `/api/v2/episode-scores` renvoie désormais `{number, score}`
  seuls pour ne pas gonfler le payload de la grille.
- **Par anime** (Détails, desktop + mobile) : **titre français** (lecteur FR
  seulement — les `synonyms` AniList n'ont pas de langue) et **classification
  d'âge** (G → Rx ; AniList n'a que `isAdult`). **Synopsis MAL en repli**
  uniquement quand AniList n'en a pas, source affichée « MyAnimeList ».
  `lib/jikan/animeMeta.ts`, lu au SSR en parallèle des walkers de saison,
  mis en cache dans Turso (`season_cache`, `malMeta:v1:<idMal>`, 30 j ; un
  vrai « rien » 3 j ; un 429/5xx/timeout 2,5 s n'est pas caché). Posé sur
  `info` à la frontière des props, jamais dans le blob Redis partagé.

Jikan relaie les pannes MAL en 504 (vu pendant l'étude) : tout se dégrade en
« pas de ligne / pas de badge », jamais en erreur.

## 2026-09-21 — Le profil n'attend plus AniList, et ne tombe plus pour un complément

**Mesure (dev, `Lucyd-952364`, 682 titres)** : TTFB **2,0 s** au premier passage,
**0,7 s** au second. L'écart était l'attente fixe `PATIENCE_MS` de 1,5 s :
dès que la copie Upstash avait plus de 5 min, c'est-à-dire presque à chaque
visite, on laissait à AniList 1,5 s pour répondre. Il n'y arrive jamais sur
une grosse liste (4 à 12 s).

- **Stale-while-revalidate franc** : une copie de moins de 24 h est servie
  tout de suite, et la fraîche se range en arrière-plan (`waitUntil`) pour la
  visite suivante. Sans copie, on attend comme avant.
- **`getUser(name, false)` ignorait `false`** : la lecture de visibilité
  chargeait tout l'historique `WatchListEpisode` Prisma à chaque rendu.
- **Props allégées** : les entrées pesaient 343 Ko sur 352 Ko. On retire
  `native`/`userPreferred` quand `english` ou `romaji` existe (ce ne sont que
  des replis de `pickTitle`), ainsi que `favourite:false`, `repeat:0`,
  `customLists:[]` et `trailer:null`.
- **Robustesse** : la bannière automatique (fanart/Turso) et les
  bandes-annonces du studio sont bornées (2,5 s / 1,5 s). Avant, un rejet de
  `resolveFavoriteBanner` faisait tomber tout le `Promise.all`, donc la page
  en 500.

## 2026-09-17 (suite 2) — Le rond coupé par le haut de l'écran, et un flou qui n'est pas une boîte

**L'IMPACT SORTAIT DE LA PAGE.** L'onde se détend jusqu'à 2,7 fois le jeton,
soit un rayon de 140 px autour d'un centre posé à 70 px du haut de l'écran : la
moitié du cercle était hors cadre, et les étincelles montantes avec. La
notification descend à `top: 54` (44 dans le lecteur) — une demi-onde, ce qui
laisse le rond entier visible tant qu'il se voit encore.

**LE FLOU EST REVENU DERRIÈRE LE TEXTE, LA BOÎTE NON.** Ce qui faisait la boîte
était le voile sombre et ses angles arrondis, pas le flou : un rectangle
assombri se voit, une zone floutée ne se voit que par ce qu'elle adoucit.
Deux choses ont demandé un banc de mesure (capture d'écran sur des bandes
blanches et jaunes, le pire cas) :

- **le masque doit s'éteindre en haut et en bas aussi.** À un rayon vertical de
  130 %, il ne s'éteignait que sur les côtés : le flou se terminait sur deux
  bords horizontaux nets et redevenait une barre. À 60 %, la chute tombe à
  l'intérieur de la carte. Ça ne se voyait pas en lisant le CSS ; ça saute aux
  yeux sur la capture.
- **un flou ne fonce pas.** Du blanc sur une scène de jour floutée reste du
  blanc sur blanc. `brightness(.5)` dans le `backdrop-filter` rend la lisibilité
  du voile sans rien peindre — et il s'éteint avec le masque, donc sans bord.

Le liseré qui balayait le texte est retiré (`asAchShine` avec) : il se disputait
l'attention avec la seule chose à lire.

## 2026-09-17 (suite) — Trois causes pour deux symptômes, et une mesure qui contredit le registre

**LE REGISTRE WINDOWS M'A MENTI, LE NAVIGATEUR NON.** L'entrée précédente écarte
`prefers-reduced-motion` sur la foi d'une lecture de `UserPreferencesMask` —
mauvais bit. En posant la question à Chrome lui-même (fenêtre RÉELLE : en
headless, Chrome ignore les réglages système et répond toujours
« no-preference »), la réponse est `reduce: true`. Le bloc CSS faisait alors
exactement ce qu'il annonçait : `display: none` sur les étincelles, le halo,
l'onde, les rayons et la lueur, et le jeton rétrogradé à un fondu de 260 ms.
« Il manque les particules et le smooth », mot pour mot.

**LA RÈGLE À EN TIRER** : pour un réglage système qui se lit côté navigateur, la
mesure est `matchMedia`, dans une vraie fenêtre. Le registre demande de connaître
le bon bit ; le navigateur, lui, répond ce qu'il applique.

**CE QUI A ÉTÉ DÉCIDÉ, ET CE QUE ÇA COÛTE.** La notification de badge ne suit
plus le réglage système. Windows livre « Effets d'animation » désactivé sur
beaucoup de postes, ce qui met Chrome en `reduce` sans que personne n'ait demandé
moins d'animations à un site — et le `display:none` portait sur exactement ce qui
FAIT la récompense. Le prix est réel : qui a vraiment demandé moins de mouvement
reçoit la gerbe complète. Le vrai correctif est un réglage DU SITE, distinct de
celui du système ; il n'existe pas encore. Le reste de la feuille continue
d'obéir.

Vérifié après coup sur le banc (CSS extrait du fichier, vrai Chrome, `reduce`
actif) : jeton y −156 → 0 avec son rebond (scale 1,28 → 0,88 → 1), halo 0,2 →
1,59, rayons opacité 0 → 0,85 → 0,14, étincelles x 0 → 52. Les cinq couches
tournent.

**LE BADGE ÉTAIT DÉBLOQUÉ, L'ONGLET NE LE SAVAIT PAS.** Deuxième symptôme :
« 5208 / 5000 » sur un palier déjà franchi, et l'échelle qui ne montait pas.
`ProfileBadges` recevait `state` en prop, lu AU RENDU SERVEUR depuis la
sauvegarde cloud. Or l'évaluation tourne dans le navigateur et écrit dans
`localStorage` — le `flush()` de l'onglet est même le premier à voir le compteur
franchir son palier. Le badge était donc accordé et invisible jusqu'au
chargement suivant. L'onglet s'abonne désormais au magasin local
(`useBadgeState`) et fusionne : union des ids, date la plus ancienne.

**LES 66 ÉPISODES QU'ANILIST NE SAIT PAS JUSTIFIER.** Le compteur restait faux
(5208 contre 5261). Mesuré contre l'API AniList, sur le compte réel : somme des
`progress` = 4904, relectures (`repeat × épisodes`) = 291, total reconstructible
= **5195**. AniList en affiche **5261**. Soixante-six épisodes que sa propre
liste ne contient pas — un agrégat calculé chez eux, qu'aucune formule appliquée
aux entrées ne retrouve (aucune entrée n'a `progress > episodes`, et les sept
sans `media.episodes` sont à `progress 0`, sauf ONE PIECE qui n'a pas de
relecture).

Conclusion : **on a arrêté de le recalculer**. La page recopie le chiffre qu'elle
affiche déjà dans les faits (`noteListCounter`), et l'évaluateur le prend comme
PLANCHER — le calcul local reste dessous et gagne quand il est plus haut (un
épisode lu ici il y a trois secondes n'est pas encore chez eux). Deux chiffres à
dix lignes d'écart sur la même page ne se réconcilient pas par une meilleure
formule : ils se réconcilient par une seule source. Les comptes sans AniList
suivent, `statsFromEntries` comptant désormais les relectures elle aussi.
1053 assertions.

## 2026-09-17 — L'impact qui ne jouait qu'une fois, et les relectures qui manquaient au compteur

> ⚠ **Ce paragraphe s'est trompé de coupable — voir l'entrée du 17/09 (suite).**
> `prefers-reduced-motion` ÉTAIT actif, et c'était la cause dominante : la
> vérification par le registre Windows visait le mauvais bit. Le défaut de
> réconciliation décrit ci-dessous est réel, mais il était masqué par un
> `display: none`.

**LE DEUXIÈME BADGE N'AVAIT PLUS D'IMPACT.** Le bouton d'essai le montrait à
chaque clic : le premier badge sortait avec son halo, son onde, ses huit rayons ;
tous les suivants n'avaient qu'une carte qui s'ouvre. **C'est la réconciliation
React** : ces éléments
portent une `animation` dont la valeur ne change jamais (`asAchHalo 950ms … both`)
et React réutilise les mêmes nœuds d'une annonce à l'autre. Même propriété, même
élément : le navigateur ne rejoue rien, et l'animation reste figée sur sa
dernière image — laquelle est, pour toutes, une opacité nulle. Les étincelles
échappaient seules à la panne, par accident : leur `delay` est tiré au sort,
donc leur valeur d'animation change à chaque badge.

Correctif d'une ligne : une `key` sur le sous-arbre porté (`ach.key`), qui
démonte et reconstruit. C'est la seule façon fiable de rejouer un LOT
d'animations CSS — annuler à la main (`getAnimations().forEach(a => a.cancel())`)
demanderait une ref par élément et un effet de plus pour le même résultat.

**LA BOÎTE EN FOND EST PARTIE.** Le voile flouté avec son masque de bord était
déjà une boîte, simplement discrète : un rectangle assombri, arrondi, posé quatre
secondes en haut de l'écran. Ne restent que les lettres. La lisibilité passe à
une ombre portée en deux couches (halo large + liseré serré) : une ombre suit la
forme des lettres, un rectangle non.

**ET LE LISERÉ PASSAIT DEVANT LE TEXTE.** Un élément positionné peint au-dessus
de ses frères restés dans le flux — la bande barrait les mots au lieu de les
éclairer. `z-index: -1` la remet derrière, et elle devient une LUEUR (dégradé
radial, pas de bord) : sans carte, un bandeau rectangulaire n'a plus rien sur
quoi glisser et se lit comme un défaut d'affichage. Sa course s'arrête au bord
droit du texte au lieu de filer à 560 %, où elle passait le plus clair de son
temps hors cadre — deux passages ne s'en voyaient qu'un.

**LE COMPTEUR D'ÉPISODES, DEUXIÈME CORRECTION EN DEUX JOURS.** Le 16/09 les
badges ne comptaient que les épisodes lus SUR LE SITE ; la liste est devenue la
source. Il restait un écart, visible sur la même page : **5261 épisodes en tête
de profil, « 4917 / 5000 » sur le badge juste dessous.** Le compteur du haut est
`statistics.anime.episodesWatched` d'AniList, qui ajoute chaque relecture
(`progress + repeat × épisodes`) ; le nôtre sommait les épisodes DISTINCTS.
Défendable en soi, mais pas à côté de l'autre — et le badge se présente comme
« le compteur le plus visible du profil ». Les relectures comptent donc, et les
minutes suivent (`minutesWatched` les compte aussi ; les inclure d'un côté
seulement aurait remis en désaccord les deux chiffres qu'on venait d'accorder).
Quand `total` est inconnu — série en cours, liste importée sans métadonnées —
une relecture vaut ce qui a été vu, jamais davantage : c'est la borne
qu'AniList prend aussi. Banc de test : 1051 assertions.

## 2026-09-16 — Les badges, ou comment ajouter 176 recompenses sans une requete

**La demande** : un onglet Badges sur le profil, des paliers evolutifs avec
barre de progression, des secrets a la condition masquee, une notification
d'achievement qui survit au plein ecran — et, en tete de tout, « ne pas exploser
les quotas ».

### La decision qui a rendu le reste facile

Le premier reflexe serait une table `badges`, une route qui la lit, un cron qui
recalcule. Sur ce projet, chacune de ces trois choses est une facture.

Elles etaient toutes les trois inutiles : **le substrat etait deja en
localStorage**. `aniscroll:progress` porte la duree ET l'horodatage de chaque
episode termine, `aniscroll:localList` le statut, la note et les dates de chaque
titre, `artplayer_settings` le lecteur et la langue, `aniscroll:streak` les
jours consecutifs. De quoi juger la grande majorite des 176 badges sans sortir
du navigateur.

L'evaluation est donc une fonction pure sur quatre objets deja en memoire :
**zero requete API, zero commande Upstash, zero lecture Turso, zero invocation
de fonction**. Ajouter un badge coute du CPU navigateur, pas du quota. Les deux
seuls points qui sortent : la sauvegarde, qui rejoint une requete que
`cloudSync` emettait deja, et le rattrapage de metadonnees, qui tape AniList —
un tiers, pas nous.

**Corollaire sur la page de profil** : elle lisait deja `user_data` en une seule
requete avec une liste de categories choisie. Ajouter `"badges"` a cette liste,
c'est zero requete de plus pour un onglet complet.

### Recalcul complet, et pas incremental

Tenir des compteurs a jour geste par geste serait plus « efficace » et
impossible a garder juste : un import de huit cents titres, une synchro AniList,
un historique efface, deux onglets ouverts — chacun est une occasion de
desynchroniser un compteur, **et un compteur faux ne se voit pas**. Un balayage
de dix mille episodes prend quelques millisecondes. On refait tout, et il n'y a
rien a desynchroniser.

C'est aussi ce qui rend l'import gratuit : `importEntries` n'emet qu'un seul
evenement pour N titres, donc un import de huit cents titres est naturellement
une evaluation en lot.

### L'heure locale, et ses huit exceptions

Tout passe par le calendrier de l'APPAREIL. Les pieges, chacun avec son
assertion dans le banc de test :

- **minuit** se juge a la MINUTE : la sauvegarde du lecteur est throttlee a 3 s,
  la seconde exacte est hors de portee. Un badge inatteignable n'est pas un
  badge difficile, c'est un badge casse ;
- une **fenetre horaire traverse minuit** (« 23 h - 2 h ») : on compare des
  heures, pas des instants, donc la question « quel jour ? » ne se pose jamais ;
- le **changement d'heure** fait des journees de 23 h et de 25 h. Les series
  comptent des jours CALENDAIRES reprojetes sur UTC, jamais des tranches de
  86 400 s ;
- la **nuit** est une grappe d'activite, pas une date : commencer a 23 h et
  finir a 3 h est UNE nuit et deux dates ;
- les **fenetres glissantes** (« 20 en 24 h ») ne sont pas des cases du
  calendrier : dix episodes lundi soir et dix mardi matin font bien vingt en
  vingt-quatre heures ;
- une **horloge en avance** est ignoree, pas ramenee a maintenant — la ramener
  inventerait un visionnage a cette seconde-la ;
- une **liste importee sans horodatage** n'alimente aucun badge horaire : un
  `completedAt` est une date, pas une heure ;
- un **re-visionnage** ecrase l'horodatage au lieu d'ajouter un episode, donc
  les compteurs comptent des episodes DISTINCTS — ce que les libelles disent.

### Les deux invariants de l'etat persiste

**Un badge obtenu ne se reperd jamais**, et ce n'est pas de la gentillesse : les
compteurs peuvent DESCENDRE. « Effacer l'historique de visionnage » remet
`aniscroll:progress` a zero, retirer un titre baisse le nombre d'anime termines.
Un systeme qui reprendrait ses badges punirait le menage.

**La date la plus ancienne gagne** a la fusion. C'est ce qui la rend commutative
et idempotente : l'ordre dans lequel deux appareils se synchronisent n'a aucune
influence. Sans cela, le dernier connecte reecrirait toute la collection a
aujourd'hui.

Corollaire sur `cloudSync` : `badges` est la premiere categorie qui se FUSIONNE
au lieu de s'ecraser, et donc la seule qui n'a jamais de conflit a faire
arbitrer. Le dernier-ecrivain-gagne convient a une couleur d'accent, pas a une
collection — le telephone debloque un badge, l'ordinateur un autre, et le
premier arrive perdrait le sien.

### Le contrat du `null`

Un badge dont la donnee manque rend `null`, jamais `0`. L'interface affiche
« pas encore mesurable » au lieu d'une barre vide, parce qu'une barre a 0 % dit
« tu n'en as aucun » la ou la verite est « je ne sais pas ». Meme regle qu'en
tete de `lib/profile/insights.ts` et de `lib/profile/blocks.ts`.

La couverture PARTIELLE, elle, se mesure quand meme, et c'est sans risque : tous
ces badges demandent « au moins N », donc une metadonnee incomplete ne peut que
SOUS-estimer. Elle retarde un badge, elle n'en accorde jamais un a tort.

### Le plein ecran etait deja resolu

Crainte initiale : une notification invisible pendant un episode. Verification
faite, l'element plein ecran est **`<html>`** (`enterRootFullscreen()`), et « le
lecteur remplit l'ecran » n'est que du CSS. Un portal sur `document.body` avec
un z-index au-dessus du 9999 de `.aniscroll-player-fs` suffit — ce que
`NoticeStack` faisait deja. Le portal dans la surface du lecteur ne reste utile
que pour le pseudo-plein-ecran iOS, ou la video elle-meme prend l'ecran.

### Trois pieges de cout evites en route

1. **La webfont d'icones.** La maquette pose ses glyphes avec « Material Symbols
   Rounded » de Google. Le site dessine ses Material Symbols en SVG inline
   partout ailleurs, pour ne pas payer une webfont sur une vue que la plupart
   n'ouvrent pas. `react-icons` etait deja une dependance et porte les 4341
   Material Icons : 148 cles, 137 composants, zero requete. Trois glyphes de la
   maquette n'existent pas dans ce jeu (`skull`, `neurology`, `event_upcoming`)
   et sont remplaces, ce que le generateur documente.
2. **Le chunk partage.** `dynamic()` seul n'aurait rien resolu : le composant
   est rendu sur toutes les pages, donc son chunk — catalogue + 137 icones —
   serait parti a chaque chargement. Il est derriere une garde qui ne depend que
   du store d'achievements, quelques lignes sans dependance.
3. **Le rattrapage de metadonnees**, 800 titres : `upsertLocalEntry` par titre
   aurait relu et reecrit la liste entiere 800 fois, avec 800 evenements dont
   chacun reveille la synchro et l'evaluateur. D'ou `patchLocalEntries`.

### La notification ne se declenche pas sur une synchro

Arriver depuis son telephone ne doit pas annoncer en rafale la semaine passee
devant l'ordinateur. Le critere n'est PAS un delai apres le chargement —
quelqu'un qui reprend un episode huit secondes apres etre arrive merite sa
notification — mais la CAUSE du changement : `pullAll` leve un drapeau,
l'utilisateur non.

### Ce qui a ete mesure, et ce qui ne peut pas l'etre

`node tools/badges/check-catalog.mjs` : 1017 assertions, sans reseau. Les cas
d'heure locale y sont prouves sur des instantanes fabriques, parce qu'aucun
d'eux n'est atteignable sur un profil de test.

`node tools/badges/check-works.mjs` : les 74 ids AniList des badges par titre
confrontes a leur titre attendu. **Il a trouve deux erreurs** — Yowamushi Pedal
portait l'id de JoJo partie 1, et Stone Ocean un id qui n'existe pas. Un id faux
est le pire defaut possible de ce systeme : le badge ne se debloque jamais, et
rien dans l'interface ne le distingue d'un badge difficile.

**Trois badges restent inertes faute de fonctionnalite** : « A l'aveugle » (pas
de bouton aleatoire sur le site), « Vitrine » (on ne peut pas epingler un badge)
et « Le tout premier » (il faut connaitre l'anime le plus ancien du catalogue).
Et deux reposent sur une approximation assumee, commentee sur place : « Jour de
diffusion » et « Jour J » deduisent la date du dernier episode sorti en retirant
une semaine a `nextAiringEpisode`, AniList ne publiant jamais la date des
episodes passes — ils ne sont donc pas retroactifs, et ne peuvent pas l'etre.

## 2026-09-02 (suite) — « Le chargement est tres long » : la page etait rendue deux fois

**Le rapport.** « Le chargement est tres long entre les pages, beaucoup plus
qu'avant, et pareil ou pire au reload », sur toutes les pages, avec une capture
de console : trois erreurs React minifiees (#425, #418, #423), une `FetchEvent …
resulted in a network error response` sur `/fr/profile/…`, un `400` sur
`/api/v2/banner-tone`.

**Le curl disait l'inverse du ressenti, et c'est ce qui a oriente la suite.**

| | a froid | au chaud |
| --- | --: | --: |
| `/en` (`s-maxage=7200`) | 5,45 s | 0,07 s |
| `/en/anime/21` (`s-maxage=21600`) | 4,19 s | 0,08 s |
| `_next/data/…/profile….json` | **9,11 s** | 0,78 s |
| `_next/data/…/anime/21.json` | 0,66 s | 0,09 s |

Au chaud, le serveur repond en 70 ms. Une page qui « met des plombes » alors que
sa reponse arrive en 70 ms ne peut etre lente que **cote client** — et les trois
numeros React disaient lequel : ce sont des erreurs d'HYDRATATION, dont le remede
de React est de **jeter tout le HTML du serveur et de re-rendre la page
entiere**. Une page rendue deux fois.

**L'instrument avant le diagnostic.** `tools/browser-check/hydration-check.mjs` :
vrai Chrome par CDP, **en `fr-FR`** (les deux drapeaux, `--lang` ne suffit pas —
c'est `--accept-lang` qui fixe `navigator.language`, celui que lit la detection
du site), profil neuf a chaque run. Il nomme les erreurs React par page et
mesure le temps de taches longues, installe par
`Page.addScriptToEvaluateOnNewDocument` — un `longtask` ne se mesure pas apres
coup. Premiere sortie :

```
/fr                hydratation propre    DOM pret   5 869 ms
/fr/anime/21       hydratation propre    DOM pret     647 ms
/fr/profile/<tag>  #425 + #418 + #423    DOM pret  14 982 ms   (ttfb 19 ms)
```

Quinze secondes pour une reponse serveur de 19 ms, et **une seule page touchee**.
La bascule FR de `I18nProvider` — le suspect designe, atenue le 26/08 par un
pari sur deux `requestAnimationFrame` — tient donc : les deux autres pages sont
propres. Ce qui evite un chantier (rendre le francais cote serveur) pour une
correction de trois lignes.

**La cause.** `ProfileHero` ecrivait « Membre depuis <mois annee> » avec
`toLocaleDateString(undefined, …)`. `undefined` demande a l'environnement, et
les deux environnements ne repondent pas la meme chose : Node sur Vercel resout
`en-US` (« September 2024 »), un navigateur francais ecrit « septembre 2024 ».

**Le meme defaut avait deja ete corrige DEUX FOIS** — `Hero.tsx` et
`details.tsx` portent chacun une longue note qui decrit ce symptome mot pour
mot, et le remede maison : `i18n.language`, qui vaut « en » sur le serveur ET au
premier rendu du client, donc l'hydratation correspond et le francais arrive
avec la bascule, apres. La lecon n'est pas la regle, elle est deja ecrite deux
fois : c'est qu'**une regle ecrite dans un commentaire ne protege que le fichier
qui la porte**. Trois occurrences, trois decouvertes independantes. Avec
`timeZone: "UTC"` en prime, sinon une inscription du 1er du mois se lit sur deux
mois selon le fuseau.

**Verification, meme instrument :** `/fr/profile/…` hydratation **propre**, DOM
pret **2 518 ms**. Le `400` de `banner-tone` a disparu avec lui — la liste
d'hotes ignorait `fanart-proxy.aniscroll.com`, d'ou sort la plaque d'un profil
(meme oubli que pour TMDB en aout ; elle est desormais alignee sur celle de
`lib/profile/banner.ts`). *Reserve honnete* : ce 2 518 ms est mesure alors
qu'AniList est en panne, donc sur un profil vide — le double rendu, lui, a bien
disparu, et il ne dependait pas de la taille de la liste.

**Le cache de la liste passe a deux etages** (voir aussi `devlog/infra.md`). La
`Map` de module posee le matin meme tient 60 s mais meurt avec la lambda —
c'est-a-dire a chaque deploiement, et c'est exactement la qu'on mesurait 9,1 s.
Upstash prend le relais : comprimee en gzip (~1/10, sinon le transfert mangerait
le gain), 24 h, la fraicheur decidee par l'horodatage range avec elle et non par
le TTL. Le TTL long ne sert qu'a une chose, la **copie de secours**.

**Et elle a servi le jour meme.** `graphql.anilist.co` a repondu **403 a tout**
pendant la session — « The AniList API has been temporarily disabled due to
severe stability issues ». Sans copie de secours un profil affiche « 0 anime » :
un chiffre FAUX, pas une absence de chiffre — precisement le defaut que le delai
de 14 s de cette page avait ete monte pour eviter. Une liste de la veille est
infiniment plus vraie qu'un zero. La sonde `/api/v2/anilist-health` a bien vu la
panne (`up:false`), mais `/api/v2/etc/recent/1` **500** des que son heure de
cache expire : le meme trou, ailleurs, et il reste ouvert.

Au passage, cette page etait le SEUL appelant serveur d'AniList a ouvrir son
propre `fetch`. Elle passe par `lib/anilist/anilistFetch` comme les autres :
limiteur partage (~30 req/min par IP, que la requete la plus lourde du site
consommait hors budget), fusion des appels en vol, gestion du 429. Avec
`cacheSeconds: 0` — le cache de reponses de ce module ecrirait la liste NON
comprimee dans Upstash a chaque requete.

**Ce qui n'etait pas un bug.** `vercel ls` montrait **18 deploiements de preview
en deux heures**. Chaque deploiement remet tout a froid (edge, lambdas, service
worker, buildId), donc en session de developpement chaque premiere visite de
chaque page est un « a froid » a 4-5 s. Pour juger d'une regression, comparer au
CHAUD, ou sur la prod.

## 2026-09-02 — Quatre defauts de la vitrine du profil, quatre causes distinctes

Rapport en quatre points : « le site est tres long pour recharger une page »,
« il manque des animes », « les cartes apparaissent sans animation », « j'ai des
animes qui ne sont pas dans mes favoris ». Rien de commun entre eux, sinon la
page ou ils se voient.

**La page mettait des secondes a revenir : c'est la requete AniList, repayee a
chaque visite.** `/en/profile/[user]` est en `getServerSideProps`, et tout son
cout tient dans un appel a `graphql.anilist.co` — 3,8 s / 11,7 s / 4,5 s
mesurees en aout sur une liste de 824 entrees, chiffres deja notes dans le code
a cote du timeout de 14 s. Chaque rechargement, chaque retour arriere depuis une
fiche, chaque visiteur du meme profil la repayait *en entier*, alors que rien
n'avait bouge chez AniList entre-temps.

Le cache est une `Map` de module, TTL 60 s, plafonnee a douze listes. **Pas
Upstash**, et c'est un choix, pas un raccourci : le quota gratuit est deja juste
(cf. `devlog/infra.md`), une liste pese quelques centaines de kilo-octets, et le
cas a reparer — recharger la page qu'on regarde — retombe presque toujours sur
la meme lambda chaude. La cle est le nom AniList, donc aucun risque de servir la
liste d'un profil sous un autre. Un echec n'est jamais mis en cache : il serait
servi une minute a la place d'une liste qui existe, et le profil s'afficherait
vide — le meme « 0 anime » faux que le timeout de 14 s avait ete choisi pour
eviter. La session, qui ne depend pas de la liste, est lue en parallele plutot
qu'en file devant elle.

**« Il manque des animes » : la vitrine s'arretait au vingtieme mieux note.** Le
bloc allait chercher 20 entrees, classees par note. Sur les favoris declares
c'est indolore ; sur une liste de statut — « Termines », des centaines de titres
— la bande se terminait sur un 8,5 avec le curseur des notes ouvert de 0 a 10.
Le reglage avait donc l'air de ne rien filtrer, et le plafond, lui, ne se voyait
nulle part. Il passe a 60 : assez pour que la coupure cesse d'etre visible, pas
au point de faire de la bande un catalogue qu'on fait defiler pour rien. Les
affiches hors ecran ne sont pas chargees (`next/image`), le cout reste celui de
ce qu'on regarde.

**Les favoris n'etaient pas que des favoris.** `favoriteShowcase` completait la
vitrine avec les mieux notes des qu'il y avait MOINS de `max` favoris. Ecrit
quand `max` valait 8, le repli etait rare ; avec un plafond a plusieurs
dizaines il est devenu la regle, et un profil de douze favoris en voyait
quarante-huit autres passer pour tels sous un titre qui dit « favoris ». Le
repli garde son seul cas honnete, celui pour lequel il avait ete ecrit : AUCUN
favori declare, ou montrer les mieux notes est le meme propos plutot qu'un
ajout. **La lecon** : un repli dimensionne pour un plafond change de nature
quand le plafond bouge, et personne ne relit le repli en changeant le chiffre.

**L'arrivee restait instantanee malgre l'animation ecrite pour elle.** Le
commit precedent (`6ee1bbe`) avait deja remplace la keyframe au montage par une
vraie transition : la carte nait repliee (`is-enter`, `max-width: 0`) et se
deplie une frame plus tard en `is-in`. A l'oeil, rien n'avait change.

La coupable etait **la mesure de largeur elle-meme**. La largeur d'une carte
n'existe pas en CSS — elle vient de la hauteur de la case par le rapport 2:3 —
donc un effet leve le plafond d'une carte, lit son `offsetWidth`, et pose la
valeur en `--as-fav-w` sur la bande. Il choisissait la premiere carte non
sortante, donc souvent **une carte qui venait de naitre**. Lire `offsetWidth`
force le calcul de mise en page : `max-width: none` devenait la valeur de
reference de cette carte. La remise a `""` juste apres la ramenait a 0 — et
lancait donc aussitot une transition de *repli* de 300 ms. Deux frames plus
tard, quand la classe passait a `is-in`, la carte etait encore quasi depliee :
il ne restait rien a animer, seule l'opacite se voyait. C'est exactement
« apparaissent instantanement ».

Le correctif tient en trois lignes : mesurer **une carte deja en place**
(`.is-in`) quand il y en a une, couper la transition le temps de la mesure, et
figer la valeur revenue par un second calcul force avant de la rendre.

**La lecon, elle, se garde** : une mesure forcee n'est jamais neutre sur un
element qui transitionne. Elle lui donne un style de depart qu'il n'avait pas,
et l'animation qu'on croit ecrire commence alors depuis le mauvais endroit —
ou, comme ici, depuis la fin.

## 2026-08-30 — Le profil se pare de l'anime prefere, et cesse d'etre reserve a AniList

**Le point de depart** : `/en/profile/[user]` etait une page AniList et rien
d'autre. Son `getServerSideProps` interrogeait `graphql.anilist.co` et rendait
`notFound` si la reponse etait vide, si bien qu'un compte AniScroll n'avait
aucun profil — la barre de navigation l'envoyait vers `/en/settings#account`
pour ne pas le poser sur un 404 — et un visiteur non connecte encore moins. La
banniere, elle, etait celle du profil AniList, ou un aplat gris quand il n'y en
avait pas.

**La regle demandee**, mot pour mot dans l'ordre : l'anime *prefere* du
proprietaire habille son profil, et « prefere » se decide par **sa note
d'abord ; a egalite, favori ou pas ; a egalite, le nombre de revisionnages ; a
egalite, la note moyenne de l'anime ». Sans liste, la couleur du site. Un compte
AniList sans liste garde sa propre banniere.

### Ce qu'il faut retenir

**1. Une chaine de comparateurs, pas un score pondere.** C'est la lecture
litterale de la demande et c'est aussi la seule honnete : un 9/10 ne doit
jamais perdre contre un 8/10 qui se trouve etre un favori. Chaque critere ne
parle que si le precedent est a egalite (`lib/profile/favorite.ts`).

**2. Le quatrieme critere est le seul qui coute une requete, donc il n'est
cherche que la ou il peut encore changer la reponse.** `tiedHead()` rend le
groupe encore ex aequo apres les trois premiers criteres — presque toujours un
seul titre — et la note moyenne n'est resolue que pour lui, plafonnee a 8. Un
profil AniList n'y passe jamais : `meanScore` arrive deja dans la requete de
liste. Une liste locale de 300 titres non notes, elle, serait 300 appels sans ce
plafond.

**3. Les trois sources sont normalisees vers une seule forme
(`lib/profile/types.ts`).** AniList, la sauvegarde cloud d'un compte AniScroll,
et le `localStorage` de l'appareil disent la meme chose avec des noms
differents — et surtout des **echelles de note differentes**. La requete AniList
demande donc `score(format: POINT_10_DECIMAL)`, qui est deja le format de la
liste locale : sans ca les deux moities du classement ne sont pas comparables et
le tri du premier critere est du bruit.

**4. L'invite a sa page a lui, et elle ne peut pas en etre une autre.** Sa liste
ne vit que dans son navigateur : lui donner une URL publique serait promettre un
lien qui ne montre rien a personne d'autre. D'ou `/en/profile/me`, sans SSR, en
`noindex`, ou toute la chaine (classement, banniere) tourne cote client contre
`/api/v2/profile-banner` — le meme endpoint partage et cache a l'edge que le
selecteur de banniere interroge.

**5. Le choix manuel vit sur la ligne du compte (`users.profile_banner`), pas
dans `user_data`.** C'est une page publique : tous les visiteurs doivent voir la
banniere choisie, alors que `user_data` est la sauvegarde privee par appareil.
Corollaire : l'URL stockee est ecrite par l'utilisateur puis servie a tout le
monde, donc elle passe par une liste blanche d'hotes (`isAllowedBannerUrl`) —
sans quoi c'est un champ d'image arbitraire sur une page publique. Un invite,
lui, garde son choix en `localStorage`.

**6. Par defaut, rien n'est fige.** Tant que le proprietaire ne choisit pas, le
profil se re-habille tout seul quand ses gouts bougent. Le bouton « revenir a
l'automatique » est toujours a un clic.

**Verifie sur dev.aniscroll.com** (CDP, `tools/browser-check`) : profil AniList
`Sora` -> Shaman King (note 10, favori, 3 revisionnages — la chaine complete
jusqu'au troisieme critere, confirmee par une requete AniList independante) ;
invite sans liste -> plaque `--brand-primary` ; invite avec liste semee ->
Fullmetal Alchemist (10 contre 10 avec One Piece, departage aux revisionnages).
**Non exerce sur un vrai compte AniScroll sans AniList** : le chemin est ecrit
et compile, mais aucun tag reel n'etait sous la main.

### Ce que le premier jet avait rate (corrige le jour meme)

**Le classement etait juste ; c'est la liste des candidats qui ne l'etait
pas.** Sur une vraie liste de 683 entrees, **297 sont "Prevu" sans un seul
episode vu**, et onze d'entre elles — toutes notees 10 — occupaient tout le haut
du classement devant des series reellement regardees (`Orb`, `Takopi`, `PLUTO`…
que le proprietaire n'a jamais lances). Sur AniList, **une note posee sur un
titre prevu est une attente, pas un verdict** : c'est une donnee d'un autre
genre que les autres, et la moyenner avec elles n'a pas de sens. Ces entrees
sortent donc des candidats. Ce qui a ete commence au moins une fois reste
eligible — abandonne et en pause compris, parce que ce sont des verdicts. Le
premier du classement, lui, n'a pas bouge : le bug ne se voyait qu'a partir du
2e rang, donc **la banniere elle-meme etait bonne et seule la liste du selecteur
trahissait le probleme**. Sans le retour de l'utilisateur sur « Orb, je ne l'ai
pas vu », rien ne l'aurait signale.

**Un clic qui enregistre est un clic qui piege.** Le selecteur figeait la
banniere des la premiere tuile touchee : parcourir la galerie gelait le profil
sur la derniere image regardee, et le symptome remonte a ete « la banniere
change toute seule » — l'utilisateur ne pouvait pas relier son propre clic
d'exploration a un enregistrement. Le clic ne fait plus que selectionner, un
bouton confirme, et la tuile en place est marquee.

**Le flou "inexplique" etait delibere — au mauvais endroit.** Le hero floute
une affiche verticale faute de mieux, ce qui est defendable. Le selecteur
heritait du meme traitement : affiches floutees et agrandies, bannieres fines de
1000x185 etirees en 16:9. **Un selecteur doit montrer ce qu'il propose** : tout
ce qui n'est pas au format large s'affiche entier sur un fond sombre, avec son
format ecrit dessus.

**Le zoom lent recadrait.** La plaque respirait avec un Ken-Burns de 1.06 a
1.16 — donc elle coupait, ce qui est exactement ce qu'une banniere choisie dans
les illustrations de l'anime ne doit pas faire. Supprime, et la bande se
dimensionne desormais sur le 16:9 de l'illustration (`min(56.25vw, 80vh)`) :
sur un ecran large, l'image est visible en entier.

### Deuxieme passe : ce qui compte comme verdict, et image vs banniere

**"Terminé" est le vrai filtre, pas "commence".** La passe precedente excluait
les titres jamais lances ; il restait le fond du probleme. Une note posee avant
la fin n'est pas un verdict sur l'oeuvre — c'est une attente ("Prevu") ou une
impression a mi-parcours ("En cours"), et c'est regulierement un 10 qui ne
survit pas au denouement. Seuls `COMPLETED` et `REPEATING` restent candidats
(683 entrees -> 187). `REPEATING` est la raison pour laquelle le test n'est pas
litteralement "completed" : un re-visionnage veut dire que l'oeuvre a ete finie
au moins une fois, le verdict le plus fort qui soit. En pause et abandonne sont
dehors : l'histoire n'a jamais ete vue jusqu'au bout, la note ne porte pas sur
le meme objet.

**Une illustration et une banniere ne se portent pas pareil.** Un fond 16:9 est
une IMAGE : elle passe derriere toute la zone d'en-tete et le profil se lit
dessus. Une banniere AniList 1900x400, ou un fanart 1000x185, est composee comme
un bandeau — il n'y a rien au-dessus ni en dessous du cadrage a reveler, donc
l'agrandir ne fait que la grossir : elle reste un bandeau (`plateMode`). Le
format voyage avec le choix jusque dans la banniere epinglee, parce que rien ne
permet de le deduire de l'URL. La decision pure vit dans `types.ts` et non dans
`banner.ts` : ce dernier atteint la base des fanarts, et le hero — qui pose la
question — ne doit pas trainer un client libSQL dans le bundle navigateur.

**Le voile doit defiler avec l'image qu'il attenue.** Le fond a d'abord ete pose
en `position: fixed`, pour le parallaxe. Un voile fixe est cale sur la FENETRE :
des que la page defilait, le haut du viewport — la partie volontairement claire
du degrade — se glissait sous la rangee de statistiques et la rendait
illisible. En `absolute`, couvrant bande + statistiques et se terminant dans le
noir plein, le raccord avec le contenu est invisible. *(Cette conclusion a ete
reprise le jour meme : voir la troisieme passe. Le `fixed` etait le bon choix,
c'est le degrade qui etait le mauvais outil.)*

**Piege d'outillage, a noter pour la prochaine fois** : `Page.captureScreenshot`
apres un `scrollTo` en headless a rendu deux etats superposes (les memes pastilles
de filtre dessinees a deux hauteurs), ce qui donnait l'illusion d'un bug de mise
en page deja corrige. Mesurer la geometrie via `Runtime.evaluate`, et capturer
avec `clip` + `captureBeyondViewport` plutot que de faire defiler la page.

### Troisieme passe — le fond tient, et plus rien n'est recadre

Deux reproches : « j'ai une image en plein ecran mais quand je scroll elle n'est
plus la », et « image et banniere sont zoomees ».

**Un fond qui disparait au defilement n'est pas un fond.** La deuxieme passe
avait tire la mauvaise lecon de l'echec du `fixed` : ce n'etait pas la fixite
qui posait probleme, c'etait d'avoir voulu qu'un voile fixe joue le role d'un
degrade calcule sur la position du nom et des cartes, qui, eux, bougent. Le fond
redevient donc `fixed` et couvre tout le viewport, et **le voile devient
independant du defilement** : un voile uni. Chaque element qui doit rester
lisible par-dessus une image quelconque porte desormais son propre contraste
(ombre portee sur le nom, fond sombre + flou sur les cartes de statistiques). Le
raccord avec la liste, lui, est dessine **dans le flux** (`.as-page-seam`), donc
il reste colle au contenu quoi qu'il arrive.

**Un aplat opaque annule un fond fixe.** Le contenu etait peint sur `bg-primary`
plein : au bout d'un ecran de defilement, l'illustration etait definitivement
recouverte — exactement le reproche. Il devient un **voile a 90 %**
(`.as-page-under`), et l'image transparait sous la liste et le pied de page.
Applique sans condition, sans avoir a savoir s'il y a une illustration : 90 % de
`#0c0d10` pose sur le `#0c0d10` de la page redonne `#0c0d10`.

**Le zoom venait d'une etiquette perimee, pas d'une mise a l'echelle.** La
banniere epinglee du compte de test etait une bande fanart **1000x185**
enregistree avec la source `background` (l'epinglage precede le stockage du type
d'illustration, et l'API retombe sur `background` par defaut). Elle etait donc
portee en papier peint plein ecran, ou elle perdait **62 % d'elle-meme**. Lecon :
*la source declaree est une etiquette, et une etiquette vieillit ; les
proportions de l'image, non.* Elle ne sert plus que de premiere hypothese le
temps du premier rendu, puis la mesure decide — au-dela de 3:1 c'est une bande,
en deca un fond. La mesure ne coute aucun telechargement (`new Image()` sur une
URL que `next/image` a deja chargee).

Dans la meme veine, les hauteurs de bande etaient choisies en `vh`, ce qui
garantit un recadrage des que la fenetre n'a pas la bonne forme. Premiere
correction : caler la bande sur le **4.75:1** dans lequel AniList dessine ses
propres bannieres (1900x400). Insuffisant, et pour la meme raison que l'erreur
precedente — **une banniere fanart fait 5.4:1** (1000x185), donc `object-cover`
lui rognait toujours les bords (le `D` de DARLING et le second `XX`
disparaissaient). Deviner la forme d'une image qu'on vient de mesurer n'a aucun
sens : la bande prend la proportion **exacte** de l'illustration, plafonnee, et
`object-contain` garantit qu'un cas plafonne est borde plutot que coupe.
Recadrage mesure : 64 % → 12 % → **0 %**.

**Bug trouve par le releve, sans rapport avec la demande** : le profil affichait
« 0 anime » a un visiteur anonyme. La requete AniList etait abandonnee a 6 s ;
mesure sur la liste reelle (824 entrees) : **3,8 s / 11,7 s / 4,5 s**. Environ un
chargement sur trois rendait donc un profil vide — et `0`, ce n'est pas
« inconnu », c'est un chiffre faux. Delai porte a 14 s. Le vrai defaut de fond
reste entier : une requete tierce lente et bloquante sur le chemin critique du
SSR.

Le papier peint plein ecran avait le meme defaut, en plus discret : `cover` en
rognait 10 %. La couche nette passe en `object-contain` — l'illustration est vue
entiere — et **une seconde copie de la meme image**, agrandie et floutee, comble
les bandes que cela laisse. Aucune requete de plus (meme URL, deja en cache) :
un letterbox vide annoncerait que l'image ne rentre pas ; la, le cadre est fait
de l'image elle-meme.

**Preserver une image puis ecrire dessus n'a pas de sens.** L'avatar et le pseudo
se posaient au milieu de la bande, pile sur le logo. Sous une bande, l'identite
descend donc dessous, l'avatar mordant sur le bord pour relier les deux ;
au-dessus d'un papier peint elle ne bouge pas, car y etre lue sur l'image EST le
parti pris et la place ne manque pas. Dans la foulee le voile lourd de la bande
disparait : il servait a rendre un nom lisible, il ne restait qu'a noircir le
tiers bas d'une illustration pour rien.

**Verifie sur dev** (fenetre 1600x900) : illustration 1920x1080 → `fixed`, boite
inchangee a `@y0` apres 500 px de defilement, **0 % rogne** (bordee a 10 % par sa
propre copie floutee) ; bande 1000x185 → mode bande, 1584x293 (soit 5.41:1, la
proportion exacte de l'image), 0 % rogne et 0 % borde ; visiteur anonyme →
383 animes, 683 lignes.

### Quatrieme passe — le fond revient au plein cadre, et l'invite a la meme page

**Retour en arriere assume sur le papier peint.** L'illustration entiere, cadree
par sa propre copie floutee, a ete essayee puis retiree a la demande : les
bandes floutees coutent plus que les ~10 % que `cover` fait perdre. La bande,
elle, garde `object-contain` — la, le recadrage detruit une composition et il
n'existe aucune autre facon de la montrer entiere. Deux besoins differents, deux
reponses differentes : ce n'est pas une incoherence.

**Le design du profil ne dependait pas des donnees mais du fait d'avoir un
compte.** Un invite tombait sur une page a part. Il retrouve la meme coquille —
hero, plaque de l'anime prefere, statistiques, liste groupee — sur
`/en/my-list` (`components/profile/LocalProfile.tsx`). Ne pas etre connecte
change **d'ou vient la liste, pas ce que vaut la page**. Ce n'est pas appele un
profil et ca n'a pas d'URL partageable : une liste qui ne vit que dans un
navigateur n'est pas un profil que quelqu'un pourrait visiter. `/en/profile/me`
reste en redirection, l'URL ayant pu etre mise en lien ou en historique.

Voir aussi `devlog/comptes.md` pour les trois etats d'identite dont cette page
est desormais la vitrine — et, meme date, la panne AniList qui cassait la
connexion en silence.

## 2026-08-29 — Deux "Season 1" a la file : le garde qui empechait de compter

**Le symptome**, vu sur la fiche Jujutsu Kaisen : le selecteur de saisons
alignait `Season 1 (2020)`, `Season 1 (2023)`, `Season 3 Part 1 (2026)`. Deux
lignes indiscernables, et un 3 qui sortait de nulle part.

**La cause** est dans `nextSeasonNumber` — a l'epoque, la meme regle recopiee a
trois endroits (`seasonChain`, `resolveSeason` deux fois). Elle testait
`continuesSameWork` AVANT le numero lu dans le titre. Or ce test compare les
titres une fois leur numero retire, et `seasonTitleBase("JUJUTSU KAISEN Season
2")` rend `"jujutsu kaisen"` : la meme chose que la saison 1. La S2 heritait donc
du compteur au lieu de l'avancer.

Le garde n'est pas une erreur en soi, il a ete pose pour un vrai cas : SAO
« Alicization - War of Underworld Part 2 » s'intitule nativement *2nd Season*, et
s'y ancrer ramenait le compteur de 4 a 2. **Ce qui separe les deux situations
n'est pas le titre, c'est le SENS du saut** : un numero qui avance vient du titre
de la franchise, un numero qui recule vient de la numerotation interne d'un
sous-titre. Premiere correction : le numero du titre reprend la main quand il est
plus GRAND que le compteur.

### Ce que la correction ne voyait pas, et le banc qui l'a trouve

Corriger sur le cas signale ne dit rien du reste du catalogue. D'ou
`tools/season-audit` : il fait tourner le **vrai** `resolveSeasonList` (via
`jiti`, pas une reimplementation) sur une quarantaine de franchises et signale
deux formes precises — un numero repete par deux entrees dont AUCUNE ne porte de
marque de partie, et un compteur qui recule. Le doublon avec `Part` est
legitime : une saison coupee en deux cours porte deux fois le meme numero.

Verdict du premier passage : **4 franchises sur 40**, et une que la premiere
correction ne couvrait pas.

| franchise | affiche | attendu |
|---|---|---|
| Attack on Titan | S1 S2 S3 S3P2 **S3 S3P2** | S1 S2 S3 S3P2 **S4 S4P2** |
| My Hero Academia | S1..S6 S7 **S7** | S1..S6 S7 **S8** |

Meme famille, par l'autre porte : « Attack on Titan: The Final Season » ne porte
AUCUN numero. La branche « numero plus grand » ne s'appliquait pas, et
`continuesSameWork` — vrai, comme presque toujours dans une franchise — retenait
le compteur a 3.

**La lecon** : `continuesSameWork` ne devait jamais avoir le pouvoir de decider
qu'une saison n'en est pas une. Dans une franchise il est presque toujours vrai,
puisque c'est justement ce qui fait une franchise. Il ne sert plus qu'a une
chose, empecher un numero de titre de faire reculer le compteur ; ce qui inhibe
le +1 est desormais la seule marque de continuation (`Part 2`, `Cour 2`,
`The Final Chapters`).

Regle finale, dans `nextSeasonNumber` (helpers.ts), ecrite une fois pour les
trois appelants :

    numero du titre > compteur   -> on s'y ancre
    marque de continuation       -> herite du compteur
    numero du titre              -> on s'y ancre, sauf si l'entree prolonge
                                    la precedente (numerotation interne)
    sinon                        -> compteur + 1

`seasonChain:v11` / `seasonList:v22`. Sans le tag, les mauvais numeros tenaient
sept jours.

## 2026-08-29 — La vignette d'episode passe a TMDB, qui CHOISIT

**Le constat**, capture a l'appui : pour Cyberpunk ep2, la fiche TMDB montre un
plan et notre tuile un autre. TMDB tient **cinq** stills pour cet episode et
publie celui que ses votes designent (`still_path`, 1920x1080) ; ani.zip n'a
qu'une screencap TVDB, native 640x360, et rien au-dessus. La regle en vigueur —
« TMDB ne comble que les trous laisses par ani.zip » — nous faisait donc preferer
l'image la moins bonne, choisie par personne.

Pire, elle produisait une incoherence a l'ecran : `img` venait d'ani.zip et
`imgHd` de TMDB, donc **la tuile et le poster du lecteur montraient deux plans
differents du meme episode**.

TMDB passe devant. La regle d'origine avait une raison de securite — une saison
mal mappee ne laisse plus un trou, elle remplace une image juste par une fausse —
et ce sont maintenant les deux gardes de `getTmdbEpisodeStills` (coherence du
groupe Fribb, plancher sur le nombre d'episodes) qui portent seuls cette charge.
A verifier avant de les assouplir.

**Au passage, une taille qui n'existait pas.** TMDB annonce `w92/w185/w300/
original` pour les stills : au-dessus de 300, `original` semblait la seule
option, et 1920 px sur une liste de dix tuiles n'en est pas une. Mesure du jour :
les listes de `/configuration` sont **indicatives**, le CDN sert n'importe quel
jeton de taille pour n'importe quel chemin. `w780` repond 200 et pese 59 ko — la
tuile devient nette sur un ecran HiDPI et coute MOINS que les 138 ko de la
screencap TVDB qu'elle remplace.

`tmdbStills:v2` (les URL stockees portent la taille) et `episode:v8` (les listes
tiennent 30 jours).

## 2026-08-15 — Le graphe des relations se dessinait deux fois

**Le symptôme** : sur SAO, Fate ou One Piece, le plateau se réorganisait tout
seul une seconde ou deux après son apparition. Pas « quelques cartes
s'ajoutent » — mesuré à la frame avec un enregistreur `requestAnimationFrame`
injecté avant le code de l'app :

| anime | 1er jet | 2e jet | écart | cartes déjà posées qui bougent | zoom |
|---|---|---|---|---|---|
| SAO | 13 @3,2 s | 19 @4,6 s | 1,43 s | **13/13**, 1 change de colonne, 1010 px | 0,318 → 0,276 |
| Fate/stay night | 23 @5,2 s | 42 @7,7 s | 2,42 s | **23/23**, 2 colonnes, 2523 px | 0,138 → 0,109 |
| One Piece | 54 @6,1 s | 60 @7,5 s | 1,35 s | **54/54**, 9859 px | 0,043 → 0,038 |

**La cause, et elle était écrite dans le fichier** : `RelationsGraph` marchait la
franchise deux fois — un brouillon depuis la page ouverte, puis le vrai plateau
depuis la racine de la franchise (pour que toutes les pages d'une franchise
dessinent la même image). Le commentaire du composant disait déjà pourquoi ces
deux marches ne peuvent pas coïncider : l'ordre de traversée décide du sens
d'une paire litigieuse (SAO II appelle le pilote de Fatal Bullet un PARENT, le
pilote appelle II un OTHER) et dagre range sur le sens. Le premier jet était
donc, par construction, une image jetable. Elle était affichée quand même.

**Deux aggravants** : le recadrage (`fitView`) était un `useEffect`, donc chaque
nouvelle mise en page était peinte une frame à `scale(1)` en haut à gauche avant
de se recadrer (12 ms sur SAO, 13 ms sur One Piece) ; et il est clé sur
`width x height`, donc il réinitialise aussi le zoom et le décalage du lecteur.

**La correction** : la marche part côté serveur (`lib/anilist/franchiseTree.ts`,
transcrite et non paraphrasée — un réécriture équivalente atterrit sur une autre
image), derrière `/api/v2/relations/tree?id=`. Une seule réponse, donc une seule
image. Le recadrage passe en `useLayoutEffect`. Vérifié : 1 seul état rendu au
lieu de 3-4, et le plateau final est **au pixel** celui d'avant.

**Le piège de mesure** : en local, l'endpoint mettait 45 s (One Piece) à 80 s
(Fate) et répondait tronqué. Sur dev : 0,2 à 1,7 s, complet. La différence n'est
pas le code — c'est que **le cache de réponses AniList est dans Upstash**
(30 min), injoignable en local, donc chaque marche re-interroge AniList et se
fait étrangler par le limiteur 28/min. Ne jamais conclure sur une latence
mesurée en local. Voir [[no-local-player-testing]].

**Ce que le déplacement rend plus risqué, et le garde-fou** : la marche était
6-8 requêtes ayant chacune son timeout, elle est maintenant une seule. D'où un
budget de 15 s au-delà duquel elle répond ce qu'elle a avec `partial: true`,
mis en cache quelques minutes au lieu d'un jour — la requête suivante, sur un
cache plus chaud, va plus loin.

**Coût** : il baisse. Avant, la clé de cache du CDN était une liste d'ids dont
la composition changeait avec la traversée (6 entrées par franchise) ; c'est
maintenant une URL par anime, 24 h, plus un mémo par instance qui indexe TOUS
les membres de la franchise (l'arbre est identique depuis n'importe quelle
page — vérifié). Le nombre de requêtes AniList en amont est inchangé.

## 2026-08-10 — Graphe de franchise : le reste du chantier

Fin des cinq points laissés ouverts sur `RelationsGraph`, plus un bug de calque.

### Décisions
- **Le graphe passe en portail vers `<body>`.** Rendu en place il s'empilait
  dans la page d'info, donc **sous** la barre de navigation (`fixed`, `z-[9999]`) :
  son propre titre et ses filtres sortaient dessinés à travers le menu. Portail
  + `zIndex: 10000`, comme `OpEdPanel`. Un `position: fixed` ne garantit rien
  tant qu'un ancêtre peut créer un contexte d'empilement.
- **Une requête par VAGUE, pas par nœud** (`/api/v2/relations/batch?ids=`). Le
  parcours demande les relations d'un niveau entier en une rafale synchrone ;
  les demandes sont enregistrées puis vidées sur la microtâche suivante. Sword
  Art Online : 19 allers-retours → 3. L'ordre de visite est inchangé, chaque
  appelant garde sa propre promesse. Les ids sont triés dans l'URL pour que le
  même niveau demandé deux fois soit une seule clé de cache.
- **La mise en forme est partagée** (`lib/anilist/relationsPayload.ts`) entre la
  route unitaire et la route groupée : elles avaient déjà divergé sur
  `coverImage`, et une fiche tirée d'un fetch isolé sortait sans jaquette.
- **« Trame canon » est une accessibilité, pas un test par fiche.** Gun Gale
  Online II est une suite directe : jugée seule elle restait, alors que sa
  propre saison 1 (spin-off) partait. On coupe le fil au spin-off et tout ce qui
  pend derrière s'en va avec.
- **Le survol ne touche pas à la sélection.** Lire le plateau, c'est demander
  « celle-ci tient à quoi ? » d'une dizaine de fiches d'affilée ; le faire au
  clic renumérote l'ordre de visionnage à chaque fois — on perd le fil qu'on
  suit. Le survol éclaire le voisinage, la fenêtre en bas à droite nomme la
  précédente et la suivante.
- **Verticale sous 820 px** : la direction de rang suit le côté long de la
  fenêtre. Les extrémités d'arête doivent suivre la même bascule (bas → haut),
  sinon chaque trait traverse une carte au lieu de la contourner.

### Leçons / pièges
- **Ne pas mettre `query` dans les dépendances de l'effet Échap** : il possède
  aussi le verrou de défilement, et le relancer à chaque frappe lui ferait
  capturer `hidden` comme valeur à restaurer — la page resterait bloquée après
  fermeture. Lecture par `ref`.
- **La barre de recherche vue sur la capture n'était pas celle du graphe** :
  c'était celle du site, visible à travers le bug de superposition. Une
  fonctionnalité « déjà là » peut n'être qu'un calque mal empilé.
- Vignette absente ≠ pas de vignette : la hauteur de carte est réservée par la
  mise en page, donc on dessine un bandeau vide plutôt qu'un trou sous le titre.
- `next build` propre ; aucune version de cache saisons touchée (logique
  inchangée).

## 2026-08-08 (nuit) — Titre de la fiche : TMDB passe devant le logo fanart.tv

Ordre demandé par Luc pour le titre du héros de la page info : clearart → TMDB →
logo fanart.tv → texte. TMDB s'insère donc **entre les deux types fanart.tv**, et
non après les deux comme avant.

Le point à retenir : **le départage se fait sur le type d'image, pas sur le
fournisseur**. Le clearart (art de personnage détouré) est ce autour de quoi ce
héros a été dessiné, et c'est le seul type qui alimente le cycle au clic — il
garde donc la première place quoi qu'il arrive. Mais entre deux *logos*, la
bibliothèque TMDB est nettement plus complète : le logo fanart.tv devient ce qui
comble les trous de TMDB, et non l'inverse.

`pickTitleImage(fanarts, tmdbLogo)` porte désormais toute la chaîne au lieu de
la laisser se composer au `??` sur les deux appels SSR, qui pouvaient diverger.

---

## 2026-08-03 (suite 2) — « Pourquoi on a pas les bonnes vignettes ? » — Fribb ne connaît qu'un tiers des ids Simkl

Signalement user : `/fr/anime/208044`, les 6 épisodes affichent **la même image**. `GET /api/v2/episode/208044` → `img: null` partout, donc le client retombe sur le pool fanart.

**Ce n'est pas notre code, c'est la couverture de Fribb.** Mesuré sur le fichier live :
```
anime-list-mini.json : 14 480 / 42 868 entrées ont un simkl_id  (34 %)
fribb_map (Turso)    : 13 018 / 20 693
AniList 208044       : simkl_id = null   (mais mal_id 63508 présent)
```
Simkl a pourtant l'entrée complète (id 3025908, 6 stills). **On ne lui demandait jamais**, parce que Fribb était le seul chemin qu'on connaissait vers son id. Et le trou frappe exactement les titres qui en ont le plus besoin : une série en cours de diffusion est la moins susceptible d'avoir été indexée par le mapping.

**Fix :** Fribb reste le chemin rapide (une ligne locale, zéro réseau), `resolveSimklId` est le repli — `/search/id` de Simkl, par id AniList puis par id MAL. Une ligne Fribb absente n'est plus bloquante (`no-fribb` n'est plus un cul-de-sac). Vérifié en prod, cache purgé, **dès le premier appel à froid : 6/6 vraies URLs `simkl.in`**.

**Note sur TMDB :** Fribb avait `themoviedb_id.tv: 314554` + `season.tmdb: 1` pour ce titre — mais TMDB ne l'aurait pas sauvé non plus, son ancien chemin exigeait une **égalité exacte** du nombre d'épisodes, ce qu'une série en diffusion ne peut pas satisfaire. La suppression de TMDB ne coûte rien ici.

### Deux pièges de diagnostic à retenir

1. **`?refresh=1` ne purge que Redis, pas le cache de stills Turso.** Le premier test après le fix renvoyait toujours `null` : c'était la ligne `{"reason":"no-simkl-id"}` de `tmdb_stills_cache` (TTL 24 h) qui répondait, avant même que le code ne tourne. Il faut supprimer la ligne pour tester un changement de résolution. 6 lignes bloquées ont été purgées après le déploiement.
2. **Vercel ne remonte pas les `console.info`** dans `vercel logs --json` — seulement warn/error. Un titre en vignettes génériques ne laissait donc **aucune trace**, ce qui est précisément le symptôme dont on nous parle. Le log de refus est passé en `warn`, et la résolution directe logge son issue.

**Leçon générale : « aucune ligne écrite en cache » ne prouve pas quelle branche a tourné** — si le client Turso n'est pas configuré dans cet environnement, rien ne s'écrit quoi qu'il arrive. J'ai perdu plusieurs allers-retours à déduire d'une absence. Instrumenter au bon niveau de log, puis lire, aurait été plus court.

### Changelog v0.0.6

`changelog/full.{en,fr}.md` + `popup.{en,fr}.md`. Format respecté (popup = première ligne `## vX.Y.Z`, puis 4 lignes `emoji + **titre** — phrase` ; seul `**gras**` est rendu, la signature est un hash du fichier entier donc toute édition re-déclenche le popup). Contenu : éditeur de raccourcis, stats vidéo, bouton épisode suivant, plein écran conservé, vraies vignettes, page Sources, uqload, et le travail de perf.

---

## 2026-07-30 (suite 3) — Navbar illisible sur une bannière claire → on mesure les pixels

La navbar flotte en transparent sur la bannière de la page info, donc **tout** son chrome est blanc (liens, icônes, pilule de recherche). Sur une bannière blanche/pastel (Nippon Sangoku) elle disparaît complètement. Aucune métadonnée AniList ne dit "cette image est claire" → la seule source de vérité, ce sont les pixels.

**Design.** `lib/color/navContrast.ts` : store hors React (les deux côtés sont des composants sans lien — la navbar est rendue par la page, la bannière par le hero ; un contexte aurait voulu dire brancher un provider sur deux layouts pour un booléen). Le hero déclare l'artwork (`useNavBackdrop(src)`), la navbar lit le verdict (`useNavOnLight()`) et bascule en chrome quasi-noir. Seuil : **luminance relative WCAG moyenne > 0,42**. Le croisement blanc/noir est à L≈0,28, mais basculer pile au croisement repeindrait la navbar sur toutes les bannières gris moyen pour un gain marginal ; mesuré sur 20 bannières réelles, les claires sont à 0,51-0,99 et les "ciel bleu" (AoT, Kimi no Na wa) restent à 0,28-0,37 et gardent le look du site.

**Le piège (2 h perdues) : lire les pixels dans le navigateur est IMPOSSIBLE sur le CDN AniList.** Première version : `crossOrigin="anonymous"` sur le `<img>` + canvas + `getImageData`, en vérifiant d'abord au curl que `s4.anilist.co` renvoie bien `Access-Control-Allow-Origin` (oui, sur MISS **et** sur HIT). En vrai Chrome sur le preview : **toutes** les bannières en `ERR_FAILED` / "blocked by CORS policy". Raison : **Cloudflare ignore `Vary: origin` pour la mise en cache**. Le fait de recevoir l'en-tête dépend donc de la copie que ce PoP détient — curl (avec Origin, sa propre entrée de cache) le voit, le navigateur non, parce que les chargements *sans* CORS de la même image ailleurs sur le site ont rempli le cache en premier. **Leçon : "curl voit l'en-tête CORS" ne prouve rien ; derrière un CDN, la validité d'un ACAO dépend du cache, pas du serveur.** (Le fallback `onError` → retrait de l'attribut → rechargement en clair a bien joué son rôle : la bannière s'affichait, seule la mesure était perdue.)

**Refonte : mesure côté serveur.** `GET /api/v2/banner-tone?u=…` (sharp) renvoie `{ l }`, la luminance moyenne du haut de l'image. Réponse **immuable** (une nouvelle illustration = un nouveau nom de fichier) → `s-maxage` d'un an : **une invocation par bannière existante**, pas une par page vue, et le client télécharge ~20 octets au lieu d'une 2ᵉ copie de la bannière. Le seuil reste **côté client** exprès : la réponse est cachée un an, le régler ne doit pas demander de purge. Allowlist d'hôte (`s4.anilist.co`) parce que la route fetch l'URL qu'on lui donne (SSRF).
Alternatives écartées : `/_next/image` (l'optimiseur est désactivé, `unoptimized: true` → 404), le proxy fanart CF (quota 5k transformations/mois, réservé à fanart.tv).

**Le serveur ne connaît pas le viewport** → il échantillonne le **haut 25 %** du fichier. `object-fit: cover` place la bande de la navbar dans cette zone à toutes nos largeurs (lignes 0-80 à 1280 px, 14-86 à 1900, 47-100 à 2560). Vérifié contre le crop exact par viewport sur 21 bannières : même verdict sur 19, les 2 autres étant des crops mobiles limites.

**CSS (`.nav-on-light`) : surtout PAS de `nav.nav-on-light { color }` global.** La navbar *contient* le menu avatar, la liste de notifications et la modale changelog — des panneaux sombres dont le texte hérite sa couleur : une règle en cascade les aurait passés en noir sur noir. Seuls les éléments marqués `nav-chrome` (Discord/cloche/report/changelog) et `nav-chrome-dim` (le tag "Beta") sont repeints, marqueur posé **sur le bouton**, jamais sur un wrapper ; les liens de nav et la pilule de recherche prennent des classes conditionnelles dans NavBar. La bascule ne s'applique que tant que la navbar est transparente : passé le seuil de scroll elle peint son propre fond sombre et le blanc redevient correct.

**Validé en vrai Chrome sur le preview** (Playwright + Chrome système) : desktop 1900 px → classe posée, liens `rgba(0,0,0,.8)`, pilule `rgba(0,0,0,.06)`, icônes `rgba(11,13,18,.72)` ; scroll → retour au chrome blanc ; page à bannière sombre (Jujutsu Kaisen) inchangée ; mobile (Pixel 7) idem ; menu avatar toujours blanc sur `#212127` ; **1 seule requête** pour la bannière.

---

## 2026-07-05 — Onglet Découverte (feed swipe façon TikTok) + panneau « For You »

Documentation rétroactive de l'onglet **Découverte** (`nav.discover`, présent dans [NavBar.tsx](components/shared/NavBar.tsx) et [MobileNav.tsx](components/shared/MobileNav.tsx) → `/en/discover`), jamais journalisé jusqu'ici. Portage du projet de référence AniScroll (MAUI, `Index.razor` + `SwipeSettings.cs`) vers Next/React.

### Feed vertical plein écran ([discover.tsx](pages/en/discover.tsx))
- Cartes plein-viewport empilées, navigation **verticale** (molette/drag = épisode suivant/précédent, seuil `cardHeight * 0.06`) et **horizontale** (swipe = action de liste). Gesture unifiée dans [useCardDrag.ts](components/discover/useCardDrag.ts).
- **Perf** : `RENDER_WINDOW=5` (on ne rend que ±5 cartes autour de l'index), `ScrollCard` **memoïsé** (un re-render parent — ex. une traduction qui se résout — ne doit pas re-rendre toutes les cartes en plein swipe, ça faisait stuttrer). Hauteur de carte = `window.innerHeight` re-mesurée au resize.
- **Pagination** : fetch serveur via `/api/v2/discover/<page>` (Redis-cached côté serveur → les visiteurs concurrents partagent un seul appel AniList amont). Préchargement de la page suivante quand l'index arrive à `PRELOAD_THRESHOLD=6` de la fin ; dédup via `seenIds`.
- **Traductions** : `prefetchTranslations` réchauffe le cache de synopsis dans la langue active dès le chargement de la page → pas de flash anglais quand on swipe jusqu'à la carte (no-op si UI en anglais).

### Swipe = action de liste AniList ([swipeSettings.ts](lib/discover/swipeSettings.ts))
- Swipe **droite/gauche** assigne un **statut AniList** à l'anime actif (`SaveMediaListEntry`). Défauts : droite = `COMPLETED`, gauche = `PLANNING`. Réglable dans [ScrollerSettingsPanel.tsx](components/discover/ScrollerSettingsPanel.tsx) parmi 6 statuts (CURRENT/REPEATING/COMPLETED/PLANNING/PAUSED/DROPPED), persisté en `localStorage` (`discover_swipe_settings`).
- **Pas de custom lists** : le projet de réf avait un backend de listes maison ; ici on n'expose que le set de statuts AniList.
- **Hints de swipe** : pills icône+label aux bords de la carte active + « feathers » (dégradés construits inline depuis la couleur hex du statut, `featherGradient`). Couleurs statut = miroir des tokens `as-*` de `tailwind.config.js`. Glyphes SVG portés verbatim de `GetSwipeHintIcon`.
- **Undo** : chaque swipe est mémorisé (`swiped` map) ; revenir sur une carte déjà swipée affiche un **badge Undo** qui `DeleteMediaListEntry` (connecté) ou retire l'entrée locale (déconnecté). Déconnecté → les choix sont stockés dans `localStorage` (`discover_swipes`) pour ne pas être perdus.

### Boutons d'action sur la carte ([ScrollCard.tsx](components/discover/ScrollCard.tsx))
- Row **Info + Watch** en bas de la carte. Info → `/en/anime/<id>` ; Watch → deep-link direct dans le player megaplay (`.../watch/<id>/megaplay?...num=1`).
- Le clic sur le poster/titre honore la préférence « click target » (Settings → Browsing) : `info` (page info) ou `watch` (player direct) via `animeHref`.
- Badge épisodes : même logique que le Hero de la page info (`7/12` en cours, `1208+` si total inconnu, sinon total ou `N/A`).

### Panneau « For You » (recommandations) ([ForYouPanel.tsx](components/discover/ForYouPanel.tsx))
- Bouton **Sparkles** (haut-droite du feed) ouvre un overlay de recommandations personnalisées basées sur la **liste AniList** de l'utilisateur (`/api/v2/recommend`, moteur dans [lib/recommend/engine.ts](lib/recommend/engine.ts)).
- Deux modes : **all** / **planning**. Chaque carte affiche le **« pourquoi »** (raisons de la reco via `reasonsToProse`), tags, stats.
- **Regenerate/reroll** : `shownRef` traque tous les ids déjà montrés + `round` counter → chaque régénération demande 10 fresh jamais retournés. À la fin du batch → bouton Regenerate ; « start over » repart d'une ardoise propre. Nécessite d'être connecté (sinon `signin` hint).

### Leçons / pièges
- La memoïsation de `ScrollCard` est **essentielle**, pas cosmétique : sans elle, la résolution async d'une traduction re-rendait toutes les cartes et se battait avec les écritures DOM inline du hook de drag → swipe saccadé.
- Bien distinguer ces « openings/boutons Découverte » des **boutons OP/ED de la page info** (entrée 2026-07-02) : sujets sans rapport malgré le vocabulaire proche.

---

## 2026-07-03 (suite 2) — Section Épisodes : perf, badges, harmonisation ; rating décimal ; fixes saison

Série de fixes sur la page info (section Épisodes) + la popup de rating, guidée par screenshots du user.

### Perf : liste d'épisodes virtualisée (One Piece 1168 ep)
- **Symptôme** : revenir sur l'onglet ONE PIECE depuis Films / OP-ED laggait (montage de 1168 lignes DOM d'un coup).
- **Fix** : hook `useWindowedSlice` (dans [Episodes.tsx](components/anime/v2/Episodes.tsx)) — fenêtrage maison sans dépendance. Les 3 vues (détaillée/compacte/grille) ne rendent que les lignes visibles (~15) + overscan, avec un spacer de hauteur totale (scrollbar juste). Hauteurs de ligne fixes par vue (98 / 46 / pitch grille mesuré depuis la largeur du conteneur). Le `scrollTop` du conteneur partagé est remonté dans `Episodes` et passé aux vues. Validé en isolation (haut/milieu/bas/grille/petite-liste). Grille : `perRow` mesuré via `clientWidth`.

### Badge nombre d'épisodes sur l'onglet
- L'onglet « Épisodes » n'avait pas de badge (comme Personnages/Illustrations) car `info.episodes` est **null** pour les anime en cours (One Piece). Callback `onEpisodeCount` : `Episodes` remonte la vraie longueur chargée vers `Tabs`/`InfoPageMobile`. Fallback avant chargement : `info.episodes` → `nextAiringEpisode - 1` (diffusés). Bouton saison ONE PIECE : affiche juste le **nombre** (retrait de « EP » et « · Xmin »).

### Harmonisation des pills saison / Films / OP-ED
- **Problème** (screenshot) : chaque pill était dans son propre wrapper `seasonTabs` bordé (boîte-dans-boîte) + la pill saison était atténuée à `opacity 0.7` → les 3 semblaient dépareillées.
- **Fix** : wrapper `seasonTabs` rendu transparent (juste layout) ; les 3 partagent un style unique (fond accent + bordure accent si actif, `bg-3` + `line-2` sinon, hauteur 46px uniforme). Plus d'atténuation.

### Bug « Films » multi-saison + titre page-film
- **Films actif global** : `filmsActive = activeKind === "films"` allumait la ligne Films de **toutes** les saisons. Corrigé en **par-saison** : `films.some((v) => v.id === activeSeasonId)` (en mode films, `activeSeasonId` = premier film id de la saison choisie).
- **Titre pill sur page-film ré-ancrée** (Phantom Rouge) : affichait le titre du film au lieu de la série. Quand `active.id !== info.id` (cas `selfIsBonusFilm`), on affiche `pickTitle(active.title)` (la série, ex. « Hunter x Hunter (2011) »). `active.label` est toujours « Season N », donc il fallait le vrai titre depuis `SeasonEntry.title`.

### Rating décimal (demi-étoiles)
- La popup de fin d'anime ([RateModal.tsx](components/shared/RateModal.tsx)) n'avait que des étoiles entières (1-10) → impossible de mettre 8,5. Chaque étoile = **deux demi-zones cliquables** (gauche = X.5, droite = X.0) + overlay de demi-remplissage (clip width 50%). Score en POINT_10_DECIMAL, `score*10` reste entier pour AniList (multiples de 0.5). Ligne de score formatée selon la locale (`toLocaleString` → « 8,5/10 » en FR).

### Bug saison : film-préquelle compté comme saison (Jujutsu Kaisen 0)
- **Symptôme** (screenshot) : JJK 0 (id 131573, **MOVIE** 2021, PREQUEL de S1) apparaissait comme « Season 2 » dans le picker, coincé entre S1 (2020) et la vraie S2 (2023).
- **Cause** : `resolveFranchiseSeasons` ([resolveSeason.ts](lib/anilist/resolveSeason.ts)) comptait **tout** MOVIE non-exclu comme saison (ligne `isSeasonLike(m) || format==="MOVIE"`). `findBonusFilms` n'excluait que **SIDE_STORY**, pas les **PREQUEL** movies. Intention (commentaire) : seul un MOVIE **SEQUEL** (nouveau contenu, ex. Chainsaw Man: Reze-hen) = vraie saison.
- **Fix** : `findBonusFilms` capte aussi les **PREQUEL** MOVIE → JJK 0 est exclu du décompte saison (via `excludedFilmIds`) ET listé comme film bonus. `format === "MOVIE"` garantit qu'un PREQUEL vers une vraie saison TV n'est jamais capté. Caches bumpés `seasonList:v13→v14`, `bonusFilms:v7→v8`.
- **Vérifié live** : JJK → S1/S2/S3 seulement + JJK 0 en film bonus ; HxH Phantom Rouge / Last Mission toujours films bonus (pas de régression).

### Bug : film-recompilation classé « film » et non « compilation » (JJK: Execution)
- **Symptôme** : « JUJUTSU KAISEN: Execution » (re-montage de l'arc Shibuya S2 + début Culling Game S3, 2025) apparaissait comme film normal dans la section Films, pas en **Compilations**. Il est atteint via PREQUEL (depuis S3) donc `findBonusFilms` le prenait en `kind:"movie"`.
- **Fausse piste** : un edge **PARENT → TV** ne distingue pas — **tout** film de franchise en a un (Phantom Rouge a un PARENT vers la série HxH). L'utiliser reclassait à tort les vrais films en compilation.
- **Signal fiable = le titre** : ces recompilations portent le marqueur japonais « Tokubetsu Henshuu-ban » / « …Henshuu-ban » (特別編集版 = édition spécialement re-montée). Élargi `RECAP_TITLE_RE` ([helpers.ts](components/anime/v2/helpers.ts)) : `henshuu-?ban | soushuuhen | 特別編集版 | 編集版`. `resolveFranchiseBonusFilms` reclasse un film chargé en `kind:"compilation"` quand `isRecapTitle(film)` matche (le film est chargé pour l'enrichissement, on a donc son titre complet).
- **Vérifié live** : JJK Execution → compilation ; JJK 0 + HxH Phantom Rouge / Last Mission restent `movie`. Cache `bonusFilms:v8→v9`.

### Bug : popup de rating persistante entre animes
- **Symptôme** : ne pas remplir la popup de fin d'anime, quitter, ouvrir un AUTRE anime → la popup réapparaît avec le nouvel anime.
- **Cause** : `ratingModalState` vit dans `WatchPageProvider` (app-wide, survit à la nav SPA). `isOpen` restait `true` et se re-liait au `dataMedia` du nouvel anime.
- **Fix** : effet dans [watch/[...info].js](pages/en/anime/watch/[...info].js) qui remet `isOpen:false` au changement de `info?.id`.

### Cohérence liste locale / AniList (fixes connexes plus tôt dans la session)
- **Statut fantôme** : Hero montrait un statut local (« Re-visionnage ») absent d'AniList → `fullSyncFromAniList` devient **miroir strict** (drop des entrées local-only quand sync ON). Barre « vu » des épisodes ([episodeLists.tsx](components/watch/secondary/episodeLists.tsx)) : suit la source d'autorité (local si sync off, AniList si on) au lieu de lire `mediaListEntry` en dur.

---

## 2026-07-02 (suite 2) — Polish Films/OP-ED : miniatures clip, Chronicle, retour saison, perf

Retours SS user (6 points). Tous vérifiés sur données AniList live avant/après.

### 1 — Bouton "OP / ED" → **"Opening / Ending"** (+ trads)
- `locales/{en,fr}.json` clé `anime.opEd` → "Opening / Ending", `defaultValue` maj dans `Episodes.tsx`.

### 2 — `FilmsPanel` : **Compilations AVANT Films**
- Ordre des sections inversé (le user veut les recaps d'abord). Un seul reorder JSX.

### 3 — One Piece : **retour saison cassé** depuis Films/OP-ED
- Bug : `SeasonPicker` n'ouvrait le dropdown QUE si `hasMany` et ne remettait jamais `panel="episodes"`.
  Mono-saison (One Piece, variantes supprimées v12) → `hasMany` faux → clic mort, coincé dans Films.
- Fix : nouvelle prop `onActivate` ; le clic sur la pilule fait `if (!highlight) onActivate()` (revient
  aux épisodes) **puis** ouvre le menu si `hasMany`. Curseur pointer quand `!highlight`.

### 4 — Miniatures OP/ED = **frame du clip lui-même** (plus le label sur l'image)
- `ThemeThumb` : la cover saison peint dessous (placeholder instantané), puis un `<video muted
  preload=metadata>` attaché **seulement à l'entrée dans le viewport** (IntersectionObserver,
  rootMargin 300px) et seeké ~⅓ pour éviter le noir → fond over via opacity. Fallback = cover si
  le clip ne charge pas. Badge OP/ED retiré de l'image → petit chip texte à côté du titre.
- Lazy = une longue liste (One Piece 70+ thèmes) ne fetch pas 70 métadonnées d'un coup.

### 5 — Perf OP/ED (« arrive après toute la page / charge pas parfois »)
- Cause : 2 appels AnimeThemes séquentiels (resolveSlug → fetchThemes) à chaque cold start sans CDN.
- Fix : **cache Turso** (réutilise `season_cache` via `seasonCacheGet/Set`, clé `themes:v1:…`) dans
  `pages/api/v2/themes/[id].ts`. Warm reads instantanés, plus de round-trip upstream. On ne cache
  PAS un échec upstream (récupère à la vue suivante) ; on cache une liste vide légitime.

### 6 — Page **Chronicle** (digest multi-saisons) : dropdown saisons + panneau Films
- Chronicle (119113) = MOVIE avec **4 edges PARENT** vers les saisons SnK, aucune chaîne
  PREQUEL/SEQUEL → le walk s'effondrait sur lui-même (pas de dropdown, doublon).
- Nouveau `franchiseAnchorId` : si le start est un MOVIE avec **≥2 PARENT** saisons de la même
  franchise → ré-ancre sur la saison la plus ancienne (16498). Utilisé par `resolveFranchiseSeasons`
  ET `resolveFranchiseBonusFilms`. Seuil ≥2 = cible les digests entiers, épargne les sequels-film
  (1 PARENT) et les recaps mono-saison (Roar of Awakening → S2 seule).
- `Episodes.tsx` : `selfIsBonusFilm` = info.id ∈ bonusFilms → `panel` démarre sur **"films"** (on
  atterrit sur le digest qu'on est venu voir, pas sa liste 1-épisode).
- Caches bumpés : `seasonList:v12→v13`, `bonusFilms:v6→v7`.
- Vérif live : anchor(119113)=16498 ; SnK seasons S1..S4 ; digests=[Chronicle]. ✓

### 7 — Retours suite (même session)
- **Pilule Chronicle affichait le titre du film** au lieu de "Season 1" : la source active
  restait `info.id` (119113, absent de la seasonList). Fix `Episodes.tsx` : `defaultEpisodeId` =
  `seasonList[0].id` quand `selfIsBonusFilm` → la pilule lit "Season 1" et les liens épisodes
  pointent une vraie saison. Suffixe durée `· {info.duration}min` masqué si `activeSeasonId !== info.id`
  (évitait "25 EP · 120min", la durée du film sur une saison TV).
- **Filtres manquants dans Films / Opening-Ending** : la barre recherche était gated
  `panel === "episodes"`. Sortie du gate → visible partout ; sub/dub + vues restent épisodes-only.
  Placeholder adapté par panneau. `FilmsPanel`/`OpEdPanel` prennent `filter` (match label/année ;
  song/artiste/slug) + état "aucun résultat". Filtre **remis à zéro au changement de panneau**.
- **Miniatures vidéo OP/ED peu fiables** ("marchent moins bien / se chargent pas") : le seek d'un
  frame dans des dizaines de webm (range requests) échouait souvent ET les chargements concurrents
  rendaient la lecture du clip elle-même instable. **Rollback → miniature = cover saison** (statique,
  fiable). Le chip OP/ED reste à côté du titre (pas sur l'image). Leçon : pas de still par thème sur
  l'API AnimeThemes ; le frame-vidéo comme vignette coûte trop cher en fiabilité.

### 8 — Vues (détaillé / compact / grille) pour Films & Opening-Ending
- Le sélecteur de vue était épisodes-only → sorti du gate (sub/dub reste épisodes-only). `view`
  passé à `FilmsPanel`/`OpEdPanel`. Tooltip grille générique (`gridView`) hors épisodes (« Grille de
  numéros » n'a de sens que pour les épisodes).
- `FilmsPanel` : `FilmRow` gagne `compact` (ligne dense num·titre·meta·chevron) ; nouveau `FilmTile`
  (grille de posters 2:3, tag RÉSUMÉ en overlay). Helpers `useFilmText`/`coverEl` partagés.
- `OpEdPanel` : `ThemeRow` gagne `compact` ; nouveau `ThemeTile` (grille 16:9 cover + chip + play
  overlay + song/artiste dessous). `chipStyle()` partagé.

---

## 2026-07-02 (suite) — Films/OP-ED en onglets (remplacent la liste) + section Compilations

Retours user sur l'itération précédente (2 demandes).

### 1 — Films & OP/ED : dropdowns → **boutons-onglets** qui remplacent la liste
- Décision (question au user) : cliquer bascule le **panneau principal** (à la place des
  épisodes), onglets **mutuellement exclusifs** (pas d'accordéon). La saison reste un dropdown.
- `Episodes.tsx` : nouvel état `panel: "episodes" | "films" | "oped"`. `SeasonPicker` gagne
  `highlight` (dim quand un onglet Films/OP-ED est actif) et remet `panel="episodes"` au pick.
  Nouveau `TabButton` (même pilule que la saison, toggle). Barre recherche/dub/vues cachée hors
  panneau épisodes.
- Supprimé : `FilmsPicker` (dead) + `OpEdPicker.tsx` (remplacé). Nouveaux panneaux inline :
  [FilmsPanel.tsx](components/anime/v2/FilmsPanel.tsx), [OpEdPanel.tsx](components/anime/v2/OpEdPanel.tsx)
  (hook `useOpEdThemes` extrait → le bouton affiche le compteur, le panneau rend sans refetch).
  Rendu **façon épisodes** (rows cover/titre/meta ; OP-ED groupé par saison, clic = modal clip NC).

### 2 — différencier vrais films vs **compilations d'arc** (section séparée)
- **Signal vérifié sur données brutes AniList** (One Piece id 21) : `SIDE_STORY`=vrai film
  standalone (15), `SUMMARY`/`COMPILATION`=recap d'un arc (2 : Alabasta 2007, Chopper 2008 —
  pile les 2 du SS user). C'est **le `relationType`** qui tranche, rien d'autre.
- `resolveSeason.ts` : `FilmVariant.kind` = `"movie" | "compilation"`. `findBonusFilms`→`movie`,
  `findMultiSeasonDigestFilms`→`compilation`, nouveau **`findCompilationFilms`** (tout recap
  MOVIE d'arc, dédup vs films déjà classés — attrape les recaps mono-arc que le digest multi-
  saison ratait). `resolveFranchiseBonusFilms` concatène + trie films avant compils.
- Cache **bumpé `bonusFilms:v3→v4`** (shape changée : `kind` + compils incluses) → évince l'ancien.
- UX : `FilmsPanel` rend 2 sections **Films** / **Compilations** (intitulé gardé, tag `RÉSUMÉ`).
  i18n en/fr (`anime.compilations`, `compilationsHint`, `compilationTag`).
- **Piège évité** : les 2 SUMMARY apparaissent AUSSI en dual-format de la saison (dropdown saison
  « Films ») ET dans Compilations — **volontaire** (mêmes films, 2 accès légitimes), pas un doublon-bug.
- Type-check + ESLint propres (hors Prisma préexistant). Mobile OK (composant `Episodes` partagé).

---

## 2026-07-02 — Dropdown OP/ED (clips AnimeThemes) + fix détecteur multi-lecteur [commit ceeffe5]

Deux chantiers **indépendants** demandés dans le même prompt.

### Partie 1 — nouveau dropdown OP/ED sur la page info (joue les clips NC AnimeThemes)
- Demande : à côté du dropdown Film, un 3e dropdown **au rendu identique** au dropdown Saison,
  mais listant openings/endings — compteur OP/ED + liste, **groupé PAR SAISON** (« Saison → OP/ED,
  Saison → OP/ED »). Clic = joue le clip.
- **Source tranchée (question au user)** : clip **NC AnimeThemes** (`v.animethemes.moe/*.webm`),
  PAS un saut intra-épisode via timecodes. C'est donc distinct du détecteur de skip (offline).
- [lib/animethemes/themes.ts](lib/animethemes/themes.ts) : client **runtime** (jumeau JS du
  client python offline `tools/opening-detector/oped/animethemes.py`). id→slug (`/resource`)→
  themes (`/anime/{slug}`), garde la meilleure vidéo par thème (NC puis résolution).
- [pages/api/v2/themes/[id].ts](pages/api/v2/themes/[id].ts) : `GET /api/v2/themes/{anilistId}?malId=` ,
  cache long (métadonnée statique), **fail-soft** (jamais de 500 sur la page info).
- [components/anime/v2/OpEdPicker.tsx](components/anime/v2/OpEdPicker.tsx) : le picker (chrome
  copié 1:1 sur `SeasonPicker` de `Episodes.tsx`) + modal `<video>` NC. Fetch des thèmes **par
  saison** (chaque `SeasonEntry` a `id`/`idMal`), s'auto-cache si loading ou 0 thème.
- Câblé dans [Episodes.tsx](components/anime/v2/Episodes.tsx) après saison+films → couvre
  **desktop ET mobile** (composant partagé, `InfoPageMobile` réutilise `Episodes`). i18n en/fr.
- **Vérifié live** : MAL 16498 → slug `shingeki_no_kyojin` → OP1/OP2/ED1/ED2 + vidéos NC 1080p.

### Partie 2 — détecteur de skip robuste aux durées vidéo différentes selon le lecteur
- Demande : « faire l'opération sur plusieurs lecteurs car en fonction du lecteur la durée
  vidéo n'est pas la même ». Tranché : **pipeline offline** `tools/opening-detector` (pas runtime).
- **Le cœur du problème** : même épisode, hosts différents = encodes différents = **durée totale
  différente** (cold-open trimmé, ad-cards, padding). Un timecode détecté sur host A est faux sur
  host B — **pire pour l'ED** qui est ancré depuis la fin (`-sseof`) : un delta de durée décale
  tout le start absolu.
- **Décision clé** : réconcilier l'ED sur **secondes-depuis-la-fin** (`duration - start`),
  quantité **indépendante de la durée**. L'OP se réconcilie sur le start absolu.
  [oped/multi_host.py](tools/opening-detector/oped/multi_host.py) : détecte par host (durée
  propre à chacun) puis consensus (médiane, drop outliers >±4s, pondéré par votes). Émet
  `from_end_start/end`, `canonical_duration`, `hosts_agree/total`, `spread`.
- `resolve_episodes_multi()` ([adapter_aniscroll.py](tools/opening-detector/oped/adapter_aniscroll.py))
  résout l'épisode sur CHAQUE host (sibnet,embed4me,lpayer,sendvid,uqload), groupé par ep.
- `batch_detect.py --multi-host` : branche **opt-in** (coûte N hosts/ep) émettant les champs robustes.
  `probe_multihost.py` + section README.
- **Testé unitairement (synthétique)** : 3 hosts 1420/1440/1435s → **ED from_end=90.0s spread=0.0**
  (immunité durée prouvée) ; OP outlier +40s **correctement rejeté** (agree=3/4).

### Piège / restant
- **Piège here-string PowerShell** : `@'…'@` a collé un `@` parasite sur le sujet du commit (2×) →
  amend via `git commit -F fichier` (heredoc bash) pour un sujet propre avant push.
- **TODO couplé** : l'importeur JSONL→DB doit **propager** `from_end_*`/`canonical_duration` en mode
  multi-host ; et `SkipOverlay` devra **re-dériver l'ED** depuis `from_end` vs la durée réelle du
  `<video>` actif (elle la connaît déjà) pour boucler la robustesse au runtime.
- Type-check + ESLint propres (hors erreurs Prisma préexistantes = `npx prisma generate`).

---

## 2026-07-01 (suite 2) — Diag résolution vidéo + fix panels fusionnés + films bonus SIDE_STORY

Question de départ : « faut-il une API anime-sama externe (type TMCooper/AnimeSamaApi) pour
fixer les mauvaises vidéos/saisons ? » → **Non.** On a déjà mieux (scraping via CF Worker,
extraction m3u8, `player_map` vérifié). Une API externe se prend un 403 Cloudflare et fait
perdre l'infra. Les erreurs sont dans le **mapping** (ID AniList → slug/saison/offset), pas
dans le scraping.

### Diagnostic (audit borné)
- `tools/audit-players.mjs --min-popularity=20000 --rate=40` sur dev (2395 titres).
  **Le mapping marche bien** : ~1% de `wrong-season` réels sur animesama. Le gros des
  « flagged » = `missing-player` (absence, pas mauvais contenu) — **voiranime quasi mort**
  (~5-10% résolus), animesama VF a bcp de trous.
- **Piège** : `flagged=98%` trompeur ; c'est le breakdown par TYPE qui compte
  (`wrong-season` vs `missing-player`), pas le compteur brut.

### Fix 1 — panels fusionnés (Gintama & co) [commit 0074778]
- Cause : `resolveMergedOffset` ([pages/api/v2/source/index.js](pages/api/v2/source/index.js))
  n'offsettait QUE si `somme(prequels)+ownEps == panelLen` (panel se **terminant** à la saison).
  Les long-runners (Gintama 365ep = S1..S4 concaténés) ont un panel **plus long** → test échoue
  → S2 servait l'ep 1 de S1.
- Fix : ancrer sur `fullChain`, accepter que le panel **continue** au-delà de la saison tant que
  `fullChain+ownEps <= panelLen`. Gardes conservées (tokyo-ghoul-re reste refusé).
  **Ne corrige PAS DBZ Kai** (chaîne PREQUEL AniList cassée : seul prequel = SPECIAL 1ép) →
  override nécessaire.

### Fix 2 — films bonus SIDE_STORY vs saisons [commit fababa4]
- Cause : tout MOVIE de franchise comptait comme saison sauf compilation re-cut. Un film
  side-story (HxH: Phantom Rouge) passait en « Saison 2 ».
- **Signal directeur = `relationType`** : `SEQUEL`→vraie saison (Reze S2, inchangé) ·
  `SIDE_STORY`→film bonus (Phantom Rouge, exclu) · `COMPILATION/ALTERNATIVE/PARENT`→dual-format
  re-cut (Mugen Train, inchangé).
- `findBonusFilms()` collecte les SIDE_STORY→MOVIE ; ids exclus de `resolveFranchiseSeasons`
  **et** `numberByChronology` (badge « ·S2 » ne peut plus diverger). `resolveBonusFilms()`
  (cache Redis `bonusFilms:v1:`) → SSR → InfoPage/Mobile → Tabs → Episodes → nouveau
  **`FilmsPicker`** (2e dropdown, caché si pas de film bonus).
- **Piège évité** : Reze n'est JAMAIS SIDE_STORY (vérifié) → pas de faux-exclu. Pire cas
  résiduel = film-suite rare dans le dropdown Films au lieu d'une saison (dégradation douce).

### Restant
- DBZ Kai (chaîne cassée) → `season_override` manuel.
- Mauvais slugs (Tokyo Ghoul √A → tokyo-24-ku) → bug `findAnimeSamaSlug`.
- voiranime quasi mort → à creuser.

### Env / piège
- **Redis/Upstash injoignable en DNS localement** (`ENOTFOUND ...upstash.io`) → walk AniList
  non-caché → endpoint inspect **inutilisable en dev local** (timeout). Validé par simulation +
  push sur dev, pas end-to-end local.

---

## 2026-07-01 (suite) — Saisons : unification liste/label, franchise canonique, films numérotés, anime « sans saison »

Suite aux captures : 3 régressions post-livraison corrigées + gestion des animes sans vraie saison.

### Décisions
- **Cause racine** : deux constructions de franchise divergentes — le moteur `resolveSeason.ts`
  (`buildFranchise` + Fribb, alimentait `seasonInfo`/le label) et le walk legacy
  `resolveSeasonListUncached` (sans Fribb, alimentait le **sélecteur** et la **carte**). D'où
  label vs sélecteur incohérents. **Fix = unifier le sélecteur sur le moteur.**
- **Nouvelle fonction** `resolveFranchiseSeasons(startId)` ([lib/anilist/resolveSeason.ts](lib/anilist/resolveSeason.ts))
  produit la liste `SeasonEntry[]` canonique. `resolveSeasonList` la consomme (fallback legacy
  si exception). Bump `seasonList:v6→v7`.
- **Canonicité (P3, contenu manquant)** : `buildFranchise` **rebase sur la racine** (remonte tous
  les PREQUEL puis descend en SEQUEL). Résultat : la liste est identique quelle que soit la page.
  Vérifié : SNK depuis S1 (16498) et S3 (99147) → **même liste de 6 entrées**.
- **Restriction TMDB (P2, remakes)** : quand Fribb est cohérent, `buildFranchise` retire les
  nœuds du walk dont `tmdb.tv` diffère du start → un remake sort de la timeline de l'original.
  ⚠️ Fribb inactif en local (pas de Turso) — mais le **rebasage canonique corrige déjà** le cas
  transverse : page film Zeta 1967 montre désormais la vraie timeline UC (1979→1985→1986→…) SANS
  Origin 2019 (avant : [1979 S1, Origin 2019 S2], inversion). Fribb en prod affinera la séparation.
- **Films numérotés (P1)** : `findFilmVariants` (déplacé dans resolveSeason.ts pour éviter un cycle
  d'import) dédoublonne par id + numérote (`index` 1-based, trié par année) → « Film 1/2/3 ».
  Vérifié : Zeta a bien Film 1/2/3 (A New Translation I/II/III).
- **UX sous-section groupée** ([components/anime/v2/Episodes.tsx](components/anime/v2/Episodes.tsx))
  : une saison avec films rend un en-tête de saison non répété + sous-lignes indentées « Épisodes »
  / « Film N ». i18n `formatFilmNumbered` (« Film {{n}} »).
- **Anime « sans saison »** (Gundam Origin, films/OVA isolés) : détecté par `seasonList.length <= 1`.
  Label du sélecteur = **titre de l'anime** (pas « Season 1 » trompeur) ; badge « · S1 » du bouton
  REGARDER supprimé quand `seasonInfo.total <= 1` ([components/anime/v2/Hero.tsx](components/anime/v2/Hero.tsx)).

### Leçons / pièges
- **Ne PAS conclure trop vite d'une capture** : « Gundam cassé (S6) » = en réalité du **cache Redis
  prod obsolète**. Vérifié en local (sans cache) : Origin=1 entrée, 1979=S1→S2→S3, tous corrects.
  Le seul vrai bug était sur les pages transverses (film 1967). ⇒ purger `seasonChain:*`/`seasonList:*`
  en prod après déploiement.
- **Le garde-fou d'année seul ne suffit pas pour les remakes** : 1979→Origin(2019) en SEQUEL passe
  (une suite peut être plus récente). C'est la **canonicité + Fribb** qui règle ça, pas le seuil d'année.
- Cycle d'import évité : `findFilmVariants` vit dans resolveSeason.ts, seasonChain l'importe (pas l'inverse).
- **À déployer en prod** : purger le cache Redis saisons + peupler Fribb (`node tools/refresh-fribb.mjs`
  avec Turso) pour activer la restriction TMDB fine.

## 2026-07-01 — Mapping des saisons : moteur multi-signaux + carte des relations + dual-format

Refonte de la numérotation des saisons pour corriger l'ordre faux (Gundam : le remake *The Origin* 2019 s'affichait comme S1 en chaînant l'original 1979 en S2 ; SNK S1 diffusait des épisodes de la S2), + ajout d'une carte des relations et du dual-format épisodes/film.

### Décisions
- **Aucune source n'est fiable seule** (mesuré sur les vraies données) : Fribb se trompe (Bungo Stray Dogs : `season.tmdb` = 1,1,2,3,3 → collisions, TMDB fusionne des saisons), AniList mislabellise les relations (le Gundam 1979 est tagué `SEQUEL` du remake 2019), les titres ne sont pas toujours numérotés. → **moteur multi-signaux arbitré par les DATES** ([lib/anilist/resolveSeason.ts](lib/anilist/resolveSeason.ts)) : cascade override manuel → Fribb validé → numéro du titre → compteur chronologique ; l'**année de diffusion est l'arbitre d'ordre** (un numéro final ne peut jamais violer l'ordre des années).
- **Garde-fous partagés** dans [lib/anilist/seasonDetection.ts](lib/anilist/seasonDetection.ts) (réexportés depuis [components/anime/v2/helpers.ts](components/anime/v2/helpers.ts) pour éviter un cycle d'import) : `edgeYearMonotonic` (rejette un `SEQUEL` vers une année antérieure / `PREQUEL` vers une année postérieure), `isChainableRelation` (ne chaîne QUE `PREQUEL`/`SEQUEL` — jamais `ALTERNATIVE`/`PARENT`, ce qui garde original et remake séparés : Gundam original vs Origin, HxH 1999 vs 2011 = deux « Saison 1 »), `isRecapTitle` (un recap ne compte jamais comme une saison).
- **Fribb = un signal validé, pas autoritaire** : [lib/fribb/fribbMap.ts](lib/fribb/fribbMap.ts) ingère `anime-list-mini.json` (5,8 Mo) dans la table `fribb_map` ; `isFribbGroupConsistent()` rejette un groupe avec collision de `season.tmdb`, fusion (moins de saisons TMDB que d'entrées AniList) ou `tmdb.tv` divergent. Refresh via [tools/refresh-fribb.mjs](tools/refresh-fribb.mjs) (ETag/304, hebdo). Table `season_override` = dernier mot manuel.
- **Streaming** : `detectSeasonNumber` ([pages/api/v2/source/index.js](pages/api/v2/source/index.js)) passe par le moteur → le sélecteur de panneau anime-sama utilise le même numéro que la fiche (corrige le mauvais épisode SNK). Offsets `computeSeasonSizes`/`resolveMergedOffset` durcis (exclusion des recaps, plage de tolérance élargie).
- **Carte des relations** : [components/anime/v2/RelationsGraph.tsx](components/anime/v2/RelationsGraph.tsx), overlay pannable/zoomable maison (pas de lib graphe), réutilise `relations`+`seasonList` (aucune requête en plus). Bouton sur la section Relations (desktop + mobile), i18n en/fr.
- **Dual-format** : `SeasonEntry.variants` apparie le film de compilation à sa saison via les relations AniList `COMPILATION`/`ALTERNATIVE`/`PARENT` de format MOVIE (pas via Fribb, dont l'appariement film↔saison n'est pas 1:1). Le sélecteur d'épisodes affiche « · Épisodes » + « · Film » ; choisir le film charge son id AniList MOVIE, déjà géré par le chemin `isMovie`/`filmSeason` existant.

### Leçons / pièges
- **`getServerSideProps` ne sérialise pas `undefined`** : `findFilmVariants()` renvoyait `undefined` quand pas de film → erreur 500 « Error serializing `.seasonList[0].variants` ». Corrigé en renvoyant `null` (et type `variants?: […] | null`).
- **Ne pas surinterpréter une capture d'écran** : le champ Fribb `season=12` de BSD n'était PAS un numéro de saison mais l'artefact d'une entrée sur une fiche TMDB divergente ; une capture TMDB (« 1 saison de 60 ép ») m'avait fait croire à tort à un regroupement total. Toujours vérifier les données brutes.
- **Invalidation `player_map`** : colonne `algo_version` + constante `SEASON_ALGO_VERSION=2` → les lignes `heuristic` héritées (calculées avec l'ancienne logique) sont ignorées à la lecture et recalculées. Migration défensive `ALTER TABLE ADD COLUMN` idempotente pour les DB existantes.
- **Cycle d'import évité** : `seasonDetection.ts` réexporte les garde-fous depuis `helpers.ts` (source pure), pas l'inverse.
- **Vérifié en dev** : Gundam 108039 → `{number:1,total:1}` (S1 autonome) ; Gundam 80 → S1 + suites 2/3 ; SNK 16498 → S1/total:4 ; HxH 136 → S1 autonome ; Demon Slayer 101922 → une saison porte `variants:[{id:112151,MOVIE,"…Mugen Train"}]`. Type-check propre (hors erreurs Prisma préexistantes = client non généré en local). `npm install` échoue sur le build natif `@tensorflow/tfjs-node` (outils C++ absents) → utiliser `npm install --ignore-scripts` en local.
- **Fribb pas actif sans Turso** : en local sans DB, le moteur retombe sur le garde-fou d'année du walker — ce qui suffit déjà à corriger Gundam. Pour activer Fribb en prod : lancer `node tools/refresh-fribb.mjs` avec les variables Turso, puis le planifier.

---

## 01/09/2026 — Le profil : un voile de trop, et une grille qui bougeait par bonds

### `.as-page-under` supprimee

Deux couches faisaient le meme travail au-dessus du papier peint. La plaque
porte deja `.as-page-scrim`, degrade calibre pour ca : 0,72 sous la navbar
transparente, **0,28 dans tout le corps**, 0,6 au pied. Par-dessus,
`.as-page-under` posait un aplat de `rgba(12,13,16,0.9)` sur tout le contenu du
profil. 0,28 puis 0,9, cela fait ~0,93 de noir plat entre l'illustration et
l'oeil : sous le hero, le papier peint n'existait plus.

La regle qui autorise un scrim aussi leger est ecrite juste au-dessus de lui —
tout ce qui doit rester lisible sur une image quelconque porte SON PROPRE
contraste : le pseudo une ombre, les cartes `.as-stat-card`, les puces un flou.
Un second drap sur toute la page est ce qu'on ajoute quand cette regle n'est pas
suivie ; il ne repare aucune carte, il cache l'illustration. Le commentaire qui
remplace la regle dans `globals.css` dit pourquoi elle ne doit pas revenir.

Quatre emplois retires (`profile/[user].tsx` et `LocalProfile.tsx`, contenu et
pied de page). Le `relative z-10` reste : il repond a une autre question, celle
de l'empilement au-dessus de la plaque fixe en z-0.

### La grille de widgets suit enfin le curseur

Le deplacement suivait deja la main au pixel (`offset`), mais le
**redimensionnement, non** : `onMove` n'ecrivait que la taille arrondie. Le bloc
avancait donc d'une colonne d'un coup, et comme il portait la transition de
200 ms des blocs au repos, chaque bond arrivait avec 200 ms de retard. C'est ce
que « il manque une animation » designait : il y en avait une, elle etait
posee sur le mauvais bloc.

Le partage est desormais celui de react-grid-layout :

- le bloc tenu ne porte **aucune** transition et affiche sa taille libre, non
  arrondie (`livePixels`, calculee depuis le rectangle de DEPART — partir de la
  disposition courante le ferait rebondir a chaque franchissement de case) ;
- les autres gardent les 200 ms `ease-in-out` et se referment autour de lui ;
- le fantome existe maintenant aussi pour le redimensionnement, et glisse
  (`transition-[left,top,width,height] duration-100`) au lieu d'apparaitre ;
- au relachement, `drag` repasse a null : le bloc recupere sa transition dans le
  meme rendu et se pose sur la case en 200 ms, sans une ligne de plus.

`dragId` devient `drag = {id, mode, x, y, w, h}` : le rendu a besoin du
rectangle de depart, et un ref lu pendant le rendu ne redeclenche rien.

### Suite : la couture, et la Roulette du soir

`.as-page-seam` part avec le voile. Elle fondait sur 140 px vers
`rgba(12,13,16,0.9)` pour rejoindre `.as-page-under` ; celui-ci n'existant plus,
elle fondait vers une couleur que plus rien ne peignait et ne faisait que
tracer une bande sombre en travers du papier peint — a l'endroit precis ou le
papier peint est cense continuer. `.as-page-scrim` est desormais la SEULE couche
au-dessus de l'illustration.

Le bloc `roulette` (« Roulette du soir ») est retire du catalogue : l'entree
dans `BLOCKS`, `RouletteBlock`, `plannedPool` — qui n'avait qu'elle pour
appelant — le cas dans `ProfileOverview`, et les deux traductions. Les
dispositions deja enregistrees qui le contiennent ne cassent pas :
`sanitizeLayout(stored, isKnownBlock)` jette les identifiants inconnus et
`compact` referme le trou.

### Les widgets du profil : trois gestes au lieu de sept boutons

En mode reorganisation, chaque bloc portait dans son en-tete deux fleches
monter/descendre, un selecteur de quatre tailles types (S M L XL) et une croix.
Sept commandes serrees dans une barre, sur une carte qui fait parfois une seule
colonne de large — et **toutes en double d'un geste qui existait deja** : les
fleches refaisaient le glisser-deposer, les tailles refaisaient la poignee du
coin bas-droit.

Il ne reste que les gestes. Le moins qui les remplace est repris des cartes du
graphe des relations (`gStyles.nodeClose`) : pas de cadre, pas de fond, glisse
dans le coin haut-droit, `M200-440v-80h560v80H200Z`. Le raisonnement y est deja
ecrit — une croix cerclee poserait une seconde pastille sur une carte qui en
porte deja une (ici la couleur du bloc) et se lirait comme un element du bloc
plutot que comme une commande.

Il est place **a cote** de l'en-tete et non dedans : l'en-tete EST la poignee de
deplacement, un bouton pose dessus devrait arreter la propagation du
`pointerdown` pour ne pas demarrer un glissement. L'en-tete gagne un `pr-6` en
edition, sinon un titre long passe sous le moins.

Retires avec eux, faute d'appelant : `IconButton`, `move()`, et dans
`lib/profile/grid.ts` les exports `SIZES`, `reflow` et `readingOrder` — ces deux
dernieres n'existaient que pour les fleches, qui raisonnaient en ordre de
lecture et pas en coordonnees. Cote traductions, `moveUp`, `moveDown` et le
groupe `size`, et le `hint` ne promet plus « ou choisis une taille type ».

### La carte entiere devient la poignee

`react-grid-layout` sans `draggableHandle` : on attrape un bloc la ou on le
voit. Le `pointerdown` passe de l'`<header>` a la `<section>`, et ce qui doit y
echapper arrete la propagation — le coin de redimensionnement (deja, dans
`startDrag`) et le moins — soit exactement le role du `draggableCancel` de la
bibliotheque.

Une chose que le depot n'a pas a resoudre et nous si : **les blocs sont pleins
de liens**. Une jaquette, un titre, un bouton « reprendre ». Des lors que la
carte entiere se glisse, chaque glissement part de l'un d'eux et finit en
navigation. En edition le corps devient donc inerte
(`[&_*]:pointer-events-none` + `select-none`) : reorganiser, c'est ranger, pas
parcourir. Le contenu reste visible, il ne repond plus ; le moins et le coin
sont ailleurs dans la carte et gardent le leur.

`touchAction: none` passe sur la section, sinon un glissement au doigt fait
defiler la page.

## 01/09/2026 — La disposition du profil appartient au profil, pas au lecteur

« En n'etant pas proprietaire je dois voir la meme chose que lui. » On ne le
voyait pas, et pour une raison qui n'etait pas un bug mais un mauvais
emplacement.

`aniscroll:profileLayout` etait une cle **locale**, sauvegardee avec la
categorie `prefs` — c'est-a-dire sur le compte de **celui qui regarde**. Un
visiteur n'avait donc, au mieux, que sa propre disposition sous la main, et
`ProfileOverview` s'en protegeait en lui servant la grille par defaut
(`isOwner && stored.layout ? … : defaultLayout(…)`). Consequence : ce qu'un
proprietaire rangeait, personne d'autre ne le voyait jamais — et deux
proprietaires partageant un navigateur se marchaient dessus.

Elle devient une colonne `profile_layout` de `users`, a cote de
`profile_banner`, publique pour exactement la meme raison : c'est ainsi que le
profil se presente aux autres. Lue au rendu serveur dans `[user].tsx`, nettoyee
la (`sanitizeLayout`) pour que la premiere peinture soit deja la bonne, et
passee a `ProfileOverview` en `accountLayout` — la meme valeur pour tout le
monde.

**Ce qui n'est PAS aligne, et pourquoi.** Les blocs `source: "device"` —
reprendre la lecture, vu recemment — lisent la progression de l'appareil qui
affiche la page. Servis a un visiteur, ils montreraient **sa** lecture a lui
sous le nom d'un autre. Rien ne peut les remplacer par la donnee du profil : elle
n'existe pas cote serveur. `visibleTo` les retire donc toujours pour un
visiteur. Tout le reste — favoris, statuts, notes, genres, formats, studios,
saison, personnages — est desormais identique des deux cotes, a la case pres.

Details qui comptent :

- **Ecriture differee de 500 ms.** `commit` est appele a chaque mouvement du
  pointeur ; une requete par pixel n'a aucun sens. Le dernier etat gagne, ce qui
  est la semantique voulue.
- **Reprise des dispositions existantes.** Celles rangees avant ce changement
  sont dans le localStorage de leur auteur et nulle part sur son compte. Au
  premier chargement en proprietaire, si le compte n'a rien, la disposition de
  l'appareil est adoptee et poussee — une fois. Sans ca, tout le monde
  retrouvait la grille par defaut le jour du deploiement.
- **`PUT /api/v2/account/profile-layout`** nettoie ce qui entre au lieu de se
  contenter de le valider : la charge vient d'un navigateur, donc elle n'est
  jamais de confiance, et celle-ci sera **relue par d'autres que son auteur**.
- `lib/prefs/profileLayout.ts` reste pour le seul cas sans compte : le profil
  local d'un invite.

### Rattrapage : la grille etait deja sur le serveur

Premier constat apres deploiement : un visiteur voyait toujours quatre blocs.
Normal — `users.profile_layout` etait vide pour tout le monde, et la reprise
depuis le localStorage ne se declenche que quand le PROPRIETAIRE ouvre son
propre profil. Un profil restait donc sur la grille par defaut pour tous ses
visiteurs jusqu'a ce que son proprietaire repasse.

Sauf que la disposition etait deja lisible cote serveur : `aniscroll:profileLayout`
est une cle locale, donc deja poussee dans la categorie `prefs` du compte par
cloudSync. Le rendu serveur de `[user].tsx` la lit maintenant quand la colonne
est vide (`getAllData(account.id)` → `prefs` → cette cle), et **l'ecrit dans la
colonne au passage** pour que la lecture supplementaire ne se reproduise pas.

Une ecriture declenchee par un GET, ce qui se justifie ici et seulement ici :
elle est idempotente, elle ne fait que deplacer la donnee du proprietaire d'un
endroit a l'autre, et elle s'eteint d'elle-meme des qu'elle a servi.

## 01/09/2026 — Voir l'activite de lecture d'un AUTRE profil

Les blocs « Reprendre la lecture » et « Vu recemment » n'apparaissaient pas sur
le profil de quelqu'un d'autre. Ce n'etait pas de la pudeur : ils lisaient le
localStorage du navigateur qui AFFICHE la page, donc servis a un visiteur ils
auraient montre **sa** lecture a lui sous le nom du proprietaire. `visibleTo`
les masquait pour cette seule raison, et c'etait la bonne reponse tant que la
source etait celle-la.

Elle ne l'est plus. Rien n'a eu besoin d'etre collecte : les deux stores dont
ils dependent sont **deja sauvegardes sur le compte** par cloudSync —
`artplayer_settings` sous la categorie `recent`, `aniscroll:progress` sous
`progress`. Il n'y avait qu'a les deballer, exactement comme
`localListFromCloudPayload` le fait pour la liste.

### Le decoupage

- `lib/profile/history.ts` : la mise en forme sort de `readHistory` dans
  `rowsFromRaw(raw, limit)`. La garde `typeof window` restait la seule chose qui
  empechait ce code de tourner cote serveur ; le reste etait deja isomorphe. Une
  seule mise en forme pour les deux vues du meme historique.
- `lib/profile/activity.ts` (nouveau) : `historyFromCloud`, `progressFromCloud`,
  `decorateRows`, `activityFromCloud`. Le `decorate()` de DeviceBlocks prend
  desormais la table de progression **en parametre** au lieu d'appeler
  `getProgress` — celui-ci lit le localStorage et renvoie donc toujours `null`
  hors navigateur : l'avancement de tout le monde serait reste a zero sans que
  rien n'echoue.
- `lib/watch/progress.ts` : `readProgressMap()` exporte, pour que le chemin
  navigateur passe par le meme `decorateRows` (un `getProgress` par ligne
  reparserait le localStorage a chaque appel).
- `DeviceBlocks` : les deux blocs prennent `rows?: ActivityRow[]`. Fourni → ce
  que le serveur a reconstruit. Absent → le hook local, inchange.

**Le proprietaire chez lui garde sa source locale**, deliberement : elle est
plus fraiche que la derniere synchronisation et elle se met a jour PENDANT qu'il
regarde (`PROGRESS_EVENT`). Lui servir sa propre sauvegarde lui montrerait un
episode de retard sur ce qu'il vient de lancer.

### Le cout, parce que c'est la vraie contrainte

Cette page est en `getServerSideProps` : chaque vue est un MISS, et tout ce
qu'on demande est paye a chaque visite. Deux regles, donc.

**Zero ecriture ajoutee.** `progress` et `recent` sont deja pousses par
cloudSync (`DEBOUNCE_MS = 5000`). On ne recopie surtout PAS l'activite dans une
colonne de `users` comme on l'a fait pour la disposition : ca imposerait une
ecriture a chaque tick de progression.

**Une lecture, jamais deux, et souvent zero.** Les categories sont choisies
AVANT de lire, pas filtrees apres : `list` (jusqu'a 1 Mo) seulement pour un
compte sans AniList, `prefs` seulement tant que `profile_layout` est vide,
`progress`/`recent` seulement si la grille les affiche. La ligne `users` etant
deja en main (`findByTag`), une colonne renseignee donne la disposition sans
rien demander — un profil qui a retire ces deux blocs ne coute pas un octet de
plus qu'avant. Et `getData(userId, kinds)` remplace `getAllData` sur ce chemin.

Au passage, les deux `getAllData` que la page faisait (branche « compte sans
AniList », rattrapage de disposition) fusionnent avec celle-ci : sur ces
chemins-la, le nombre d'appels **baisse**.

### Le garde-fou est aussi le seul moyen de ne rien publier

L'activite n'est calculee que si la disposition contient `resume` ou `recents`.
Ce n'est pas qu'une economie : la disposition etant publique, « je retire le
bloc » doit vraiment retirer la donnee. Sans ce test, elle resterait lisible
dans `__NEXT_DATA__` alors que plus rien ne l'afficherait — il n'y a pas de
reglage de visibilite, retirer le bloc EST le reglage.

### Les textes tutoyaient le lecteur

« Rien en cours sur cet appareil », « il te reste 12 min », « Reprendre » : rien
de tout cela ne vaut sur le profil d'un autre. Cinq cles `*Other` ajoutees, et
`resume.title` devient « Regarde en ce moment » pour un visiteur.

### Verifie

21 assertions sur le decodage (`npx tsx`, script jetable) : tri par date,
renommages, `createdAt` ISO → epoch, pourcentage et minutes restantes, `done`
vrai quand `time === duration` (ce qu'ecrit `markComplete`), duree inconnue,
ligne sans `aniId` numerique jetee, lien de lecture avec et sans provider, et
tous les cas degeneres — payload absent, mauvaise cle, JSON illisible, `"{}"`
qu'ecrit `clearAllProgress`, `"null"`. Plus `tsc --noEmit` et `next lint`.

Le chemin « zero requete » est verifie par lecture et non mesure : le garde-fou
est un `kinds.length ?` sur un tableau construit juste au-dessus.

### La categorie qui ne se synchronisait jamais

Deux profils, deux symptomes, une seule cause. Sur celui de Winou, un visiteur
voyait « Regarde en ce moment : Frieren ep 8, il y a 6 j » pendant que
l'interesse avait Wistoria ep 12 sous les yeux. Sur celui de Lxcyd, le visiteur
voyait « Rien en cours. » et le proprietaire un episode 4 en cours.

`cloudSync` marque une categorie sale sur un evenement, et **il n'en existait
aucun pour `recent`**. La liste des ecouteurs le disait a qui la lisait :
`onList`, `onQueue`, `onProgress`, `onPlayer`, `onPrefs` — pas de `onHistory`.
`recent` n'etait donc pousse que par un `pushAll()` complet : a l'inscription,
ou en repondant « garder cet appareil » a la fenetre de conflit. Entre deux, la
copie du compte etait gelee, pendant que `progress` (qui a son
`aniscroll:progress-tick`) restait a jour — d'ou l'episode vieux de six jours
avec une progression fraiche appliquee dessus.

Le defaut est **anterieur** a ce chantier. Il etait simplement invisible tant
que `artplayer_settings` ne servait qu'a l'appareil qui l'ecrit ; il devient
voyant des lors qu'il nourrit le profil public.

Deux pieces :

- `HISTORY_EVENT` + `touchHistory()` dans `lib/profile/history.ts`, appele apres
  **chaque** ecriture du store : les deux du lecteur, les quatre de
  `recently-watched.js`, les quatre de `content.tsx`, celle de
  `clearAllProgress`. Cette derniere est redondante — son appelant pousse deja
  tout de suite — mais la regle ne souffre pas d'exception, sinon c'est le
  prochain appelant qui oubliera. `cloudSync` ecoute et marque `recent`.
- Un rattrapage pour les comptes deja figes : `mark("recent")` au demarrage
  **si et seulement si** `readRevs().recent === undefined`, c'est-a-dire « cet
  appareil n'a jamais vu de revision pour cette categorie ». La condition
  s'eteint des la premiere poussee reussie (`writeRevs` enregistre la revision
  renvoyee par le POST), donc pas de requete par session ensuite. Et si
  l'historique local est vide, `pushKinds` ne fait aucune requete du tout.

Cout : nul. `mark()` est debounce a 5 s et `pushKinds` envoie toutes les
categories sales dans **une seule** requete — `recent` voyage donc avec
`progress`, qui part de toute facon quand on regarde un episode.

### Les widgets, un par un : bornes de taille, et « reprendre la lecture »

Premiere passe de finition sur la grille du profil, widget par widget.

**Le chrome de la carte.** Le moins qui retire un bloc et le coin qui le
redimensionne etaient dessines chacun a sa maniere : `right-3 top-3` et
`opacity-60` par-dessus `text-white/60` pour l'un (soit un gris deux fois plus
pale), `bottom-0 right-0` + `p-[7px]` pour l'autre. Les deux commandes de la
carte se repondent maintenant en diagonale : meme boite de 28 px, meme retrait
de 7 px, meme `text-white/60`. L'en-tete passe de `pr-6` a `pr-7` pour la
largeur reelle du bouton.

**Les bornes de taille.** Un bloc peut desormais declarer `min` / `max` en
unites de grille (`[w, h]` dans `BLOCKS`, comme `size`). La contrainte vit dans
`lib/profile/grid.ts` — `Bounds`, `clampSize` — et s'applique aux **trois**
endroits ou une taille est decidee : le coin (`resizeItem`), l'apercu qui suit
le curseur (`livePixels`, sinon la carte se laisse tirer puis revient en arriere
au relachement) et `sanitizeLayout`, pour les dispositions ecrites avant
qu'un bloc n'ait un minimum. `WidgetGrid` ne consulte aucun catalogue : il
recoit une fonction `limits`.

La notation retenue est **hauteur × largeur** — « 1×2 » = une ligne, deux
colonnes. `BLOCKS` garde l'ordre `[w, h]` de ses autres champs ; c'est
`blockBounds()` qui traduit.

**`resume`.** Borne a 1×2 minimum, 2×4 maximum : sous deux colonnes la vignette
et le titre ne cohabitent plus, au-dela de deux lignes la carte est un grand
vide autour d'une seule ligne d'historique. Plus rien n'y est en pixels fixes —
la vignette tire sa largeur de la hauteur offerte (16/9, plafonnee a 46 % de la
carte), le titre passe sur **deux** lignes (`line-clamp-2`) au lieu d'etre
tronque, ce qui est le cas courant a la plus petite taille. Un bouton « fiche »
rejoint « reprendre » : il pointe vers `/en/anime/<id>` en dur, pas vers
`animeHref`, qui avec la preference « clic = lecture » renverrait la ou mene
deja tout le reste du bloc. Le triangle de lecture est celui du lecteur
(vidstack, `PlayButton.Play`) — coins arrondis, meme glyphe que celui sur lequel
on retombe en arrivant. Et sa pastille orange disparait de l'en-tete : elle sert
a distinguer des blocs qui se ressemblent, or celui-ci porte deja son
illustration. D'ou `dot: false` dans `BLOCKS` et `color` devenu optionnel dans
`BlockChrome`.

Retouche apres coup, sur retour visuel :

- Le triangle de lecture n'est plus celui de vidstack mais **celui du bouton de
  demarrage d'`UniversalPlayer`** — le meme trace heroicons a coins arrondis,
  `translate(1.8 0)` compris, qui le centre par son centre de gravite et non par
  sa boite. Un seul dessin de lecture dans l'application.
- Les deux boutons sont ceux du **hero d'accueil** (`pages/en/index.tsx`) :
  pilule pleine a gauche, pilule translucide bordee a droite, glyphe « info »
  plein de Material, et le libelle `anime.moreInfoCta` — la cle dediee que
  j'avais ajoutee disparait. Le `outline-none focus-visible:outline-none` en
  vient aussi, et il n'est pas decoratif : c'etait lui, la « bordure bleue
  bizarre » — le contour de focus du navigateur autour de la pilule.
- Les libelles passent en `font-outfit` (la police des titres) au lieu de
  `font-karla`.

Puis, au reglage fin :

- `h-9` sur les **deux** pilules. L'icone du bouton info (16 px) depassait la
  hauteur de ligne du `text-xs` (16 px de line-height, mais des metriques
  differentes en `font-outfit`), donc la seule pilule qui en porte une etait
  plus haute que l'autre. Une hauteur commune + `leading-none` regle la
  question quelle que soit la police, et l'icone descend a 14 px.
- Le libelle ne vient plus de `anime.moreInfoCta` : le hero ecrit ses deux
  boutons en **capitales** (« REGARDER » / « PLUS D'INFOS »), ce qui detonne a
  cote de « Reprendre ». `profile.blocks.resume.info` revient, en casse de
  phrase. Le bouton, lui, reste celui du hero.
- Le titre de l'anime va jusqu'a **trois** lignes (`line-clamp-3`), et le titre
  du widget passe de `text-base` a `text-lg` — pour toute la grille, c'est du
  chrome de carte.

### Un widget etale doit GRANDIR, pas s'etaler autour de son contenu

Constat en 2×4 : une vignette de 160 px et deux petits boutons flottant au
milieu d'une carte large comme la page. « Responsive » ne voulait pas dire
« tient dans toutes les tailles » mais « occupe la taille qu'on lui donne ».

Deux causes, deux corrections :

- Le `max-h-[10rem]` de la vignette. Il la plafonnait a la hauteur d'un bloc
  d'UNE ligne, donc doubler la hauteur du bloc ne changeait rien. Elle prend
  maintenant toute la hauteur offerte (`h-full`, 16/9), bornee en largeur
  seulement (48 %) — en deux lignes, l'image est rognee sur les cotes plutot
  que reduite au centre.
- Les tailles de texte, figees. Elles passent par une **requete de conteneur**
  (`.as-widget { container: widget / size }` dans `styles/globals.css`) : ce
  qui decide est la taille de la CARTE, pas celle de l'ecran — deux cartes de
  tailles differentes coexistent dans la meme fenetre, un `sm:` n'y peut rien.
  Seuils a 300 px de haut (une ligne = 230, deux = 476) et 700 px de large
  (deux colonnes ≈ 590 sur une page de 1200, quatre = la page), chacun bien au
  milieu de son ecart.

Les classes (`as-widget-head`, `-lead`, `-sub`, `-btn`, `-play`) sont posees
dans le chrome et dans le bloc ; les valeurs de base restent en Tailwind, la
requete ne fait que les relever. `container-type: size` exige une taille
definie sur les deux axes : `WidgetGrid` la pose deja en pixels.

**La legende de la reprise : la saison, plus les minutes restantes.**
« Episode 4 · il te reste 23 min » devient « Saison 2 · Episode 4 » quand il y
a une saison, « Episode 4 » sinon. Les cles `line` / `lineOther` /
`lineNoTime` laissent la place a `ep` / `seasonEp`.

La saison se lit **dans le titre**, via `extractSeasonFromTitle`
(`components/anime/v2/helpers.ts`) — une fonction pure, deja ecrite pour ce
besoin. Le numero « officiel » du site vient de `seasonChain`, qui marche par
relations AniList, cache Turso et arbitrage Fribb : un aller-retour serveur par
ligne d'historique, pour une ligne de legende. Et elle rend `null` quand le
titre ne dit rien, donc aucune « Saison 1 » n'est inventee sur un titre qui n'en
parle pas. Le store d'historique ne gardant qu'un titre a plat, on le lui
presente en `romaji` — la cle sous laquelle le lecteur l'ecrit.

### Demon Slayer : la VF voir-anime manquait, et la VOSTFR servait le mauvais arc

Signale : « sur les demon slayer, il manque la vf vidmoly ». En regardant, c'est
pire que manquant.

Mesure sur `/api/v2/source/inspect` (dev), les cinq entrees AniList :

| entree | VF resolue | verdict |
|---|---|---|
| 101922 S1 | `kimetsu-no-yaiba-vf` (26 ep) | juste |
| 129874 Mugen Ressha TV | `kimetsu-no-yaiba-vf` (26 ep) | **saison 1** |
| 142329 Yuukaku-hen | `kimetsu-no-yaiba-vf` (26 ep) | **saison 1** |
| 145139 Katanakaji | `kimetsu-no-yaiba-vf` (26 ep) | **saison 1** |
| 166240 Hashira Geiko | rien (recherche non concluante) | absent |

La VOSTFR n'allait pas mieux : 142329 pointait sur `kimetsu-no-yaiba-yuukaku-hen`
sans decalage, or cette page est FUSIONNEE (18 ep = Mugen Ressha 7 + Yuukaku 11) —
demander l'episode 1 de Yuukaku-hen servait l'episode 1 de Mugen Ressha. Et 145139
avait herite du meme slug, c'est-a-dire d'un autre arc.

**La cause.** voir-anime ne numerote pas comme AniList. Leur « Kimetsu no Yaiba 2 »
= nos saisons 2 ET 3 sur une page ; leur 3 = notre 4 ; leur 4 = notre 5. Aucun
schema de slug ne peut rattraper ca, et deux garde-fous aggravaient le tableau :

- le **garde de coherence de saison** compare le numero encode dans le slug a
  celui du resolveur. Pour cette franchise, toute correspondance JUSTE est une
  contradiction : il jetait la bonne ligne et reresolvait a chaque requete ;
- le **repli sur le slug nu** : faute de forme numerotee atteignable (le titre
  AniList porte « Entertainment District Arc » et non un numero), le dernier
  candidat probe est la base nue — `kimetsu-no-yaiba-vf`, la saison 1. Elle
  existe, donc elle gagne. Le commentaire du code prevoyait le risque
  (« accepting it would serve S1 ») sans le fermer.

**La reparation.** Trois pieces, toutes du cote « une ligne verifiee est la
verite » :

1. Le garde de coherence ne s'applique plus a une ligne `verified`.
   `lib/db/playerMap.ts` dit deja qu'une telle ligne est honoree quelle que soit
   la version de l'algorithme, et c'est le seul niveau qui puisse savoir qu'un
   fournisseur fusionne des saisons. Le garde reste entier sur `heuristic`,
   qui est ce que l'empoisonnement SNK ecrivait.
2. Le chemin voir-anime lit enfin `ep_offset`. Le champ existait et n'etait
   consomme que par anime-sama ; `voiranimeChainOffset` ne recolle que des
   PARTIES d'une meme saison (meme titre a « Part N » pres) et rend 0 devant
   une page qui fusionne deux saisons de noms differents.
3. `tools/player-map/set-voiranime-map.mjs` — poser une correspondance a la
   main, avec son decalage. Il **controle avant d'ecrire** : la page existe et
   porte bien les `episodes` de l'entree AniList a partir de `offset + 1`,
   sinon il refuse. Une ligne `verified` court-circuite desormais le garde :
   elle doit etre meritee, pas ecrite de confiance.

Dix lignes posees (5 entrees x 2 langues), toutes controlees.

**Reste ouvert** — le repli sur le slug nu peut servir la saison 1 sous
n'importe quelle saison ulterieure, pour toute franchise dont le titre porte un
sous-titre plutot qu'un numero. Demon Slayer est repare par la table ; la
famille ne l'est pas. Un controle du nombre d'episodes avant d'accepter une base
nue en saison >= 2 fermerait la classe, mais touche la resolution de tout le
catalogue et demande sa propre campagne de mesure.

Cle de cache `src:` v13 → v14 dans la foulee, pour la raison deja invoquee en
v12 et v13 : un resolveur qui atteint des pages qu'il ne pouvait pas atteindre
ne doit pas etre lu a travers les absences — ni les URL de la mauvaise saison —
enregistrees par celui qui ne le pouvait pas. Sans le bump, les six heures
d'absence se reecrivent a chaque sonde.

**Verification apres deploiement** (`/api/v2/source`, parametre de cassage de
cache — `inspect` ne lit PAS `player_map`, il reresout de zero, donc il ne
prouve rien ici). Les cinq saisons rendent maintenant cinq embeds DISTINCTS en
VF, la ou trois partageaient la page de la saison 1. Le decalage est verifie a
la source : l'episode 1 de Yuukaku-hen rend `8zna9ciy9u8b`, qui est bien
l'embed de `kimetsu-no-yaiba-2-08-vf`, et l'episode 1 de Mugen Ressha-hen rend
`o2xzifluthxw`, celui de `…-01-vf`.

**La saison ne se lit pas dans le titre — correction du jour meme.** La
premiere version tirait le numero de `extractSeasonFromTitle` seul, en
argumentant qu'un aller-retour serveur par ligne d'historique etait cher pour
une ligne de legende. Le contre-exemple etait sous le nez : « Kimetsu no Yaiba:
Yuukaku-hen » ne porte aucun numero, et la fiche affichait « Season 3 » a deux
centimetres du widget qui n'affichait rien. Beaucoup de franchises nomment leurs
saisons par leur arc — le titre est le cas facile, pas le cas general.

Le repli est `/api/v2/seasons/[id]`, deja en place pour le selecteur de saison
du lecteur : cache d'edge d'une journee, aucune commande Upstash, et surtout
**la meme source que le « · S3 » de la fiche**. C'est ce dernier point qui
decide : deux comptages differents du meme anime sur deux ecrans du site
seraient pires que pas de numero du tout. Le titre reste essaye en premier
(pur et gratuit), le reseau ne sert que quand il ne dit rien.

Et comme la fiche (`Hero.tsx`), le numero ne s'affiche que si la franchise
compte PLUSIEURS saisons : « Saison 1 » sur une oeuvre unique n'apprend rien.

**Le chip restait masque : `src:` ne suffisait pas.** Apres le correctif
voir-anime, `/api/v2/source` rendait bien un embed pour les saisons 2+ de Demon
Slayer, et le selecteur n'affichait toujours pas Voir-Anime Vidmoly. Ce n'est
pas le resolveur qui parlait mais l'INSTANTANE : `/api/v2/availability` garde
six heures le verdict de chaque serveur pour un couple (anime, episode), et le
selecteur le lit avant de sonder — donc le fan-out ne repart meme pas. Un
instantane ecrit par un resolveur qui n'atteignait pas ces pages continue de
dire « absent » sur un build qui les sert.

Le fichier le documente lui-meme (« Bump this whenever source RESOLUTION
changes, not just when this file does », precedents d'aout 2026), et je l'avais
manque en ne bumpant que `sourceCacheKey`. Ces deux caches se bumpent
ENSEMBLE : `src:` v14, `avail:` v5. Le cout est borne — seuls les episodes
reellement ouverts repaient un fan-out, une fois.

## 2026-09-22 — Recherche plus rapide (e585cd7f)
- Page `/en/search` : une recherche TAPEE va d'AniList au navigateur directement
  (`advanceSearchVars` extrait, sans import serveur). Avant, elle passait par
  `/api/v2/anilist-search` -> `anilistFetch`, limiteur partage de tout le site
  (28 req/min) : jusqu'a 5 s de file + 5 s d'appel, et une invocation par frappe.
  Sans texte : toujours la route API (cachee au bord), qui sert aussi de repli.
- Palette Ctrl+S : AniList et FTS Turso affiches chacun des qu'ils repondent
  (avant : `Promise.all`, donc le plus lent), debounce 300 ms.
- Garde de sequence : une reponse perimee n'ecrase plus la recherche courante.

## 2026-10-13 — Studio : dock regroupé en onglets

- « Bannière animée » et « Clip d'anime » retirés du dock (aucune source en vue) ; `normalizeDressing` ne les accepte plus.
- Le dock regroupe les fonds (`DOCK_GROUPS`) : Couleur · Image (onglets Image / Bannière) · Vidéo (onglets Vidéo / Intro-Outro) · Import perso. Changer d'onglet Image↔Bannière garde la recherche et l'animé choisi.

- Menu Image/Bannière en **accordéon** (choix n°3 de l'artefact « Menu Image ») : la liste reste à l'écran, l'animé ouvert déplie sa galerie sous sa ligne (6 images puis « Voir les N images »), facettes Wallhaven en puces ; un seul ouvert à la fois (`artRoot` garde la ligne quand le sélecteur de saison change `pick`).

- Accordéon : ouvrir un autre animé montrait les images du PRÉCÉDENT puis les échangeait. useFanarts / useTmdbArtworks / useWallhaven rangent maintenant leur réponse avec l'id de l'anime et ne rendent jamais celle d'un autre ; le studio lit `art` dans son cache par `pick`. Cases grises tant que la galerie du profil et fanart.tv ne sont pas arrivés (plus de planche qui se réordonne). `loading` pouvait rester vrai pour de bon après une requête interrompue (corrigé).

- Accordéon : ouvrir un animé repliait celui d'avant ; s'il était au-dessus, la colonne « remontait » et la ligne cliquée sortait de vue. Ancre `data-anchor` notée au clic et défilement recalé avant peinture (`useBeforePaint`) : la ligne / l'en-tête reste au pixel près sous le pointeur (vérifié : 252 px avant, après ouverture, après chargement, après repli).

## 2026-10-14 — Studio : chercher un animé hors de sa liste

- Image / Bannière : dès 3 lettres, la recherche interroge aussi AniList DEPUIS LE NAVIGATEUR (`STUDIO_SEARCH`, 12 résultats, debounce 350 ms, sans fonction Vercel ni limiteur partagé). Les titres hors liste viennent après les siens, marqués « Pas dans ta liste », et se déplient comme les autres ; la ligne ouverte survit à une recherche qui ne la trouve plus (`vus`). La section « Autres animés » est retirée de ces deux onglets (doublon). Vérifié en local : « berserk » → 6 titres, Kenpuu Denki Berserk → 32 illustrations.

### 14/10/2026 — Studio Image/Bannière : comptes en sous-titre, galerie plus rapide
- Lignes d'animés en affiche (portrait), sous-titre = nombre d'illustrations de l'onglet, ligne grisée « Aucune illustration disponible » à 0 ; animé ouvert dans un cadre teinté à l'accent ; « Montrer plus » en vrai bouton sous les 6 premières.
- `/api/v2/art-counts?ids=…` : comptes par type pour toute la liste en **3 requêtes SQL** (`countFanartsByType`, `compterToutParAnime`, `countCachedTmdbArtworks` dans `lib/tmdb/artworksCache.ts`). TMDB lu **dans son cache seulement** : la 1re version appelait `getTmdbArtworks` par titre, et une clé froide y déclenchait TMDB + hachage perceptuel (sharp) — vingt fois par invocation. 0,19 s pour 10 titres en local.
- Comptes demandés à l'ouverture du studio (cache module) ; la grille n'attend plus `/api/v2/profile-banner` (AniList, la plus lente) ; préchargement des sources au survol 150 ms d'une ligne ; tuiles fanart.tv avec la variante `/preview/` (200×112, 4,7 Ko) en fond le temps que l'image entière arrive ; 6 premières tuiles en eager/high ; preconnect image.tmdb.org + th.wallhaven.cc.
- « Voir les N autres » instantané : file de préchargement au repos (`requestIdleCallback`, 4 en parallèle) des images cachées sous le fondu — vignettes `/preview/` fanart.tv d'abord, images entières ensuite — puis la page Wallhaven suivante via `fetchPage` (MEMO relu par `loadMore`) et ses vignettes. Animé ouvert seulement, arrêt au changement. Cascade d'entrée plafonnée à 8 × 20 ms, fondu d'image 0,2 s.

### 15/10/2026 — Studio : fond « Mur d'animés »
- Nouveau `DressingKind` `wall`, 3e onglet du groupe Image / Bannière. L'habillage ne stocke que le FILTRE (`wall: { lists, scores, unrated, anim, dir, speed }`, `lib/profile/wall.ts`) ; les affiches sont relues dans `entries` à chaque rendu → aucune URL à valider, le mur suit la liste sans resauvegarde.
- Listes combinables (union : favoris, statuts, listes perso ; aucune = toute la liste), plage de notes (double curseur de WidgetSettings) + non notés, défilement on/off, sens haut / bas / alterné, vitesse 4-60 px/s.
- `AnimeWall` : colonnes mesurées (ResizeObserver, ~150 px), suite d'affiches doublée et translation CSS de `--wall-half` px (pas -50 % : décalage d'un demi-écart), vitesse ±15 % par colonne, départs décalés. Mélange stable par mediaId, 120 affiches max.
- `hasOwnPlate()` (dressing.ts) remplace les tests `url || color || trailerId` du studio ; la route PUT n'exige pas d'URL pour `wall`.

### 10/11/2026 — Badges réparés, badge Bingo à paliers, tour du studio
- **Badges impossibles** : « D'une traite » et « VO et VF » attendaient les drapeaux `noPause` / `bothLangs`, jamais levés (le lecteur remplit les ENSEMBLES du même nom) → `flagUp()` (measure.ts) lit l'ensemble, ce qui rattrape aussi l'historique. « Au hasard » (`random`) et « Frimeur » (`pinMythic`) n'avaient aucun déclencheur : bouton 🎲 du menu de tri de la liste (ListSortFilter) et choix d'un mythique dans BadgePicker. La liste `PENDING` de check-catalog est vide.
- **De A à Z** : ne lisait que le titre anglais, premier caractère brut. `initialsOf()` (derive.ts) prend l'initiale de chaque titre latin (anglais, romaji, userPreferred), signes d'en-tête et accents ôtés, chiffre en tête = rien. Condition réécrite.
- **Ce qui manque, sur la ligne** : `MissingLine` (ProfileBadges) écrit « Il manque : Q · X · Z » sous la barre d'un badge à cases quand il en reste ≤ 12. Nouveaux détails : morceaux d'une œuvre (`works` à plusieurs ids, titres désormais générés dans works.ts), anime de Conan/Pokémon (`worksEpisodes`), vus à Halloween / Saint-Valentin / 1er avril (`onDate`), « Jamais sans l'opening » (`neverSkipOp`), saisons du bingo.
- **Badge Bingo** : « Carton plein » (`bingo-full`) retiré, remplacé par l'échelle `bingo` 50 / 200 / 500 / 1 000 / 2 000 / 3 500 points (c → m), métrique `count/bingoPoints`. Le bloc Bingo range le score de la grille OFFICIELLE sous le compteur `bingo:<saison>` (`noteListCounter` = meilleur score de la saison) ; le badge somme les saisons. Repères : grille pleine 300 (3×3), 410 (4×4), 540 (5×5). Seuils à revoir par Luc. Ne compte que si le bloc Bingo est affiché chez soi.
- **Tour du studio** (`components/profile/StudioTour.tsx`) : 8 bulles (accueil, Fond, Agencement, Widgets, Avatar, Badges, Musique, Enregistrer), chacune ouvre son menu via `openScope` et se pose au-dessus de sa case (`data-tour` sur SceneBox), case allumée `.as-tour-target`. Pas de voile ; croix, « Passer » et Échap sortent. Une fois par navigateur (`aniscroll:studioTour`, posé dès le départ). Rejouer : supprimer la clé.
- 1256 assertions check-catalog, tsc et eslint propres.

## 25/11/2026 — Profil : calendrier = episodes finis, Vu recemment / Reprendre = site seul

Demande de Luc, trois regles :

- **Calendrier** (et heatmap, objectif, bingo, journee record, flamme — tous lisent
  `watchesOf`) : seulement les episodes FINIS. Relie a AniList : le fil AniList
  seul, plus les episodes finis sur le site depuis la derniere ligne du fil (le
  fil n'est relu qu'une fois par demi-heure). Sans liste : la table de
  progression, episode fini = 80 % (`FINISHED_RATIO`, le seuil par defaut de
  l'envoi a la liste ; le generique se saute) et une minute reellement regardee.
  Avant : une minute suffisait, un episode vu a moitie remplissait le jour.
- **Vu recemment** et **Reprendre la lecture** : ce qui a ete vu SUR LE SITE
  (cet appareil + les autres via le compte), y compris un episode commence.
  `withFeed` (08/11) est retire : il ajoutait les episodes du fil AniList aux
  cartes, et Reprendre proposait la suite de ce que la base disait.
  Le seuil d'une minute (missclic, 08/11) reste.
- « Termine » sur une carte : a 80 % aussi, comme le calendrier.

## 25/11/2026 — Essai : la fiche anime en pop-up (/fr/lab/fiche-popup)

Demande de Luc (modele free.cine-track). Un seul fichier, pages/en/lab/fiche-popup.tsx,
supprimable sans rien toucher d'autre. La VRAIE fiche (composant de
pages/en/anime/[...id].tsx) est rendue dans une feuille par-dessus une grille de
tendances : code via `pageLoader.loadPage` (meme morceau que la navigation,
feuilles de style posees a la main au format `style[data-n-href]`), donnees via
la meme URL `/_next/data` (meme cache Cloudflare), prechauffes au survol 150 ms
ou a l'appui. URL poussee = `/fr/anime/<id>` avec un etat `__N` que le routeur
comprend ; Retour/Echap/clic a cote ferment. Navbar et pied de la fiche caches
dans la feuille. Local : 1re ouverture 625 ms (dev froid), 2e 7 ms ; Retour
referme et rend le defilement.

### 04/12/2026 — Pop-up : le paquet de fiches (tout précharger à la vue, zéro AniList)

Demande de Luc : tout ce que la fiche charge (infos, logo, relations,
traduction, ton de la bannière) doit être là avant le clic, en une grosse
requête, sans épuiser AniList ni Turso.

- `/api/v2/fiche-bundle?ids=…(12)&lang=fr` : les props EXACTES de la page
  (calcul extrait dans `lib/anime/ficheProps.ts`, partagé avec
  `getServerSideProps`), le synopsis traduit, l'arbre des relations s'il est en
  Redis, la luminance de la bannière. Fiches lues dans Redis (`MGET anime:v6`)
  puis Turso en une requête `IN` (`getCachedAnimeMany`, 24 lignes pour 12).
- Zéro AniList garanti par `lib/anilist/offline.ts` (`AsyncLocalStorage`) :
  `anilistFetch` rend null, `getMediaMeta` lit Turso même périmé, les marcheurs
  de saisons refusent de calculer (jamais d'écriture tirée de copies
  incomplètes) et le titre part dans `missing` → ancien chemin (aperçu, fiche
  au survol). En-tête `x-bundle: built= missing= offline-blocked=`.
- Client : une requête par lot de 12 cartes (ordre de la grille, même clé pour
  tous → CDN 6 h ; 10 min si incomplet). Amorces `primeTranslation`,
  `primeBannerTone`, `primeTree` (lib/anilist/treePrime.ts) ; images du haut
  préchargées 6 à la fois en priorité basse.
- Local, trending page 1 : 1 requête pour les 12 cartes visibles (70 Ko gzip),
  props identiques à `/_next/data` (diff vide sur 21 et 212503). Au clic :
  « données prêt », fiche en ~210-250 ms, synopsis déjà en français, aucune
  requête translate / _next/data / relations (sauf arbre jamais marché).
- `sharp` cassé en local : le ton n'y est pas mesuré (import rendu dynamique
  pour ne pas faire tomber la route) ; un échec est noté un jour en Redis.
- Suite (même jour, retour de Luc : « certains encore longs, le logo monte
  2 fois ») : tous les lots de la grille partent l'un après l'autre dès son
  arrivée (Kurumi-chan, 2e lot, attendait son paquet au clic : 3,4 s → 227 ms).
  Les saisons non cachées sont calculées hors ligne sur les copies Turso, SANS
  écriture ; une copie absente (`db:<id>`) ou un appel refusé rend le titre
  manquant (BLEACH : 5 saisons identiques à la page). Le Hero ne rejoue plus
  `mmFadeUp` quand le squelette a déjà peint le logo (lib/images/logoShown.ts,
  vaut aussi pour la navigation normale). Réponse : `why` par manquant.

**04/12/2026 (suite 2) — pop-up : vrai haut de fiche, logo qui monte une fois.**
Retours de Luc : plus d'animation sur le logo, couverture qui « bouge », boutons
Regarder / Ajouter à la liste trop lents. Mesuré image par image (CDP) :
- les boutons restaient gris ~350-550 ms (fondu + rendu de la fiche entière)
  alors que les données étaient là. La pop-up peint maintenant le VRAI Hero
  (mêmes props, état de liste lu dans les copies : `lib/list/seedStatus.ts`)
  dès le clic, le squelette ne sert plus qu'aux titres sans données ;
  la fiche part aussi de ces copies en pop-up (pas de « … » au montage) ;
- couverture : le squelette la recadrait en 2/3, le Hero la montre à son
  ratio (339 px au lieu de 360) ; et dans le Hero elle faisait 2 px avant
  décodage. Les deux en `aspect-ratio: auto 2 / 3` ;
- logo : l'entrée `mmFadeUp` est lancée par le premier qui le peint et
  REPRISE par le suivant au même instant (`lib/images/logoShown.ts`),
  mesurée au montage (`useLayoutEffect`), pas au rendu (700 ms de retard).

**04/12/2026 (suite 3) — paquet : plus d'attente sur Google.** Firefly Wedding
en « données 3094 ms » : son lot était froid côté traductions, et le paquet
attendait Google pour chaque synopsis (mesuré : 4,0 s en `lang=de` froid,
0,55 s en `en`). Les traductions et mesures de ton froides ont maintenant
350 ms ; au-delà le paquet répond sans elles et les finit après la réponse
(`waitUntil`, copie Redis), la fiche traduit le reste elle-même. Lot froid :
~0,85 s. Les arbres sont lus pendant le calcul des props, les lots de la
grille partent en parallèle (le 2e attendait le 1er). En-tête `Server-Timing`
(redis / info / props / extras) pour voir où passe le temps.

**04/12/2026 (suite 4) — synopsis traduits en base (`synopsis_tr`).** Idée de
Luc. Table Turso (base cache) `synopsis_tr (lang, anime_id) → src_hash, text`,
sans expiration (Redis : 30 j). Le paquet la lit en une requête par la clé
primaire, en même temps que les props (13 lignes lues pour 12 titres, mesuré,
ajouté à query-cost.mjs). L'empreinte du texte source invalide une ligne si
AniList réécrit le synopsis. Ce qui manque est pris dans Redis ou chez Google
puis écrit en base (une requête, après la réponse). La table se remplit au fil
des lots ouverts ; pas de remplissage du catalogue lancé.

**04/12/2026 (suite 5) — le cron traduit les synopsis.** Demande de Luc :
`refresh-cache.mjs` a un Job 4 qui garde le synopsis (`src`) et sa traduction
française dans `synopsis_tr`. Les fiches réécrites par le passage sont
retraduites si leur synopsis a changé sur AniList, puis le reste du budget va
aux plus populaires jamais traduites (600 par passage, 10 min, arrêt après 10
échecs de suite ; `--skip-synopses`, `--max-translations=N`). L'empreinte se
calcule sur la forme sans casse ni ponctuation (`lib/anime/synopsis.mjs`,
désormais la seule définition de `parseDescription`, partagée site / cron) :
le cron lit la description en markdown, la page en HTML. Google partagé
dans `lib/i18n/googleTranslate.mjs`. Vérifié : 5 lignes du cron servies par
le paquet sans réécriture.

**04/12/2026 (suite 6) — plus de gris sur ce qu'on connaît, relations à leur
taille.** Retours de Luc. Le haut de fiche de la pop-up peint maintenant les
vrais onglets avec leurs nombres (`TabBar` + `tabList` sortis de Tabs.tsx) et
le haut de l'onglet Synopsis (`OverviewHead` : synopsis traduit, détails),
mêmes composants que la fiche (`SynopsisSection`, `DetailsColumn` sortis de
Overview.tsx). Le graphe des relations, chargé à part (`dynamic`), laissait
sa colonne vide puis poussait le bas de page à son arrivée : il a maintenant
une place à sa taille exacte (`RelationsPlaceholder`, en-tête 28 + 8 + 380),
sur la page normale aussi. Mesuré : onglets à y=599 et colonne des relations
à 955/422 px du premier rendu à l'arrivée du graphe. Le squelette de route
réserve aussi 416 px pour les relations.

**04/12/2026 (suite 7) — la première fiche n'attend plus.** « La toute
première fiche est toujours très longue à charger. » Chronologie mesurée
(serveur chaud) : catalogue 455→912 ms, PUIS les lots 925→2 100 ms ; un clic
avant 2,1 s attendait. Deux corrections : (1) la réponse entière du paquet est
gardée dans Redis (`fbundle:v6:<lang>:<ids>`, 6 h, 10 min si incomplète) :
un lot déjà bâti revient en une lecture (90-260 ms au lieu de 0,4-1,2 s pour
Redis → Turso → props) ; (2) la grille retient ses ids (`lab-fiche-grid-ids`)
et relance ces lots au montage, en même temps que le catalogue, dans la langue
rangée (`getLang`, i18next est encore en anglais au montage : les premiers
essais partaient en `lang=en`). Plus le code de RelationsGraph chargé avec la
fiche. Mesuré (2e visite, clic à 1,2 s) : « code prêt · données prêt », haut de
fiche à 60 ms. À froid absolu (serveur local qui démarre), la compilation
Turbopack (~10 s) et les premières connexions restent : propre au local.

**04/12/2026 (suite 8) — les manquants du paquet sont bâtis d'avance.** « Après
plusieurs minutes des pages n'ont pas été préchargées. » 3 cartes sur 20 de la
grille revenaient `missing` (why=`info` : jamais copiées en Redis ni Turso,
nouvelles dans les tendances) à CHAQUE lot, et rien ne les bâtissait avant le
survol : 3,7 s au clic (fiche froide), 0,23 s une fois bâtie. La pop-up demande
maintenant leur fiche (/_next/data) en arrière-plan, une à la fois, 8 par
visite au plus (`warmMissing`) ; la page écrit ses copies, les lots suivants
les servent à tous. Mesuré (Chrome sans tête) : les 3 fiches arrivent entre
1,9 et 3,4 s après le chargement, sans aucun geste.

**04/12/2026 (suite 9) — plus rien ne bouge en bas de la fiche à son arrivée.**
« Une ligne descend » au chargement. Mesuré image par image (position de chaque
texte de la feuille) : (1) entre l'arrivée du code de RelationsGraph et son
montage, il rendait `null` : la colonne retombait de 416 à 336 px (hauteur des
Détails), les lignes des Détails se tassaient (36 → 27 px d'écart) et les Tags
remontaient de 86 px, puis tout redescendait ~0,5 s après. Il rend maintenant
sa boîte vide à sa taille exacte, au fond du plateau (aussi sur la page
normale ; `shellRef` y est posé, l'approche est enfin observée). (2) Inter
400/500/600/800 ne se chargeaient qu'au premier texte de la fiche : peinte en
police de secours, elle se recalait ~70 ms après (onglets, genres, Détails, 2
à 30 px). La pop-up les charge dès la grille. Après : aucun texte déplacé.
Aussi : la place d'attente du graphe a le fond du plateau dans la page
(`#08080b`), plus le noir pur.

**04/12/2026 (suite 10) — le graphe des relations au clic.** « Les filtres du
graphe mettent du temps à apparaître sans raison. » Mesuré : la fiche complète
arrivait vers 700-800 ms (local, React de dev), puis le graphe encore 70-150 ms
après, en trois rendus (montage par effet, approche par observateur, arbre par
effet). Désormais : `mounted` par `useSyncExternalStore` (faux au serveur et à
l'hydratation, vrai d'emblée pour un rendu client), approche mesurée en effet
de mise en page avant la peinture, arbre et sélection lus au premier rendu
depuis le cache ou le paquet (`takePrimedTree`). Et le haut de fiche de la
pop-up (`OverviewHead`) rend le VRAI graphe. Filtres et cartes visibles dès la
première image de la fiche (66-178 ms au lieu de ~800), aucune image lente pendant
le fondu, hydratation propre sur la fiche normale.

## 04/12/2026 — Préchargement sur tout le site : étape 1, une fiche par titre

Plan validé : docs/PRECHARGEMENT-PLAN.md (pop-up partout, cache PAR TITRE,
images à l'intention, page par page).
- `lib/anime/ficheEntries.ts` : la construction des fiches sortie du paquet,
  avec une copie Redis PAR TITRE `fentry:v1:<lang>:<id>` (24 h, 1 h en
  diffusion, 10 min sans traduction) lue en un MGET. La copie par lot
  `fbundle` disparaît (une clé par composition, qui changeait sans cesse).
- `/api/v2/fiche/<id>?lang=&v=1` : une URL par titre pour tout le site, bord
  24 h (+SWR 7 j) ou 1 h ; 404 `missing` gardé 60 s ; limite 300/min par IP et
  instance ; `lang` limité à fr/en ; `Server-Timing` avec le CPU.
- Hors ligne complet : Jikan (malMeta), TMDB/ani.zip et la mesure de la
  bannière ne sont plus appelés pendant un paquet. La copie absente rend le
  titre manquant et se fait après la réponse (`healLater`,
  lib/anilist/offline.ts).
- Arbre joint seulement s'il a ≤ 25 nœuds (One Piece n'alourdit plus rien).
- Abandonné du plan : les « fanarts légers ». Turso facture les lignes LUES,
  un COUNT … GROUP BY en lit autant ; c'est la copie par titre qui borne le
  coût (~1 rebâtissage par jour et par titre).
- Mesuré (local, React de dev) : fiche bâtie 0,29-0,32 s, CPU 15-32 ms ;
  fiche en copie 0,12 s, CPU < 1 ms. À remesurer sur dev (seuil 15 ms).
- Mesuré sur dev (déployé) : CPU 39-328 ms par appel, faussé par les
  démarrages à froid et par `process.cpuUsage` qui compte tout le processus
  (réparations en arrière-plan, ton de la bannière avec sharp). En local, à
  chaud, 12 constructions : 0-32 ms (médiane ~16 ms, pas de 15,6 ms sous
  Windows), pics à 94-172 ms quand du travail de fond tourne.
- Le compteur serré est Upstash, pas le CPU : ~5 commandes par construction.
  Titre en diffusion passé de 1 h à 6 h (comme le bord de la page), sinon
  jusqu'à 24 constructions par jour et par titre. Compteur Upstash réparé
  (nouvelle clé de gestion, lecture seule) : ~3 500 commandes/jour, 21 % du
  plafond projeté avant ce chantier.

### Préchargement : étape 2, le moteur côté navigateur (04/12/2026)

`lib/fiche/` : le préchargement sorti du lab, pour tout le site.
- `scheduler.ts` : UNE file par priorités (P0 fiche ouverte, P1 cartes vues,
  P2 images à l'intention, P3 cartes proches, P4 onglets, P5 liens), 5 en vol,
  clé = tâche (redemandée plus urgente, elle remonte : `bump`).
  `foreground()` au clic : seule P0 démarre, les images en vol sont
  abandonnées ; `background()` quand la fiche est peinte, au repos.
- `store.ts` : une fiche par titre (`/api/v2/fiche/<id>`), amorce traduction,
  arbre et ton, remise au routeur (`handFicheToRouter`, 30 min) ; budget
  120 fiches vues par page, rien en économie de données, 429 = 15 s de
  silence ; un titre `missing` passe par `/_next/data` à l'intention
  seulement. Images (bannière, couverture, logo) : à l'intention seulement.
- `viewport.ts` : `watchCards` (vue 300 ms, proche à un écran, survol 80 ms,
  appui), délégué sur la zone, suit les cartes ajoutées.
- Le lab passe dessus : fin des lots de 12, de `warmMissing` et des images
  pour toute la grille. 47 requêtes avant le clic au lieu de 82.
- Piège mesuré : `foreground()` abandonnait les images de la carte CLIQUÉE,
  lancées par le survol 40 ms avant (+250 ms). Elles passent en P0 avant.
- Mesuré (local, React de dev, carte jamais vue cliquée sans survol 300 ms
  après la grille) : bannière, couverture et logo partent à +3 ms, finis à
  +136 ms ; aucune autre tâche de la file ne démarre avant la fiche peinte.
  Fiche peinte en 330-900 ms en dev (ancien lab : 650-730 ms) : c'est le rendu
  React de dev, à remesurer sur dev.aniscroll.com.
- Bug trouvé : en local `sharp` ne se charge pas, et chaque fiche bâtie ici
  notait sa bannière « illisible » 24 h (`tone:v1` = « - ») dans le Redis
  COMMUN, et rangeait la fiche sans ton 24 h. Seul un refus de la source
  (4xx, trop lourde, indécodable) est noté désormais (`toneNone`) ; une
  bannière sans ton ni refus garde la fiche 10 min. 35 marques et 31 fiches
  purgées.

### Préchargement : étape 7, le graphe des relations (04/12/2026)

- Arbre v6 (`FRANCHISE_TREE_V`) : un clip (`format MUSIC`) est une feuille,
  jamais traversé ni racine (sauf sur sa propre fiche). L'Apothicaire S3
  menait à Chainsaw Man par un clip d'Eve (« AIYOU ») et une chaîne de clips ;
  l'arbre fait 14 nœuds (sources comprises). Les clés de fiche portent la
  version de l'arbre (`fentry:v1.6`, `?v=1.6`) : un arbre v5 ne survit pas
  24 h dans les fiches.
- Par défaut la FRANCHISE PROCHE (`nearFranchise`) : ligne principale
  (SEQUEL entre TV/TV_SHORT/MOVIE/ONA, dans les deux sens) + un saut
  (side story, parent, récap, compilation, source…) + les voisins de la
  fiche, jamais de clip. Puce « Toute la franchise » quand elle cache
  quelque chose. Apothicaire S3 : 8 cartes, 11 avec la puce.
- Le fil rose part de la PREMIÈRE saison (plus long chemin SEQUEL en arrière
  entre formats principaux) : S3 ouverte → 1 S1, 2 S2, 3 S3, 4 S3 partie 2.

### Préchargement : étapes 3 à 9 (05/12/2026)

- **3. La pop-up partout.** `lib/fiche/popupLinks.ts` (dans _app, léger) :
  clic simple sur `/(en|fr)/anime/<id>` (capture + `preventDefault`, qui
  arrête aussi next/link) ET `router.push` vers une fiche (cartes-boutons de
  l'accueil, palette). Jamais sur la page de lecture ni le lab ; une carte
  peut refuser (`noFichePopup`, carte du graphe glissée).
  `components/fiche/FicheSheet.tsx` : la feuille du lab, en portail, `#__next`
  figé à son défilement. Pièges : Next ne consulte pas `beforePopState` en
  revenant sur la page servie par le serveur tant qu'aucune navigation client
  n'a eu lieu (`isSsr`) → filet `popstate` ; la page dessous est reconnue par
  la clé de son entrée d'historique (`/fr` contre `/en` dans `as`). Vraie
  navigation depuis la feuille → fermée sans animation. Vues comptées
  (`aniscroll:virtual-page`). Réglage Navigation > « Fiches en pop-up ».
  Mesuré en local : feuille à +30-90 ms, vrai haut de fiche immédiat quand la
  fiche est préchargée, Retour rend le défilement exact.
- **4. Pages.** `lib/fiche/pages.ts` : vue (300 ms, puis proches) sur accueil,
  catalogues, recherche, planning, ma liste, profils ; intention (80 ms) partout
  via `warmAnimeData` → `intent` de lib/fiche (plus de `/_next/data` au survol
  sauf titre manquant). Accueil : 27 fiches, 0 `/_next/data` avant le clic.
- **5-6.** Après la fiche peinte, au repos : personnages, épisodes MAL, liste
  des illustrations (P4), puis les fiches des recommandations (P5). La file de
  la page dessous est vidée à l'ouverture. Graphe : 1,5 s dans le plateau ou
  plein écran → toutes les cartes si ≤ 24, sinon le survol.
- **8.** `warm-pages.mjs` (après chaque déploiement de prod) chauffe aussi les
  fiches préchargées du top 40 et des tendances, fr et en ; un manquant est
  redemandé après sa copie. Zéro AniList.
- **9.** Bannière TMDB en `srcset` (originale au-delà de 1280 px réels, plus de
  flou) avec le même choix au préchargement ; logos PNG en WebP SANS perte par
  wsrv (10 logos : PNG 4,5 Mo, q85 0,8 Mo, sans perte 2,8 Mo) ; autocollants
  du chat en WebP sans perte à 128 px, 18 → 9,8 Mo (le plus léger des deux
  gardé : un quart des GIF grossissaient).
- `/api/v2/fiche-bundle` supprimée (le lab est sur lib/fiche).

**05/12/2026 — réchauffage des fiches : les manquantes `why=info`.** Test final
sur dev : 7 tendances sur 23 restaient « manquantes » après le second passage.
Deux causes : (1) le second passage partait après 8 s, alors que la réponse
« manquante » est gardée 60 s au bord → il relisait le même manque (attente
portée à 65 s) ; (2) `why=info` = la copie AniList complète absente, ce que
`healLater` ne répare jamais (la route n'appelle pas AniList). Origine : le cron
du catalogue (`refresh-cache.mjs` `upsertBatch`, chaque nuit, depuis main)
remplace `data` par ses champs courts (sans relations/recommandations/siteUrl)
pour les titres en diffusion — `hasInfoShape` les refuse ensuite. Réparé côté
réchauffage : une ouverture de la vraie page par titre `why=info` (1 appel
AniList chacun, ≤ une vingtaine). Vérifié sur dev : 0 tendance manquante après
le passage. La vraie réparation (fusion dans `upsertBatch`) touche la base
partagée : laissée à la décision de Luc.

**05/12/2026 — retours de Luc sur la pop-up et le graphe.** (1) Glisser un
carrousel à la souris ouvrait la fiche : l'écouteur en capture passait avant le
`onClickCapture` des carrousels ; tout `preventDefault`/`stopPropagation` posé
après lui annule désormais la pop-up (lib/fiche/popupLinks.ts). (2) L'aperçu au
survol (z-80, dans body) passait sous la feuille (z-9990) : la page figée prend
`z-index: 0`, la feuille n'a plus de z-index. (3) Le fil rose de One Piece
partait de MONSTERS (ONA 2024 déclarée PREQUEL) : il ne remonte plus que vers un
id AniList plus petit (sorti avant). (4) « Histoire principale » allumée par
défaut ; « Toute la franchise » l'éteint (crossovers : Dragon Ball). Vérifié sur
dev : glisser = rien d'ouvert, aperçu au premier plan, One Piece 42 cartes par
défaut / 60 avec Dragon Ball, Apothicaire fil 1→4.

**05/12/2026 — graphe des relations : l'histoire principale en fil droit au
centre.** Demande de Luc (traits superposés sur Jujutsu Kaisen, graphe « dans
tous les sens » sur L'Attaque des Titans). `threadLayout` remplace dagre dès
qu'il y a une fiche : le fil (`watchThread` depuis la fiche de la PAGE, pas la
sélection) sur une rangée droite, un bloc par étape ; chaque autre carte va à
l'étape la plus proche (largeur d'abord), rangée juste au-dessus/au-dessous en
ordre de sortie (id AniList), deux rangées en quinconce au-delà de 6 par côté ;
une SUITE continue sur sa rangée (les 16 films de One Piece en ligne), le reste
s'empile vers l'extérieur ; sans fil (One Piece), la fiche seule sert d'axe.
Traits : par la face qui regarde l'autre carte, départs écartés, saut d'étape en
arc. Téléphone : mêmes règles, axes inversés. dagre ne sert plus qu'en repli
(fiche retirée par un filtre). Captures vérifiées sur dev : JJK, AoT (défaut et
toute la franchise), One Piece (défaut et toute la franchise), AoT téléphone.

**05/12/2026 (suite) — retour au placement dagre, avec un peu de linéarité.**
Luc a préféré l'agencement d'avant (le placement en fil rangeait Lost Girls loin
de l'ordre chronologique). `threadLayout` retiré ; dagre de nouveau partout, et
trois ajouts : les liens du fil pèsent 8 (dagre les garde courts) ; chaque
colonne glisse d'un bloc pour que les étapes du fil tombent sur une même ligne
(une colonne entière bouge : pas de chevauchement) ; une colonne entre deux
étapes se décale juste assez pour que le trait du fil passe dans un vide (JJK :
plus de trait sur Hidden Inventory). Restent : traits par la face qui regarde
l'autre carte, saut d'étape en arc. Piège de test : juste après un déploiement,
le HTML de dev peut encore venir du cache Cloudflare avec l'ancien build —
vérifier le `buildId` servi avant de juger une capture.

**05/12/2026 (suite 2) — pop-up : blocs sans encadré ; graphe : un seul bouton.**
(1) Luc : « parfois la page d'info charge sans certains éléments » (Détails,
Tags, Sites externes sans leur encadré, dans la pop-up). La feuille injectait le
CSS de la fiche (`pageLoader.loadPage`) sous `style[data-n-href]`, ou réutilisait
celui de Next s'il existait : Next coupe (`media="x"`) à chaque changement de
page tous les `data-n-href` qui ne sont pas ceux de la page. Désormais une copie
à nous, `style[data-fiche-css]`, que Next ne touche pas (FicheSheet et lab).
Vérifié sur dev : vraie fiche → accueil → pop-up, blocs encadrés. Le cas exact
qui coupait n'a pas été reproduit (0 feuille coupée sur ce trajet) : correctif
par lecture du comportement de Next. (2) Graphe : « Histoire principale »
retirée ; un seul bouton « Toute la franchise », décoché par défaut (décoché =
franchise proche sans récap/version alternative/spin-off). (3) La vue par
défaut suit les chaînes de SUITE jusqu'au bout (AoT : Special 2 manquait).

**05/12/2026 — graphe : départs distincts, fil droit ; cœur instantané.**
(1) Les traits d'une même face partent de points distincts, rangés comme les
cartes à l'autre bout (Juju Sanpo : plus de début de trait commun) ; sans fil
depuis la fiche, alignement sur celui de la première série TV. (2) Le trait du
fil garde le milieu de la face, les autres s'écartent de part et d'autre (AoT :
la ligne rose ondulait). (3) Cœur de la fiche : lu dans la copie des favoris du
navigateur (lib/anilist/favouritesCache, celle des aperçus) au lieu d'une
requête `Media { isFavourite }` par fiche ; la bascule passe par ce cache
(aperçus synchronisés, file de rejeu en cas de panne).

**05/12/2026 — préchargement, tour 2 (fiche ouverte, graphe, cron).**
Mesure d'abord : trace `window.__ficheTrace` dans `show()` (haut visible,
données + source, images, montage, peinture) et script CDP de 6 scénarios.
Avant : graphe → carte 847 ms (données non préchargées), téléphone 1,3 s.
(1) Une fiche ouverte (pop-up ET vraie page) est une « page ouverte » :
`watchFiche` sur la feuille, `/anime/<id>` dans `OPEN_PAGES`, `warmAround`
sorti dans lib/fiche/around.ts et appelé aussi par la vraie page ; les 8
premières recommandations passent en P3 avant les onglets. (2) Images à la
vue (bureau) : pointeur arrêté 300 ms → bannière + couverture des 4 cartes les
plus proches ; carrousel de recommandations vu 800 ms → ses 6 premières ;
jamais le logo (quota fanart-proxy) ; 12 titres par page. (3) Graphe ≤ 24
cartes : fiches dès l'approche (plus 1,5 s de survol). Après : reco 87-174 ms,
graphe → carte 232 ms, sources `ready`. (4) LA cause des recommandations
« pas préchargées » : 16 535 lignes `anime` sur 22 858 écrites par la requête
allégée de refresh-cache (sans isGeneralSpoiler, siteUrl, note/année des
recos) → `hasInfoShape` les refuse → `missing why=info` → clic = rendu AniList
~1,5 s (FMA B : 4-8 recos sur 19). Décision de Luc : la tâche demande les
champs de la page (lot de 50 testé, 1,75 Mo, complexité OK) et une copie
allégée compte comme périmée. ⚠️ Le planning GitHub tourne sur `main` : tant
que ce commit n'y est pas, chaque nuit réallège les titres en diffusion.
(5) infra-health : 5xx comptés côté navigateurs (les « fl2 early hints » de
Cloudflare faisaient 22 % de 5xx fantômes sur dev).

**05/12/2026 — graphe : les traits longs contournent les cartes.** Luc
(Frieren) : le trait S1 → Mahou Part 2 passait derrière « no Mahou », son
étiquette sur la carte. Un trait qui saute une colonne passe maintenant par
les points de passage de dagre (`via`), recalés avec leur colonne et tenus hors
du couloir du fil ; étiquette sur le point du milieu. Le fil reste droit (ses
traits ignorent les points). PR #34 (cron catalogue vers main) ouverte, verte,
fusion laissée à Luc (refusée au garde-fou).

- 05/12 graphe : chaque carte est centree sur sa place (`top` au milieu + `translateY(-50%)`). Leur hauteur reelle differe de `nodeHeight` (titre long, ou carte courte arretee a la couverture), et une carte accrochee par le haut pendait sous le fil (« pas centre »).
- 05/12 graphe : passage des traits par les points de dagre ANNULE a la demande de Luc (traits en S sur AoT, eventail sur Chainsaw Man) ; retour aux traits directs, centrage des cartes garde.

- 07/12 fiche, poids et memoire (docs/FICHE-POIDS-PLAN.md) : la page sous la pop-up dort (`content-visibility: hidden` apres le fondu, videos muettes en pause, heros suspendu par `setUnderAsleep`) ; `ready` plafonne a 40 fiches, router.sdc ne recoit plus que l'intention (15 -> 1 copie a l'ouverture) ; donnees allegees a la sortie de buildFicheProps (relations reduites, descriptions de tags dans public/data/tag-descriptions.json, une taille de couverture) : One Piece 75,7 -> 32,2 Ko, FICHE_V 2. Verifie au CDP sur dev : 0 image telechargee en 10 s de fiche ouverte, defilement restaure a 900 px, prechargement de l'accueil 183 -> 134 Ko pour 34 fiches. CSS global (D) et content-visibility dans la fiche (E) ecartes, raisons dans le plan.
- 07/12 diagnostic d'affichage (docs/AFFICHAGE-DIAGNOSTIC.md, banc tools/browser-check/parcours-visuel.mjs) : sur bureau, un clic sur une affiche survolee plus de ~200 ms tombe sur la moitie haute de l'apercu (TrailerStage invisible mais qui prend le pointeur, banniere non cliquable) et n'ouvre RIEN (6/6 au banc avec 450 ms de survol) ; mobile : ouverture de fiche 0,4-1,1 s (rendu, pas donnees) ; synopsis du heros servi en anglais puis traduit a 1,1-1,6 s. Le « 1 s de noir a froid » etait la compilation des shaders d'un profil Chrome neuf (200 ms GPU chaud).
- 07/12 rendu serveur en francais : les URL /fr sont rendues en francais par le serveur (lib/i18n/ssr.ts : instance i18next par requete creee par _document sur `ctx.asPath`, chaines lues embarquees en `window.__I18N_SSR`, ~1,3 ko ; le client hydrate en francais puis charge le paquet complet, `bindI18nStore: added`). Un parametre `?__lang=fr` pose par la reecriture afterFiles N ARRIVE PAS a la page sur Vercel (essaye, abandonne). Mesure dev : accueil/fiche/planning/recherche en francais des la 1re image, 0 erreur d hydratation ; pages statiques inchangees. Meme jour : tache refresh-cache rouge depuis le 06/12 (AniList : 8 alias du meme champ au plus), et les `missing: info` de l accueil = la tache de main qui reallege les titres en diffusion (branche fix/cron-catalogue-complet, PR a ouvrir).

- 08/12 fiches a jour (docs/FICHES-EN-BASE-PLAN.md, decisions de Luc) : la page anime sert toujours la copie Turso complete, AniList relu apres la reponse (lib/anime/refreshCopy.ts) ; Jikan jamais attendu (MAL_WAIT_MS = 0, titre fr et age gardes depuis leur copie) ; cles de cache d'un titre regroupees dans lib/anime/cacheKeys.ts (la cle Redis de la page ne porte plus le slug) ; requete et ecriture du catalogue partagees (tools/cache/anime-catalogue.mjs). SURVEILLANT tools/veille/ : tache GitHub veille.yml lancee toutes les 10 min par le Worker Cloudflare aniscroll-veille (worker-veille/), rotation (nouveaux / chauds 1 h / reste 24 h) + empreinte sans statistiques (bruit 0/400), etat en actions/cache (0 ligne Turso lue pour comparer, 1 par titre ecrit), purges Redis + Cloudflare (prefixes, file d'attente sur la limite 1134) ; volet TMDB toutes les 3 h (changes + champs images/season). Le flux UPDATED_AT d'AniList est inutilisable (400 titres en 43 s, recalcul de stats).
- 08/12 anime.data compresse, phase 1 (lib/db/animeData.mjs) : champs legers en clair dans `data` (marque `$br`), lourds en brotli dans la colonne `br` (ajoutee le 08/12) ; characters/streamingEpisodes non gardes. 240 lignes : 14,2 -> 2,8 Ko, aller-retour identique. Lecteur bi-format partout, ecriture ETEINTE (`ECRIRE_COMPRESSE`) jusqu'a la release en prod ; puis tools/cache/compress-anime.mjs.
- 08/12 rendu hors cache de la fiche : Turso ferme une connexion inactive apres ~5 s (mesure : coupee a 5 s quel que soit le keep-alive client) et la rouvrir coute ~230 ms meme depuis Dublin, soit presque tout le rendu (requetes elles-memes ~25 ms). La page lit maintenant la fiche prechargee (`fentry`, memes props) dans le meme mget Redis que sa copie : serveur 250-270 ms -> 16-17 ms, premier octet hors cache 0,75 -> 0,45 s (Death Note, dev). Server-Timing : chaque tache signe sa propre fin.

- 02/01 historique de visionnage : « Vu recemment » (une ligne par anime, 0 minute) remplace par /en/history, calcule sur `aniscroll:progress`. Retirer un episode laisse une entree vide datee (`isRemoved`), sinon la fusion du compte le rapporte ; tout nouveau lecteur de la table doit la traiter comme absente. Trouve au passage : apres un envoi, l'appareil notait la revision fusionnee par le serveur sans en avoir recu le contenu (episodes de l'autre appareil jamais recus) ; corrige dans cloudSync, teste dans check-sync.
