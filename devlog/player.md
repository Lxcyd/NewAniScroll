# DEVLOG — Lecteur video & lecteurs distants

La page de lecture : raccourcis clavier, toasts, autoplay, plein ecran,
watch2gether, et la resolution des lecteurs distants (sibnet, voir-anime,
megaplay, vidmoly...).

Le plus recent en premier. L'index general est dans `README.md`.

## 31/12/2026 (5) - Telecharger : un vrai MP4, plus une playlist

- Le bouton donnait un `.m3u8` (tous les lecteurs sont en HLS) : illisible hors de VLC, perime avec ses jetons.
- **Le navigateur assemble le MP4** (`lib/telechargement/`, Mediabunny) : paquets recopies, aucun reencodage, dans un Worker, ecrits au
  fur et a mesure sur le disque. Chrome PC : « Enregistrer sous » ; ailleurs : fichier temporaire (OPFS) puis telechargement ordinaire.
- **Un morceau perdu apres trois essais arrete tout** : jamais de film troue. Quatre morceaux d'avance (megaplay bride chaque connexion),
  sans les `nx` du Worker, qui auraient tout demande deux fois.
- **AniZone** : CORS fixe sur anizone.st quelle que soit l'origine, 403 pour nos serveurs. L'episode vient d'un autre lecteur (`trouveFlux`).
- **Sous-titres en `tx3g`** (`texteMp4.ts`), ajoutes apres le film : le WebVTT de Mediabunny est inconnu de ffmpeg et de mpv.
- `pages/api/v2/download-stream.js` supprime (il passait la video par Vercel). Test : `tools/browser-check/telecharger.mjs`.

## 31/12/2026 (4) - AniZone revient sur anizone.st

- `anizone.to` suspendu le 30/12. `anizone.st` est le vrai site : meme fichier video qu'en base, et leur CDN n'autorise plus que lui (CORS).
- Le domaine ne s'ecrit plus qu'une fois, `DOMAINE` (lib/anizone/core.mjs) : site, sous-titres, semis, durees et navigateur le lisent la.
- **Piege** : la detection des generiques tourne sur la branche `oped-lot`, avec SA copie de `core.mjs`. Oubliee le 31/12, corrigee le
  01/01/2027 : son relais attendait l'ancien site et refusait tout. Au prochain demenagement, changer les deux branches.

## 31/12/2026 (3) - Salon : l'etat se lisait vide depuis le passage a Upstash REST

- **Cause** : avec `automaticDeserialization: false`, `hgetall` rend `[champ, valeur, ...]`, lu comme un objet. L'invite
  n'etait amene ni au bon episode ni a la bonne minute, et **le verrou du salon ne fermait rien**. `enObjet` (lib/redisRest.ts).
- **Reparer le serveur seul aurait casse la page** : elle rejoue l'etat recu en entrant a chaque nouveau lecteur. Vide,
  c'etait sans effet ; vrai, il aurait ramene l'hote a l'episode precedent. `lib/watch2gether/etatSalon.ts` le tient a jour.
- La position etait celle du dernier geste : `positionAt` la ramene a maintenant.
- Contenu relaye borne (`lectureBornee.ts`) ; la couronne ne va plus a un absent.
- `check-salon.ts` : creation, entree, lecture, verrou, transfert, sur les vraies routes et un Redis en memoire.

## 30/12/2026 (13) - Megaplay « ne repond pas » : le relais refuse par l'hebergeur

Overgeared 1 : l'episode existe et se lit en direct, mais `nekotube.cc` rend 429 a notre relais sur 9 morceaux sur 14. Deux refus
avant la premiere image et le lecteur abandonne. Le `fallback` officiel (`check_domain.json`) rendait 403. `fetch.nexabloom.top` a les
memes chemins et repond 14 fois sur 14 : `repriseMegaplay` (worker/src/index.js) l'essaie d'abord sur un 429.
**Piege** : le relais n'est pas dans le deploiement Vercel, `npx wrangler deploy --env dev` (puis sans `--env` pour la prod).

## 30/12/2026 (12) - Sous-titres : « Autres langues », et AniZone hors ligne

- Menu : francais, anglais, puis « Autres langues » au-dela de 5 pistes (`partageLangues`). Les index restent ceux de la liste recue.
- **AniZone n'a que fr/en chez nous** : `LANGUES_ST` (lib/anizone/core.mjs) ecarte les autres a la capture, faute de place dans Turso.
- **`anizone.to` n'existe plus dans le DNS** (NXDOMAIN chez Cloudflare et Google, 30/12 a 19 h 45 UTC ; le passage de 16 h marchait).
  Son CDN repond encore, donc les episodes ranges se lisent. Impossible de relire les pages pour ajouter des langues.

## 31/12/2026 (2) - Animations manquantes du lecteur

Releve sur dev, interaction par interaction, avec les animations reduites du PC de Luc (evenements `transitionrun` et `animationstart`) :

- **Tous les menus du PC s'ouvraient en 0,00001 s** : une regle de `mobile.css` pour le panneau du bas, sans condition d'appareil.
- **La barre de commandes s'eteignait net** : Vidstack cache (`visibility`) au debut de son fondu, pas a la fin.
- Rien du tout sur : statistiques, icones lecture, son et plein ecran, gros bouton (sortie), lumieres coupees, « sur la tele »,
  arrivee des indications du clavier. Puces des lecteurs et vue des episodes : fondu seul, le glissement est revenu.
- Le menu des reglages restait ouvert derriere la fenetre des raccourcis. Police systeme sur « Passer l'intro » et l'en-tete des
  episodes : Karla.

- PC sans WebGL : le moteur des lumieres se reconstruisait en boucle et rien ne s'allumait. Un echec bascule tout en 2D.

**Piege** : un evenement `animationstart` ne prouve rien, il part aussi pour 0,01 ms. Lire `animationDuration`.

## 31/12/2026 - Lecteur saccade : 29 images par seconde sur AniZone

Mesure dans Chrome avec la puce graphique du PC, video en lecture : 29 images/s, chaque clic affiche en 100 a 200 ms alors que son
code prend 1 a 2 ms. Megaplay : 59 images/s. Trois causes :

- **Lumieres d'ambiance** : AniZone interdit de lire ses pixels, donc repli 2D de l'extension : 55 toiles etalees a deux fois le
  lecteur + flou CSS. `projecteurUnique.ts` fait le meme dessin dans une seule petite toile. Et une peinture par image de la video
  (`requestVideoFrameCallback`), plus une par image de l'ecran.
- **`:has()` du menu des reglages** (pose le 30/12) : `> :not(...)` derriere un `:has()` = toute la page recalculee a chaque
  changement, sous-titre compris (11 ms au lieu de 0,2). Remplace par `data-section` ; `data-menu-ouvert` pour les coins ronds.
- Barre de l'episode en cours dans la liste : animait `width`, donc une mise en page par image. `transform` maintenant.

**Piege** : un clic lent dont le code est court = regarder le dessin (toiles, flous) et le style, pas le JavaScript.

## 30/12/2026 (11) - Menus rapides, vrai menu des sous-titres, qualites d'AniZone

- **Menu des reglages lent** : nos lignes etaient posees apres l'ouverture et retirees des la fermeture. La hauteur changeait donc a
  chaque fois, animee 0,35 s par Vidstack, clics ignores 0,4 s (`data-resizing`). Elles restent maintenant dans le menu ferme ; la
  hauteur ne s'anime que d'une section a l'autre (`data-pret`). Entree 0,14 s, sortie 0,1 s, sections 0,16 s.
- **Sous-titres** : `MenuSousTitres.tsx`, un `Menu.Root` de Vidstack comme Chapitres, a la place de notre panneau.
  Piege : Vidstack arrete les clics au bord de son menu, avant React ; nos lignes passent par un portail pose dedans.
- **Qualites, lues dans les vrais manifestes** (Frieren 1, Jujutsu Kaisen 3) : AniZone 360/720/1080, sans choix jusqu'ici ;
  Ansembed et Vidmoly 480/1080 (une fois 480/900) ; Megaplay 1080 seul sur ces deux-la, 480/720/1080 sur d'autres ; Frembed 1080
  seul (Frieren, l'autre n'y est pas). AniZone a desormais « Qualite » : master remonte avec la seule voulue, gardee pour l'onglet.
  Pas sur Safari (master d'origine).
- **Megaplay demarrait en arabe** : ses sous-titres n'ont pas de code de langue, tous passaient pour de l'anglais et le premier
  gagnait. Le code se lit maintenant dans le nom (`lib/watch/langueSousTitres.ts`).

## 30/12/2026 (10) - Audit de la page : attentes, erreurs, comportements

- Une seule attente (`Attente.tsx`) a la place de cinq ; squelette de route range comme la vraie page ; iframes aux coins ronds.
- **Lecteur demonte quand la session arrivait** : `getInfo` vidait la navigation a chaque relance de l'effet. Elle ne se vide plus
  que si l'episode change.
- Deux plantages en une seconde laissaient un trou vide : message et « Reessayer » (`PlayerErrorBoundary`, `panne`).
- **Episode suivant automatique** : partait 30 s avant la fin sans outro connu. Desormais a la vraie fin, ou 5 s de compte a
  rebours pendant l'outro.
- Clavier : volume retenu meme sans clic sur le lecteur, indication a l'ecran, touches media precedent / suivant.
- « Pivoter » reduit l'image couchee au lieu de la rogner. Titre de l'onglet : « Titre · Episode N ».

## 30/12/2026 (9) - Audit de la page : menus, requetes, repos en pause

- **Menu des sous-titres** : sans `data-placement`, Vidstack le prenait pour son panneau de telephone (centre, 480 px,
  remonte de 24 px). Position, marges et animation annulees dans son style.
- **Image au survol de la barre** : le premier survol parcourait tout l'episode, ~145 requetes au Worker, et continuait apres la
  sortie (23 en 9 s). `HoverPreview` reecrit : un decodeur, un segment par image, 30 au plus. Piege hls.js : `maxBufferLength`
  ne borne rien si `maxBufferSize` n'est pas a 0. La chauffe au survol (UniversalPlayer) est bornee aussi : 8 par episode.
- **Salon** : un signal de presence toutes les 20 s au lieu de 5, hors ligne apres 50 s au lieu de 12 (`watch2gether/types.ts`).
  Le depart normal reste immediat.
- **Apercus et fiches** : plus rien ne part a la simple vue pendant la lecture (`lib/watch/surLecture.ts`), seulement au survol.
- **Lecteur prouve absent** : pas redemande pendant 10 min dans l'onglet.
- **Repos** : lumieres et plafond tournaient 60 fois par seconde video en pause (`lib/player/boucle.ts`). Vignettes fantomes de la
  liste : immobiles hors de l'ecran. Bouton chapitres : surveille en salon seulement.

## 30/12/2026 (7) - L'assombrissement derriere les boutons, aussi avant la lecture

Sur la vignette, boutons blancs sur blanc (A Silent Voice). Le plafond de lumiere etait bien la, mais calculait une vignette
montree entiere, avec des bandes noires ; elle remplit le cadre (`cover`). Une banniere tres large donnait donc du noir derriere
les boutons, donc rien a baisser. `Plafond.tsx` : `max` au lieu de `min` pour la vignette seule, les autres images sont entieres.

## 30/12/2026 (6) - Images des chapitres : ecran blanc, fondu, coins noirs du menu

Captures de Luc (Black Torch 2, VF).

- **Ecran blanc a 2:00** : blanc entre deux bandes noires. Le controle « y a-t-il quelque chose
  a voir » comptait les bandes ; elles sont retirees avant. Toujours vide : on cherche 6 s plus
  loin, puis au debut des deux morceaux suivants.
- **Fondu rapide** (outro d'Ansembed) : pris pour une suite de coupes, image gardee a moitie
  delavee. Une coupe doit desormais trancher avec les deux images voisines.
- Magasin `as-chapitres-2` : les images deja gardees chez les visiteurs sont refaites.
- **Coins noirs** : Vidstack peint `::-webkit-scrollbar` en noir, visible aux bouts de la notre.
- **Image a cote sur Vidmoly** : il annonce des morceaux de 20 s tout ronds, leur vraie heure
  s'en ecarte jusqu'a 4,7 s. L'heure est ecrite au debut de chaque morceau (PTS, tfdt) : on la
  lit pendant le telechargement et on vise de nouveau (`cale`, `horloge`). Mauvais morceau : on
  arrete apres 16 Ko. Trouve en comparant l'image a la VRAIE video au meme instant ; regarder
  seulement si « elle ressemble a une intro » ne le montrait pas.

## 30/12/2026 (5) - Images des chapitres : un poids maximal, arret net au saut

Luc : « un menu assez secondaire, pas envie qu'il depense trop de requetes ». Mesure jamais
faite avant : **17 a 25 Mo sur Frembed pour 5 images** (1080p a 8 Mbit/s, sans petite qualite),
contre 2 a 2,6 Mo sur Ansembed et Vidmoly.

- Au-dela de 1,5 Mo (`POIDS_MAX`), l'image vient du debut du morceau suivant : quelques
  secondes apres le debut du chapitre au lieu de l'instant exact. Gratuit si deja en cache.
- **fMP4 coupe** : Chrome refuse un morceau dont la table annonce des images absentes, on
  reprenait donc le morceau entier. `lib/watch/coupeMp4.ts` raccourcit la table et retire le
  son. Banc local : 9 -> 1,1 Mo par image, menu pret en 3,3 s au lieu de 17.
- Un saut dans la video coupe les telechargements tout de suite (avant : jusqu'a 0,2 s).
- **AniZone : ce sont SES images** (storyboard.webp, un fichier). Les notres sont impossibles
  la : son serveur interdit de lire les pixels de la video.

## 30/12/2026 (4) - Plus de toute petite bulle au bout de la barre

- Luc : quelques secondes après l'outro ne sont pas « l'épisode ». La règle existait à 5 s pile. Mesuré sur 51 343 relevés : le petit
  écran de fin dure surtout 4 à 7 s, et 2 995 relevés (1 sur 17) tombaient entre 5 et 8 s. Creux à 7 s, puis fins de 10 s (1 461), puis
  aperçus à partir de 14 s. Son choix : **8 s**, au début, à la fin et entre deux génériques.
- `avaleMiettes` (`lib/watch/chapitres.ts`) remplace le calcul écrit deux fois, après le choix du nom et le tri : ils gardent les
  vraies mesures, la base aussi. Barre, boutons, menu Chapitres et télé suivent.

## 30/12/2026 (4) - Images des chapitres : exactes, plus rapides, d'office sur AniZone

Suite de « 29/12/2026 (5) ». Demande de Luc : AniZone d'office, plus precis, bien plus vite,
et **aucun effet** sur la video ni la page (cette regle l'emporte sur les autres).

- **AniZone** : sa planche se charge seule apres 5 s de lecture reelle. Une case est prise
  2,4 a 2,9 s apres le debut de sa tranche de 3 s : le chapitre prend la premiere case prise
  APRES son debut (`lib/watch/planche.ts`). Jusqu'a 3 s d'ecart, c'est le pas de la planche.
- **Autres lecteurs** : premiere image du nouveau plan (`choisitImage`), dans la plus petite
  qualite d'au moins 360 lignes, debut du morceau seulement, analyse dans un fil a part.
  Gardees sur l'appareil : 60 episodes.
- **On renonce sur une machine a la peine.** PC sature (charge 19) : la lecture attendait avec
  36 s d'avance, et on insistait 19 s, 3 coupures. Desormais 5 s de pause a la premiere peine,
  abandon a la deuxieme : menu en texte, les images deja prises servent la fois suivante.
- Mesure sur dev, carte graphique active, apres le lancement : Ansembed 3,5 s, Vidmoly 4,3 a
  9,8 s, Frembed 5,3 s, AniZone 4,4 a 5,8 s. Images perdues : comme sans la fonction.
- **Piege de mesure** : Chrome sans carte graphique perd 35 a 60 % des images tout seul, et une
  compilation en parallele fausse tout. `GPU=1`, un essai a la fois, `uptime` avant.
- Limites : rien sur iPhone et iPad hors AniZone ; Android pas essaye ; Megaplay refuse la
  video quand on insiste, pas de mesure recente.

## 30/12/2026 (3) - Glissement des menus au PC, heure plus grande, pastille centrée

- **Animations des réglages** : absentes chez Luc, dont le PC annonce `prefers-reduced-motion` ; la garde est retirée (court, lancé
  par un clic). Et le retour depuis Vitesse ou Qualité n'en avait aucune : `lib/player/menuRetour.ts` pose `data-retour` sur le menu
  dès qu'une section se ferme, la nôtre ou celle de Vidstack. Vaut aussi pour la bande-annonce.
- **Heure et chapitre** : 16 px au lieu de 14 (18 en plein écran, 14 au doigt). La pastille est dessinée : le « • » de la police a ses
  propres marges. Mesuré : 11 px de chaque côté, du trait du chiffre au trait de la lettre. Le « / » est centré aussi.
- Volume à 0,88.
- **Plafond de lumière** : sur une image très claire, on devinait où il finit. Fondu de 103 px au lieu de 56 (il finit 58 px au-dessus
  de la barre, mais le dernier tiers fait moins de 15 % de l'effet), courbe sans à-coup aux deux bouts.

## 30/12/2026 (2) - Barre toute rouge à 0:00, menus seuls à l'écran, cinq icônes de Luc

- **Barre** : à 0:00, tous les chapitres rouges sauf le premier. Vidstack ne réécrit que les capsules qu'il croit changées : à la fin
  de l'épisode il met tout à 100 % et ne vide ensuite que la première. Il se trompe aussi en reculant d'un chapitre à l'autre (il
  compare des secondes à un pourcentage). `lib/player/barreJuste.ts` recalcule chaque capsule depuis `--slider-fill`.
  **Piège** : corriger seulement les capsules hors lecture ne suffit pas, les écritures arrivent dans n'importe quel ordre.
- **Réglages** : la règle du mobile (une section ouverte est seule) vaut maintenant au PC ; elle a quitté `mobile.css` pour
  `globals.css`. Les lignes Lumières et Automatisation ne restent plus épinglées dans la section de l'autre.
- **Icônes** : volume, muet, lecture, suivant. Volume bas : le haut-parleur de Luc sans la grande onde. Volume réduit, il
  paraissait plus gros que ses voisins (`RETRAIT`). Réglages : roue pleine essayée, Luc est revenu à la roue ajourée.

## 30/12/2026 - Le plafond de lumière, derrière les commandes

- Luc a choisi parmi 20 propositions : l'image baisse un peu derrière les icônes, seulement là où elle est claire. Sa limite : pas
  plus haut que juste au-dessus de la barre de progression, sans ligne nette.
- `Plafond.tsx` : la bande basse de l'image, copiée en 64 x 12 points, mise en gris, retournée, puis **multipliée** avec la vidéo.
  Sous 44 % de clarté on multiplie par 1. La vidéo est dessinée, jamais lue : AniZone aussi. Rien ne tourne commandes cachées.
- Hauteur : la barre est mesurée, le fondu finit 28 px au-dessus (20 sur un petit lecteur), soit 92 px au PC, plein écran compris.
- **Pièges** : Chrome n'applique pas `mix-blend-mode` au résultat d'un `backdrop-filter` (tout devenait blanc de nuit) ; dans
  `.vds-controls`, l'opacité du parent casse le mélange ; sans déborder le clair sur le sombre, un personnage sombre a un halo.
- Bande-annonce : YouTube ne se copie pas, un gris neutre dans la même bande. `darken` y virait le ciel bleu au vert.
- Mesuré : scène de nuit identique au pixel près, rien au-dessus de la bande, 4 niveaux par ligne au plus dans le fondu, même nombre
  d'images avec et sans (PC, et téléphone ralenti quatre fois). Safari et iPhone non essayés.
- Icônes de Luc : réglages, image dans l'image, plein écran et sa sortie. La lueur grise des commandes du bas est retirée.

## 29/12/2026 (5) - Une image par chapitre dans le menu Chapitres, sur tous les lecteurs

- Luc : comme AniZone (qui a sa planche), partout, sans ralentir la vidéo et sans cases vides à l'ouverture.
- `lib/watch/imagesChapitres.ts`, branché dans `StoryboardLayout`. Attend 10 s d'avance, puis prend l'image 2 s après le début du
  chapitre (plus loin si c'est noir). **Toutes ou aucune**, et jamais pendant que le menu est ouvert.
- **Un morceau de vidéo entier pèse 4 à 10 Mo.** Première version : 10 à 32 s d'attente, rien sur Frembed. Maintenant la liste des
  morceaux vient de l'hls.js du lecteur, on coupe le téléchargement dès que l'image y est, et une mini-liste d'un seul morceau
  (`blob:`) la décode. Un morceau chiffré est lu en entier : coupé, il ne se déchiffre pas.
- Mesuré sur dev (Frieren ép. 1, Chrome sans carte graphique), après le lancement : Megaplay 2,4 à 5,6 s, Frembed 4,4 à 4,8 s,
  Ansembed 6,3 s, Vidmoly 8,9 s ; aucune coupure. Banc : `tools/browser-check/chapitres-images.mjs`.
- Une image ratée est redemandée deux fois, espacées. Megaplay refuse parfois la vidéo elle-même (429, avant toute image) : le menu
  reste en texte, ou la page passe seule sur AniZone. **Piège du banc** : `?server=` reste dans l'adresse après ce passage.
- Deux téléchargements à la fois, mais **un seul décodage** : deux de plus que la lecture la faisaient sauter sans carte graphique,
  avec 28 s d'avance chargées. Comparer avec `SANS=1` du banc.
- Pas sur iPhone et iPad (pas essayé : une deuxième vidéo peut y couper la lecture), ni en économie de données.
- Barre blanche dans les menus du lecteur : `scrollbar-width: thin` de Vidstack éteignait notre habillage (`scrollbar.css`).

## 29/12/2026 (4) - Anciennes icônes remises, plus de passage au noir

- Luc : les anciens dessins étaient plus jolis (sous-titres, Chromecast, réglages, image dans l'image, chapitres). Il garde les
  nouveaux pour lecture, suivant et volume. Tracés repris tels quels de l'historique, rangés dans `icones.tsx` (ex-`materialRounded`).
- Chromecast, télécharger et sous-titres : trois dessins donnés par Luc le même jour.
- Les icônes qui passent au noir sur une image claire : refusées. `encre.tsx`, les calques et la mesure au doigt sont supprimés.
- En attendant son choix parmi 20 propositions : blanc avec une lueur large et légère, aucune ombre sur la barre.

## 29/12/2026 (3) - Icônes arrondies, qui passent au noir sur une image claire

- Luc : arrondir les icônes, plus de bordure noire autour, plus d'assombrissement de la barre. Son choix : blanches, noires
  d'elles-mêmes sur une image claire, sans ombre ni fond.
- **À la souris, aucun pixel n'est lu** : l'icône est un masque dans un calque `backdrop-filter: blur(40px) grayscale(1)
  brightness(.74) contrast(120) invert(1)`. Vaut donc aussi pour AniZone et la bande-annonce. Le flou de 40 px donne une seule
  couleur par icône (à 8 px, une icône à cheval sur deux zones était coupée en deux).
- **Piège** : une opacité, un filtre ou un masque sur un PARENT, et le calque ne voit plus la vidéo. Le fondu des commandes est
  porté par chaque élément (`@property --as-vu`).
- Heure et chapitre : un masque ne sait pas découper du texte, `encre.tsx` le recopie dans un `<clipPath>`.
- **Au doigt** : pas de `backdrop-filter` ; clarté mesurée sur 16 x 9 points, 2 fois par seconde, commandes affichées. Pixels interdits
  (AniZone) : blanc avec une lueur diffuse. Safari sur Mac aussi, faute de pouvoir l'essayer.
- Une seule famille d'icônes (Material Rounded) : barre, menus, sauts, bande-annonce.
- Mesuré : 240 images sur 240 avec et sans l'effet, sans carte graphique. **Playwright ne photographie pas `backdrop-filter` dans
  Firefox** : icônes absentes sur la photo, présentes à l'écran (vérifié sous Xvfb).

## 29/12/2026 (2) - La vignette passait avant la première image

- Luc : hors lecture automatique, on voyait la vignette, puis la première image. Règle : la première image, ou la vignette si
  cette image est toute noire, jamais l'une puis l'autre.
- **Cause, vue à la trace** (Tamon ép. 1, AniZone) : `readyState >= 2` dit « décodable », pas « peinte ». Avant la peinture,
  `drawImage` ne dessine rien ; le canvas reste **transparent**, se lit 0/0/0 et passait pour du noir. La vignette se posait 150 ms
  après l'arrivée, sur une vidéo dont personne n'avait vu l'image.
- Le même `drawImage` devient illisible (canvas teinté) une fois l'image peinte : sur un flux sans CORS, « noir » voulait donc
  toujours dire « pas encore peint ».
- `lisImage` rend `rien` dans ce cas et on relit. Un noir demande deux lectures à 300 ms, aussi pour l'image préparée par la fiche.
- Aussi corrigé : noir jugé point par point et non sur une moyenne (un titre sur fond noir comptait comme noir) ; plus de verdict
  « vide » après 8 s sans image ; le blanc n'est plus couvert (remplace la règle du 29/08) ; `as:firstframe:v3`.
- `lib/watch/ouverture.ts` : une décision par montage, sans retour. `check-ouverture.ts` essaie tous les ordres.
- Banc : `tools/browser-check/ouverture-trace.mjs`. 
- **AniZone, pixels illisibles** (Luc, le jour même : Overgeared ép. 1 restait noir). Un canvas teinté interdit la lecture, pas le
  dessin : `lib/watch/cadreOuVignette.ts` calcule « un point dépasse-t-il le seuil ? » en modes de fusion et s'en sert de masque. La
  toile montre l'image ou la vignette, et le code ne sait pas laquelle. Posée jusqu'au lancement ; la lumière suit la même toile.
  Pas sur une reprise sans image préparée : elle montrerait l'image de 0:00.

## 29/12/2026 - Génériques : seulement nos mesures, AniSkip et Anime-Skip retirés

- Luc : « Passer l'intro » à 0:47 sur AniZone (SnK ép. 1), l'intro est à 2:04. C'était AniSkip, pris quand nous n'avions rien.
  Tout est retiré : route `/api/v2/skip`, fournisseurs, durées de la liste d'épisodes, crédits. `check-skips.ts` refuse leur retour.
- **Repli** (`lib/skip/memeDuree.ts`) : un lecteur **prouvé identique** sur cet anime. Même durée à 0,2 s, et au moins deux autres
  épisodes mesurés sur les deux lecteurs dont début et fin tombent à 0,5 s, sans contre-exemple. Sinon rien : « je préfère ne pas avoir
  de timing qu'avoir des timings faux ».
- La première version (deux lecteurs d'accord, durée à 1 s, 3 s vers AniZone) a tenu quelques heures. Luc : une seconde de moins au
  début et deux de plus à la fin décalent tout. Mesuré : 9,8 % des bornes AniZone à plus de 0,5 s. Une durée identique seule ne suffit
  pas non plus (7,6 %). Avec la preuve : 0,3 à 0,6 % selon le lecteur, 0,1 % au plus au-delà de 2 s (rejeu sur 131 000 cas).
- **Piège** : `duration` en base est à l'heure du lecteur ; la durée du fichier, celle d'`episode_runtimes`, est `+ clock_offset` (1,47 s sur AniZone).
- **Piège** : la base est à l'heure du fichier d'origine. Une borne reprise est ramenée à l'heure du lecteur (`- clock_offset`), `pts` nul.
- `Skip.source` vaut `v2` (mesuré ici) ou `meme-duree` (repris) : à regarder avant de compter un épisode comme fini.
- Un appel raté n'est plus retenu comme « rien à passer » pour la session.

## 28/12/2026 (4) - Ansembed servait la vidéo d'un autre anime (76 animes : 29 rebranchés, 47 éteints)

- Trouvé en reprenant les alertes du détecteur OP/ED (#48) : un lecteur qui ne trouve aucun générique là où les autres les trouvent
  tous lit une autre vidéo. Cas les plus vus : Demon Slayer (l'arc du Train servait le Quartier des plaisirs, qui servait le Village
  des forgerons, lui-même éteint), sept films de Ghost in the Shell sur celui de 1995, SAO, Slime, Gundam, Danganronpa 3.
- **Cause** : le vérificateur compte les épisodes, et un film en vaut toujours un. Les correctifs du 01/11 avaient été défaits par la
  garde hors-série de `source/index.js`, qui rejetait même une ligne prouvée ; elle respecte maintenant `manuel` et `alignement`.
- **`tools/anime-sama/correspondances-manuelles.json`** : la liste prouvée, réappliquée chaque nuit par `parite.mjs`. `vers: null` =
  éteint (mieux vaut pas de lecteur qu'un autre anime). `episodes` = dossiers mélangés, écrits dans `as_suite` épisode par épisode.
  Même principe pour voir-anime (`tools/voir-anime/correspondances-manuelles.json`, pages qui réunissent plusieurs animes).
- `parite.mjs` retire aussi une ligne qui partage son panneau avec un anime prouvé, et liste les partages sans preuve.
- Prod : les lignes y agissent tout de suite (base commune) ; la garde corrigée et `as_suite` seulement à la prochaine fusion.

## 28/12/2026 (3) - Plus de trait sombre au bord du lecteur

- Sur une image blanche, un trait d'un pixel (238 au lieu de 250) suivait les bords. Le noir du conteneur et la vidéo sont lissés
  séparément quand le lecteur tombe entre deux pixels. Rogner d'un pixel déplace le trait ; le noir rentre donc de 3 px sous la vidéo.
- Le trait qui reste est dans le fichier (Frieren ep. 1 : première ligne de pixels à 234 contre 250, sur les quatre bords). Un
  agrandissement de 0,4 % le cachait ; annulé, Luc ne veut perdre aucun pixel de vidéo.
- Reproduit puis vérifié sur une page d'essai (5 positions, échelles 1 et 1,25) : plus aucun pixel sombre.

## 28/12/2026 (2) - Plus de voile sur la vidéo quand les commandes s'affichent

- Luc : au PC comme au doigt, l'image garde ses couleurs (mesuré : même pixel, commandes cachées ou montrées). Le dégradé venait de
  Vidstack (`video.css`, `.vds-controls[data-visible]`) ; la variable `--media-controls-bg` d'avant n'était lue par personne.
- Les commandes portent une ombre : boutons, heure, chapitre, barre. Vaut aussi pour la bande-annonce de la fiche.

## 28/12/2026 - Lumières d'ambiance : exactement les couleurs de la vidéo

- Le bleu du ciel différait (Luc) : vidéo (124, 203, 237), lumière (97, 202, 235). Sur un écran annoncé P3, le tampon du moteur
  reçoit la vidéo en sRGB mais se déclare `display-p3` : la conversion d'affichage sature la lumière. `ambilightEngine.ts` force
  `ctxOptions.colorSpace = "srgb"` ; le moteur copié n'est pas modifié.
- **Piège** : le rendu logiciel de Chrome headless ignore l'espace de couleur en WebGL, le défaut n'y paraît pas. Mesurer sur la
  vraie carte (`--use-angle=vulkan --enable-features=Vulkan --ignore-gpu-blocklist`) avec `color-gamut: p3` émulé :
  (94, 206, 241) avant, (124, 203, 237) après.

## 2026-12-28 — anime-sama : un anime en plusieurs dossiers, enfin servi en entier

- `player_map` ne garde qu'un dossier par anime : One Piece perdait Ansembed dès l'épisode 62, D.Gray-man (51 + 52 pour 103) ne
  l'avait jamais. Table `as_suite`, lue avec `player_map`, un morceau par dossier. `getPlayerMapEntry` prend l'épisode ; hors morceau = absent.
- **Une somme exacte ou rien** : un épisode manquant décale tous les suivants. Sagas : un dossier au compte faux est sauté seul, les
  numéros des autres viennent de leur libellé. Rejeu hors base (`parite.mjs --releve`) : aucune des 2 640 autres correspondances ne change, 20 de plus.
- Card Captor Sakura VF numérote ses dossiers à la suite (36-46), la VOSTFR repart de 1 : le premier numéro se lit dans les clés, par langue.
- 42 pages voir-anime reliées une par une (`ancres-manuelles.json`), sans toucher à la règle automatique. Cas refusés : `docs/CORRESPONDANCES.md`.

## 2026-12-27 (2) — Télé : la vidéo n'attend plus le logo, sous-titres sur fond noir

- **Logo** (`intro`, tele.js) : 2,5 s au moins + 0,7 s d'ouverture, alors que la vidéo jouait déjà dessous. Banc : parti 2 967 ms
  après la première image. Il s'efface maintenant dès que `currentTime` avance (`playing` arrive trop tôt sur Chromecast).
  Barres de lumière et volets supprimés. Choix de Luc parmi 30 essais : la vague, immobile une fois arrivée. Vidéo chargée mais en pause : 0,8 s.
- **Sous-titre sur du noir dans la petite télé** : `Repliques` suivait l'heure de la télé sans regarder si l'aperçu avait une image.
  Frembed n'a que du 1080p, l'aperçu arrive en retard. `Direct` prévient (`onImage`) ; image fixe : les sous-titres restent.
- **Page télé par code** : hls.js affichait la piste « Forced » de Frembed par-dessus les nôtres. `renderTextTracksNatively: false`.
- **Départ de la télé lent** (Frieren ép. 1, Ansembed, page télé sur le même PC) : la vidéo d'ici, en pause, continuait à remplir 170 s
  d'avance et prenait la connexion ; le 1er morceau (10 Mo) de la télé arrivait 11 s plus tard, contre 1,3 s seul. `stopLoad` dès la
  connexion, `startLoad` à l'arrêt (UniversalPlayer).
- Bancs : `vite` (page.mjs), `apercu` (tele.mjs), rouges avant.

## 2026-12-27 — Télé : télécommande liée au compte

- **Un iPhone ne peut pas lancer un Chromecast** (aucun navigateur iOS n'a le SDK), mais il peut le commander : la télé entre
  elle-même dans la pièce du compte (`Compte`, worker-tele/src/index.js) et y reste quand l'ordinateur s'en va.
- **Jeton** `salon.role.finit.signature` (`lib/tele/jeton.ts`), 24 h, gardé sur l'appareil : un appel Vercel par jour. Il passe dans le
  sous-protocole du WebSocket, jamais dans l'adresse. Le salon change quand toutes les sessions sont fermées.
- **Chaque appareil connecté garde une ligne endormie** vers la pièce de son compte ; la télé qui arrive s'y annonce. Elle dort chez
  Cloudflare (hibernation), donc ne coûte que sa connexion.
- **Plus de son après une diffusion (27/12)** : la lecture auto coupe le son, lance, puis le rend. Pendant une diffusion, la page remettait
  la vidéo en pause entre les deux : muette pour de bon, et ce muet pouvait être retenu comme un choix. Elle n'essaie plus rien tant
  qu'une télé est là, et tout départ raté rend le son. Scénario `son`.
  Ça n'a pas suffi chez Luc (pas reproduit chez moi) : à l'arrêt, le lecteur rend le son quoi qu'il arrive. Ne pas en excepter
  une télé muette : la page télé dans un onglet jamais cliqué l'est d'office, et c'est le cas de Luc.
- **La vraie cause (27/12, reproduite)** : la page télé dans un onglet caché, jamais cliqué. Chrome n'y charge pas une vidéo sonore ; la page
  annonçait l'épisode, jamais son état, et le téléphone attendait cet état (`prete`). Il se montre maintenant à l'annonce, et la
  page dit `bloque` : on demande le clic. Le banc avait une vidéo **sans son**, que Chrome lance toujours : scénario `cachee`.
- **Toujours pas de barre (27/12)** : la vraie chaîne, avec un compte d'essai sur dev, marche. Restait l'ancien code gardé en mémoire (onglet de
  la télé, app iOS). Les deux se rechargent maintenant seuls (`aJour`, tele.js ; `versionNeuve.ts`). Un refus passager coupait aussi
  la liaison six heures (`RIEN_MS`), et le mode « par cet ordinateur » n'entrait jamais dans la pièce.
- **Oublié au premier envoi : la télé jointe par code** (Luc, « sur mon tel pas de télécommande »). `pieceDuCompte` (tele.js) sert aux deux.
- Un épisode demandé par un téléphone passe par `pm.load` : Google et l'ordinateur le voient comme un envoi normal.
- **Google ferme la page quand le dernier ordinateur se déconnecte** (`stop(11)`, non documenté) : remplacé tant qu'un compte est là.
- **Un seul saut pour des appuis rapprochés** (`SAUT_MS`) : deux sauts de suite bloquaient la vieille clé deux fois.
- `TELE_SECRET` et `NEXT_PUBLIC_CAST_APP_ID` : dev seulement. Sans eux, rien ne change en prod.

## 2026-12-26 (5) — Télé : notre lecteur HLS, sauts plus courts, réglages en plus

- **hls.js remplace le lecteur de Google** sur notre récepteur (`branche`, tele.js). Google croit à un simple fichier
  (`/flux.mp4`) ; quand il pose cette adresse sur `<video>`, on y branche hls.js. `customData.moteur: "google"` rend l'ancien.
- **Mesures, Chromecast 2** (`tools/tele/chrono.mjs`). Saut de ±5 s : 4 à 8 s avec Google, 2 à 4 s avec hls.js. Le reste est le
  décodeur de la clé : 1,3 à 2,4 s même quand tout est déjà chargé, image clé ou non. Inutile d'optimiser le réseau davantage.
- **Départ** : Ansembed et Vidmoly comme avant (4 à 4,5 s), Frembed environ 2 s de plus. `progressive` a gagné 1,5 s sur les
  .ts ; `calme` limite l'avance à 7 s pendant les 3,5 premières secondes, car préparer la suite fige l'image.
- `progressive` fausse l'estimation du débit et passait en 480p : la qualité haute est tenue, l'automatique revient si ça fige.
- **Le saut va droit à notre page** (`va`) : par Google il commençait 0,5 à 0,9 s plus tard. L'aperçu envoie en plus une
  petite image (moins de 31 Ko : le SDK refuse au-delà de 32, sans le dire).
- **Position perdue** : le site lisait l'heure de Google, parfois bloquée au départ. Une seule heure maintenant, celle de notre
  page (`placee`, chromecast.ts).
- **Sous-titres en double** : hls.js affichait la piste « Forced » du flux dans l'aperçu.
- **Megaplay absent depuis une VF** : le panneau ne demandait que la liste VF.

## 2026-12-26 — Lecteurs préférés et interdits

- `aniscroll:lecteurs` `{auto, ordre, interdits}` remplace `preferred_server`, repris une fois en première priorité.
- **La langue d'abord**, puis l'ordre choisi, puis la vitesse mesurée. Un ordre choisi passe avant « celui qui a marché ».
- **Interdit** : ni ouvert, ni préparé, ni sondé, ni montré, sauf en dernier recours (Luc) quand plus rien ne marche.
- La règle existe toujours en trois copies (`langPref.ts`, deux fois `earlySource.ts`) : `check-choix-lecteur.ts` vérifie
  qu'elles donnent la même réponse.

## 2026-12-26 (4) — Pause en quittant l'onglet, plus de glissement pour avancer

- **Glisser de côté ne fait plus rien** (Luc). Le blocage de Vidstack reste (`cote || pinch`) : sans lui, son propre geste revient.
- **« Pause quand tu quittes l'onglet »**, éteint d'office. Rien en image dans l'image ni dans un groupe. Allumé, il coupe
  l'image dans l'image automatique : les deux se contredisent.

## 2026-12-26 (3) — Télé : sous-titres, aperçu synchronisé, position gardée, écran de pause

Mesuré sur le Chromecast 2 de Luc, depuis le vrai site.

- **Frembed repartait à 0:01 quand on y passait en cours d'épisode** : choisir la piste son après le départ relance tout,
  et la télé oubliait la position. La playlist ne garde plus que la bonne langue (`unePiste`, tele.js), rien à choisir ensuite.
- **Position** : la page de lecture réécrivait celle de sa propre vidéo, en pause (`UniversalPlayer`, `surLaTele`). Et la
  télé annonce 0 tant que la vidéo n'est pas placée : la barre y tombait (`attendue`, chromecast.ts).
- **Sous-titres** : fichier rechargé seulement si la piste change ; un réglage de taille se voit en 0,07 à 0,14 s.
  Megaplay ne dit pas la langue de ses pistes, elle est déduite du nom. Forced = 7 lignes, les panneaux.
- **Aperçu** : message `heure` de la télé, chaque seconde et à chaque départ ou arrêt. Écart médian 0,06 à 0,15 s, pire 0,28 s.
- **Anizone par l'ordinateur** : Chrome envoie la vidéo d'origine si nos sous-titres sont coupés (VF). Avec eux, il refilme
  la page : environ 1 Mbit/s, saccadé (mesuré sans carte graphique). Un serveur à nous est écarté : bloqué, et environ 1 Go par épisode.
- **Megaplay** : son hébergeur refuse souvent nos demandes (429, 5 morceaux sur 6 au pire). En cours d'épisode, il peut échouer ou
  rester en chargement. **Pas réglé.**

## 2026-12-26 (2) — Télé : vidéo cachée au changement de lecteur, barre du site, 17 s ramenées à 5

Mesuré sur le Chromecast 2 (2015) de Luc avec [chrono.mjs](../tools/tele/chrono.mjs).

- **Vidéo cachée par l'accueil** : Google annonce la fin de l'ANCIEN épisode (`MEDIA_FINISHED`) pendant que le nouveau
  arrive, et la page remettait l'accueil. Les chargements sont comptés ; une vidéo qui avance n'est jamais cachée.
- **Lenteur** : avec Shaka, cette clé met 4 à 5 s à convertir chaque morceau `.ts` en 1080p, et ignore le débit de départ.
  L'ancien lecteur HLS de Google (`useShakaForHls = false`, sauf appareils Android) : ansembed 12 à 19 s → 4,3 à 5,1 s en
  1080p (2,6 s en 480p), vidmoly > 30 s → 3,4 à 6 s, frembed 5 → 1,3 à 2,7 s, megaplay échec → 2,6 s. Ces durées vont
  jusqu'au « lit » de la télé ; l'image bouge parfois 1 à 3 s après (frembed). **Google retirera ce lecteur un jour.**
- Départ en HD ; en 480p seulement si l'image s'est figée depuis moins d'un jour (`figee`) : le 480p durait 40 s.
- Tenue, ansembed, 2 min : 1080p sans coupure pendant 110 s, puis 480p. Certains morceaux mettent 15 à 20 s à arriver
  sur la clé (1 à 2 s depuis le PC, même réseau) : c'est la clé ou son Wi-Fi. L'avance est alors tombée à 2 s.
- **Megaplay** annonce du H.264 5.0, refusé sans essai : la page annonce 4.1. Son hébergeur limite notre relais (429) :
  un saut peut échouer, le site passe alors à un autre lecteur.
- **Anizone : impossible en direct ici.** Pas de lecteur HLS intégré, et le CORS est réservé à anizone.to.
- vidmoly : son serveur a mis 15 s à répondre une fois ; il passe après frembed parmi les remplaçants.
- L'attente de 2,5 s à la connexion ne vaut plus que pour Anizone ; un lecteur survolé dans le panneau est préparé.
- Piège : essai lancé 1 s après une mise en ligne = ancien HTML + nouveau script, tout échoue. D'où `?v=` dans
  `index.html`, **à augmenter à chaque changement de tele.js ou tele.css**.

## 2026-12-26 — Télé : démarrage plus rapide, Chromecast depuis l'iPhone, récepteur à nous préparé

Luc : belle image en direct, mais la vidéo met longtemps à partir ; Frembed et Anizone ne marchent plus.

- **Démarrage** : la source se cherche dès l'ouverture de la fenêtre (`prepareFlux`), les lecteurs absents de la carte
  passent en dernier, et une télé sans aucune réponse est abandonnée après 12 s au lieu de 25 (une seule fois par
  séance : au-delà, c'est peut-être elle qui est lente). Durées dans le panneau Lecteur, hors prod.
- **Frembed** : 403 pour le lecteur de Google ET pour notre Worker, 200 pour tv.aniscroll.com. En direct, il lui faut
  donc notre récepteur (5 $, une fois). Ses morceaux sont en fMP4 : `Media.fmp4` le dit au Chromecast, on annonçait du TS.
- **Anizone** : réservé à anizone.to par le CORS, refusé au Worker. Notre récepteur dit s'il lit le HLS seul (`sait`) ;
  si oui, la playlist part en `video/mp4`, droit dans la balise. **À essayer sur la vraie télé.**
- **Mode ordinateur** : en y passant, `endCurrentSession(true)` pouvait couper l'image qui venait de prendre la place ;
  c'est maintenant `false` (`quitte`). Soupçon, pas preuve : s'il échoue encore chez Luc, le retirer.
- **Récepteur** (`tele.js`) : Shaka, 30 s d'avance, premier débit = celui tenu la dernière fois. **Pas encore déployé** :
  attend `NEXT_PUBLIC_CAST_APP_ID`, sur dev d'abord (non publié, il n'est visible que des appareils de test).
- **iPhone** (`lib/tele/iphone.ts`) : aucun navigateur d'iOS ne sait diffuser vers un Chromecast. L'app Web Video Cast
  prend l'adresse (`wvc-x-callback://open`). **Jamais essayé sur un vrai iPhone.** Relais privé iCloud : les jetons
  d'ansembed et vidmoly sont liés à l'adresse IP, donc refus possible.
- Bancs : `sourde`, `iphone` dans `tele.mjs` ; présentation et débit dans `page.mjs`.

## 2026-12-25 (nuit, 2) — Chromecast : l'envoi direct devient la règle

Luc : « ça lag énormément, un peu pixelisé », avec tous les lecteurs.

- **Défaut trouvé** : une fois en mode « par cet ordinateur » (Anizone, Frembed), choisir Ansembed ou Vidmoly y
  restait. Tout passait donc par l'image filmée de Chrome (Chromium : 5 Mbit/s et 30 images/s au plus, tampon très
  court). Ces lecteurs repassent maintenant en direct (`repasseDirect`), Chrome redemandant l'appareil une fois.
- Depuis Anizone ou Frembed, un lecteur direct de la même langue part d'abord. L'ordinateur ne se propose seul que si
  la carte n'en a aucun (`sansDirect`), ou s'ils ont tous échoué.
- **Bascule de Chrome** (« media remoting ») : quand la vidéo remplit la page, il envoie le fichier d'origine, sans la
  page donc sans nos sous-titres. `disableRemotePlayback` l'interdit quand nous en dessinons, sinon elle est permise.
- La page télé envoie une `mesure` toutes les 5 s (images perdues, fichier d'origine ou non), lue dans le panneau
  Lecteur. Elle compte ce que l'ordinateur perd, **pas** ce que la télé perd.
- **Pas encore vérifié sur la vraie télé** : si l'envoi direct saccade aussi, limiter à 720p.
- Bancs : `ordi` (retour en direct, liste refermée), `sanshls` (Frembed part en direct), `parcours` (bascule).

## 2026-12-25 (nuit) — La télécommande attend une preuve de la télé

- Elle s'affichait dès la liaison ouverte (`via`) : télé qui refuse, télé éteinte retrouvée après un rechargement,
  télé reliée sans rien lire. Elle attend maintenant `prete` (état PLAYING ou PAUSED du Chromecast, premier message de
  lecture de la page télé, `play()` abouti en AirPlay).
- `loadMedia` de Google aboutit avant que la télé lise : `charge` attend son état, 25 s au plus. Deux silences, ou
  plus de lecteur : liaison coupée, message, la vidéo repart ici.
- Télé partie : 5 s de grâce, puis la télécommande s'efface et revient avec elle. Page rechargée : 20 s pour répondre.
- **Piège** : Chrome mis à jour mais jamais refermé tourne encore sur l'ancienne version (`readlink /proc/PID/exe` dit
  « deleted »). C'est ce qui cachait encore Anizone à Luc.
- **Télé éteinte, Chromecast allumé** (vu chez Luc, 25/12) : l'envoi par l'ordinateur atteint bien l'appareil, qui dit
  lire. Son état ne contient ni `isActiveInput` ni `isStandBy` télé éteinte ; à relire télé allumée. La Presentation
  API, elle, ne donne rien sur l'appareil. `getActiveInputState()` n'existe que pour l'envoi direct.
- Bancs : `preuve`, `refus`, `silence`, `eteinte` dans `tele.mjs`.

## 2026-12-25 — Anizone « disparu », et le lecteur de la télé se choisit

Luc : aucun Anizone pour Overgeared, et très peu sur tout le site.

- **Rien n'avait disparu** : anizone ne se lit qu'en HLS natif, que Chrome a depuis la version 142. Le Chrome du PC
  de Luc est en 140 : `lisibleIci` y retirait tous les chips sans un mot (Firefox aussi). La carte, le CDN et le robot
  allaient bien. Reste à confirmer par Luc, Chrome mis à jour.
- Un chip gris qui expliquait a été essayé puis **retiré par Luc** : on ne montre pas ce que le navigateur ne lit pas.
  Reste la correction : `pickServerForLangs` et l'ouverture de la page prenaient encore anizone en premier choix sur
  ces navigateurs, pour le voir échouer.
- **Panneau Lecteur** (`components/tele/LecteurTele.tsx`) : Multi, VOSTFR, VF, d'après `chargeDispo`. Un choix qui
  échoue revient au précédent, à la même seconde ; un choix réussi est gardé aux épisodes suivants (`Media.voulu`).
- **Anizone sur tv.aniscroll.com et AirPlay** : playlist à une langue (`masterUnePiste`), .ass converti en VTT par
  `/st.vtt` (effets de style perdus). La page annonce si elle lit le HLS (`sait`) ; LG d'avant webOS 4 : non.
  Vu avec Chrome 159 sur un vrai épisode ; `tools/tele/page.mjs`, scénario `anizone`, `RESEAU=1`.
- **« Par cet ordinateur »** (`lib/tele/ordinateur.ts`, Presentation API) : Chrome ouvre notre page télé hors écran et
  l'envoie au Chromecast, seul moyen d'y lire frembed et anizone sans compte Google. Une seule entrée « Chromecast » : `parOrdinateur`
  choisit la voie. Lu dans Chromium 159 : une page https ordinaire est acceptée, le son est capturé et la lecture part
  sans appui (`presentation_receiver`). **Jamais vu sur un vrai Chromecast** : à retirer s'il échoue chez Luc.

## 2026-12-25 — La diffusion sur télé, refaite

**Cause** : `requestCast` ouvrait une séance Chromecast et s'arrêtait là. Aucun `loadMedia` dans le dépôt : la télé
restait sur l'écran de Google.

- `lib/tele/` : un état hors de React, trois transports à la même interface (`chromecast.ts`, `code.ts`,
  `airplay.ts`), `seance.ts` au-dessus. `source.ts` choisit un lecteur que la télé sait lire (champ `tele` de `lib/lecteurs.json`), même langue.
- **frembed refuse le lecteur de Google** (403 si Origin ou Referer = www.gstatic.com) et accepte tv.aniscroll.com ;
  anizone n'accepte que son site. Mesures : `tools/tele/mesure.py`.
- `worker-tele/` : tv.aniscroll.com, voir son README.
- Le SDK de Google ne se charge que dans le lecteur, ou si une séance était ouverte (`aniscroll.tele.active`).
- La télé tait son heure tant qu'elle n'est pas à la seconde de départ : sinon 0:00 partait dans la progression.
- Bancs : `tools/browser-check/tele.mjs` (faux Chromecast), `tools/tele/relais.mjs`, `page.mjs`, `airplay.mjs`.
  **Rien n'a été essayé sur une vraie télé, un vrai Chromecast ni un appareil Apple.**
- AirPlay : les sous-titres sont glissés dans la playlist par le Worker (`/airplay.m3u8`), calés par `X-TIMESTAMP-MAP`.
- La souris de la carte réduite s'écoute sur la fenêtre : rapide, elle sort de la carte avant le premier mouvement.

## 25/12/2026 : une panne ne vide plus la base, et le catalogue se revérifie seul

Luc : « un épisode sur cent, c'est logique ; cent d'un coup, là ça devient bizarre ».

- **`tools/sondes/credible.mjs`**, pour la veille, les copies et anizone : ce qui marchait n'est retiré
  qu'au second échec, 6 h après le premier. Si 20 épisodes d'au moins 5 animés tombent et que cela fait
  plus de 15 % des contrôles des 3 derniers jours, rien n'est retiré : un ticket (`alerte.mjs`), un rappel
  à 3 jours. Doutes en base (`doutes_lecteurs`), donc communs à toutes les machines.
- **Page vide ou amputée de moitié** chez anime-sama / voir-anime : même règle, la ligne est gardée.
- **anizone** n'était jamais relu : `seed.mjs` relit les épisodes de plus de 20 jours, 220 par passage.
- **Durées megaplay et frembed à l'arrêt** : elles n'étaient lues qu'en contrôlant un lecteur, et le
  premier tour était fini. Un lecteur vérifié sans durée redevient « dû » ; une durée megaplay de plus de
  30 jours est relue. File du CDN pleine : on attend au lieu de reporter.
- **vidmoly n'était pas en panne** : ses liens avaient été contrôlés juste avant l'ajout des durées et
  reviennent tous les 14 jours.
- **Échéances étalées** (20 à 40 jours) : rempli en une nuit, tout redevenait dû la même nuit.
- **Un tour complet par jour** au lieu de douze : chacun relisait `ep_hosts` en entier pour rien.
- Contrôle : `tools/checks/check-credible.mjs`.

## 19/12/2026 (nuit) : une VOSTFR de frembed affichée en « VF » (Ragna Crimson)

Luc : ép. 3 en VF, son japonais. Le fichier n'a qu'une piste son sans langue, l'API l'étiquette
« Premium » tout court, et une étiquette muette se lisait « français ».

- Règle (`lib/watch/frembedAudio.js`) : piste UNIQUE de langue inconnue + sous-titres français
  complets + pas de « VF » dans le nom = VOSTFR. Test : `tools/checks/check-frembed-audio.ts`.
- Passée sur les 26 043 réponses de `frembed_ep` : 14 épisodes corrigés, tous de Ragna Crimson ; les
  203 vraies VF à piste inconnue s'appellent « Premium VF » et n'ont pas de sous-titres.
- **Piège** : la carte relit les lignes SANS l'étiquette. Garde côté VF seulement, sinon ~120 titres
  VO à piste muette disparaissaient.
- Clé `src:v15f3`. La prod garde l'ancienne règle jusqu'à la prochaine release.

## 19/12/2026 (soir) : série terminée à 0, vidéo prête à la position gardée

- **Série terminée = départ à 0** (Luc), sauf « En revisionnage ». Règle dans `getResumeTime`
  (lib/watch/progress.ts) ; les ids viennent de `aniscroll.finies`, tenue par lib/list/finies.ts
  (liste locale puis copie AniList) ; le script du `<head>` lit la même clé. La séance en cours
  garde sa place : épisode déjà lu dans la page (position du lecteur, pas celle de la base, qui
  n'est réécrite qu'après une minute) ou position de moins de 30 min. Rien n'est effacé.
- **Pourquoi une reprise était lente** (mesuré sur dev, 0 contre 300 s) :
  - clic rapide : le lecteur demandait le segment, la chaîne le redemandait 4 ms après, deux
    téléchargements se partageaient le débit (une fois 10,4 s). `chezLecteur` (segmentPreload) :
    ce que le lecteur télécharge n'est plus demandé à côté ;
  - épisode suivant, flux direct (frembed, megaplay, anizone), à 0 comme en reprise : `hlsData`
    survit un rendu au changement d'épisode, le lecteur du 10 se montait avec le flux du 9 et
    JETAIT la vidéo cachée du 10, prête. `hlsCleRef` dit à qui est le flux ;
  - `prendsVideo` rend la même vidéo si React rejoue le premier rendu (sinon 300 s → 0) ;
  - position arrivée après coup (connexion) : la chaîne se refait sur `cloudPullDone` ;
  - anizone : le son part en parallèle aussi en reprise (Chrome lit 00000 et 00001 d'abord).
  Non corrigé, car sans effet mesuré : segment demandé dès la playlist devinée (elle arrive en
  même temps que le master) ; déplacer une vidéo cachée au lieu de la refaire.
- **Affiches grises (admin)** : retirées le jour même à la demande de Luc (code du commit b874ab12).
- Pilotes : `lecture-regles.mjs` (13 cas), `REPRISE=` dans `clic-video.mjs`.

## 15/12/2026 (soir) : étage 5, la chauffe du site au survol — plan lecture rapide

Plan complet : [docs/LECTURE-RAPIDE-PLAN.md](../docs/LECTURE-RAPIDE-PLAN.md) (règle n°1 :
aucune perte de qualité ; on respecte les limites des hôtes).

- **Étage 4 avec lecteur imposé** : `?server=<id>` (point 0 du choix de la page) impose le
  lecteur pour ce chargement sans rien épingler. Étapes relues dans le minutage réseau
  (tampon de `performance` porté à 3000 entrées, la vraie page le remplissait). Vraie page :
  ~1,2 s perdues entre l'adresse reçue et le début du chargement du lecteur (frembed,
  vidmoly, megaplay) ; anizone y va plus vite que l'étage 3 grâce au script du `<head>`.
- **Étage 5** (lib/lab/etage5.ts) = étage 3 + ce que la fiche fait déjà, lancé au SURVOL
  (80 ms) ou à l'appui : `warmChain([lecteur], { plein })` (carte et /source en course,
  extraction, manifestes et 1er segment en mémoire, `<video>` cachée + instance hls.js) ;
  au clic, BancVidstack la reprend comme UniversalPlayer (`prendsVideo`, `donneHls`,
  `rejoue`). Une chauffe à la fois ; sortie sans clic → jetée après 1,5 s. Le site avait
  déjà `testBandwidth: false`, `startFragPrefetch`, progressif pour megaplay/vidmoly/ansembed.
- **Phase 0 (pilote CDP : DNS, connexion, TLS, attente, téléchargement, protocole)** :
  - frembed : 1er segment **15,5 Mo** en 1080p, réponse en 66-125 ms puis ~11 Mo/s :
    c'est du DÉBIT, pas un serveur lent. fMP4 d'un bloc : pas de décodage progressif.
  - **/source à froid : 0,7 à 2,0 s** (frembed, megaplay), dont `app;dur=223` : le reste est
    le trajet Cloudflare → Vercel (fonction à `dub1`, Dublin) et les démarrages à froid.
  - ansembed : CDN vmpx en **HTTP/1.1** (connexion + TLS ~170 ms à chaque nouvelle) ;
    l'étage 3 y ouvrait deux connexions pour le même master.
  - anizone : h3, rapide ; Chrome natif attend le **2e segment** (son et image) avant la
    1re image, et une requête en vol ne se partage pas (00000.ts téléchargé deux fois si
    préchargé en même temps que la vidéo cachée).
- **Mesures (1re image en ms depuis le clic, épisodes jamais ouverts)** :

  | lecteur | ét. 3 | ét. 5 clic sec | ét. 5 survol 300 ms | ét. 5 survol 1 s |
  | --- | --: | --: | --: | --: |
  | frembed | 2744-4564 | 2661 | 1541 | **860** |
  | megaplay | 2121-2612 | 1855 | **1057** | 1221 (/source 1,1 s) |
  | ansembed | 1458-2230 | 2298 | 1406 | **918** |
  | anizone | 1708-1775 | 1829 | 1227-1629 | — |

  Qualité 1080p partout, sauf anizone : 720p ou 1080p selon `natifHaut()`, qui lit
  `navigator.connection.downlink` une fois par page — estimation grossière en début de page
  (même machine : 720p puis 1080p). Défaut du SITE, à trancher par Luc.
- **Ce qui reste** : /source à froid (0,7-2 s) domine dès que le survol est court → phase 3
  (plus d'adresses dans la carte, /source au plus près). Puis la chaîne après /source :
  ansembed 0,6 s (extraction + HTTP/1.1), megaplay 0,85 s (Worker). frembed : le segment
  de 15 Mo ne se raccourcit pas sans baisser la qualité ; seul un survol plus long l'absorbe.
  Vu une fois : ~390 ms de fil principal bloqué entre « flux prêt » et la reprise (frembed).

## 15/12/2026 : banc de lecture par étages, du clic à la 1re image sans la fiche

- **Le banc** : `/fr/lab/lecture` (liste de 15 animes, un bouton par lecteur) puis
  `/fr/lab/lecture/voir` (une `<video>` nue). Le clic lance la résolution puis change de page
  par le routeur. Étage 0 = `/source` + hls.js d'usine ; 1 = + carte (`/availability`) ;
  2 = + `configHls` et plancher 720p. Code isolé dans lib/lab/bancLecture.ts, rien du site ne
  l'importe. Pilote : `node tools/browser-check/banc-lecture.mjs <etage> <id:ep:lecteur>...`
  (ferme la fenêtre du changelog, attend l'hydratation, sinon le clic tombe dans le vide).
- **Mesures (dev, profil neuf, épisodes jamais ouverts, 1re image en ms depuis le clic)** :

  | lecteur | ét. 0 | ét. 1 | ét. 2 |
  | --- | --: | --: | --: |
  | anizone-vo | 2663 | 1667 | 1751 |
  | frembed-vo | 3333 | 4815 | 4316 |
  | vidmoly-vo | 2604 | 1841 | 2688 |
  | ansembed-vo | 3423 | 3033 | 2872 |
  | megaplay | 2369 | 1844 | 2326 |

- **Ce qui coûte, dans l'ordre** :
  1. **`/api/v2/source`** : 0,5 à 1,3 s à chaque clic quand la carte n'a pas l'adresse
     (frembed, ansembed, megaplay : adresses à jeton). La carte coûte 0,3 à 0,5 s et
     l'évite pour anizone et vidmoly. Le banc enchaîne carte puis `/source` ; le site les
     fait courir ensemble (`ouCarte`).
  2. **Premier segment** : frembed 1,6 à 2,5 s (gros `00001.m4s`, la vidéo attend sa fin),
     ansembed 1,3 à 1,7 s, vidmoly 0,8 à 1,7 s en 1080p, megaplay 0,8 s par le Worker,
     anizone 0,4 à 0,6 s.
  3. **anizone natif** : Chrome enchaîne playlist vidéo → segment vidéo → playlist son →
     segment son, un à la fois (~1,3 s). Les tirer ensemble au clic (`prechargeNatif`) devrait
     en rendre la moitié.
  4. Extraction vidmoly/ansembed : page d'embed 0,2 à 0,27 s ; le master et la playlist de
     niveau partent DEUX fois en parallèle (extracteur + hls.js), sans coût en temps.
  5. Négligeables : changement de page 25 à 65 ms ; hls.js chargé en parallèle.
- **`configHls` (étage 2) ne change rien de net** : le départ en qualité max prend le
  segment 1080p de vidmoly (1,7 s contre 0,77 s en `_l` à l'étage 0). C'est le choix de Luc
  (qualité d'abord).
- **Étage 3 (Vidstack nu)** : anizone 2161, frembed 3569, vidmoly 1579, megaplay 2197 ms. Le
  moteur du lecteur n'ajoute rien de mesurable.
- **Étage 4 (vraie page, lecteur choisi par le site, VF sur profil neuf)** : 1623 à 3821 ms à
  froid. Un clic y lance **8 `/source`** (anizone, frembed, ansembed, megaplay, VF et VO)
  pour les chips, plus `runtimes` (0,6 s) et `preview` (0,67 s). Un essai (Spy x Family) sans
  image en 30 s ; rejoué, 1472 ms : l'observateur suit maintenant toutes les `<video>` du
  lecteur, en cas de bascule.
- **Le cache faussait tout** (Luc : 8 s puis 200 ms sur le même épisode, Ctrl+Maj+R
  compris). Le cache HTTP de Chrome est partitionné par site : `Clear-Site-Data: "cache"`
  ne vide que notre origine, laisse les fichiers des CDN, et bloque la page plusieurs
  secondes. Essayé puis retiré. À la place : hls.js du banc passe par `FetchLoader` en
  `no-store`, `/source` et la carte aussi (case « vidéo à froid ») ; retour sur la liste =
  rechargement (mémoire JS) + caches d'API du service worker + mémoires de lecture (débit,
  classement, dernier lecteur, échecs). Le natif (anizone) et l'étage 4 échappent à la page :
  le pilote CDP fait `Network.clearBrowserCache` avant chaque essai. Reste, inévitable : le
  CDN de l'hôte et le bord de Vercel ont l'épisode chaud au second passage (971 contre
  2385 ms sur frembed), et Chrome réutilise ses connexions.

## 14/12/2026 (soir) : les sauts de 5 s sur anizone

- **Cause** : le lecteur HLS natif de Chrome garde ~10 s d'avance et charge un fichier à la
  fois. Au troisième appui on attend le réseau (0,8 à 1,4 s). hls.js en a 60 s ; ici le
  CORS l'interdit et le natif ne se règle pas.
- **`suisNatif`** (lib/watch/nativeHls.ts) : `PerformanceObserver` nomme les segments que le
  lecteur vient de charger ; on range les 8 suivants et le précédent dans le cache HTTP
  (`no-cors`, avec identifiants). `aniscroll:natifAvance = "0"` coupe. Rien sur Safari.
- **Trois pièges mesurés** (`tools/browser-check/natif-saut.mjs`, `DEBIT=5`) :
  - préchargement lancé tout de suite : à 5 Mbit/s la lecture ne partait plus. On attend que
    le lecteur ait deux segments de chaque piste ;
  - ligne lente : précharger ajoutait des sauts de 5 à 9 s. Un essai, et si un segment prend
    plus de 1,6 s on s'abstient 5 min ;
  - `fetch` opaque : `blob()` revient vide aussitôt, la fin réelle est celle que donne
    l'observateur.
- **Vrai lecteur, sur dev** (`PAS=5 saut-trace.mjs`, 8 sauts de chaque côté) : 20792 sans
  77 à 1 078 ms et roue de 0,7 s ; avec 71 à 297 ms, aucune roue. Vidmoly : 113 à 366 ms.
  Sur un épisode déjà au bord du CDN (105156), l'écart est faible.
- **Reste** : 50 à 300 ms de décodage (une image clé tous les 5 à 10 s chez eux), et ~2 s
  pour un clic lointain sur la barre (numéro du segment inconnu).

## 14/12/2026 : les copies à l'heure, et plus d'attente inutile de /source

- **Les crons marchaient, mais en retard.** GitHub lance la copie de 3 h 17 UTC entre
  11 h 30 et 19 h 40, et `anizone-seed` 1 à 2 fois par jour au lieu de 24. Le dernier
  épisode sorti des séries en cours n'avait une adresse prête que pour 39 titres
  sur 49 (99 % sur les titres populaires).
- **Option `frais`** (`anime-sama-parite.yml`) : `tools/veille-lecteurs/retards.mjs`
  compare AniList aux copies (~6 lignes Turso par titre), puis `copie.mjs
  --panneaux` et `--slugs` ne relisent que les retardataires. Premier rattrapage :
  +130 épisodes, 269 requêtes Worker, 39 -> 44 sur 49.
- **Horaires** : c'est le Worker `aniscroll-veille` qui doit lancer (`toutes` à 3 h 10,
  `frais` toutes les 2 h, anizone toutes les 3 h). Le `schedule` GitHub reste en
  secours et s'arrête si la copie a moins de 18 h (`deja-fait.mjs`, qui lit « (toutes) »
  dans le `run-name`).
- **~40 000 liens anime-sama sur 61 552 jamais contrôlés** : vingt machines demandaient
  `lien.php` ensemble par le même Worker et se faisaient refuser. Seul, sans se
  presser : 40 sur 40. D'où `tools/anime-sama/apprendre.mjs` (2 800 par nuit, populaires
  d'abord, arrêt après 5 refus). La copie n'en demande plus que 10 par machine.
- **`ouCarte`** (`sourcePrefetch.ts`) : /source (0,8 à 2 s) partait si la carte tardait de
  150 ms, et on attendait sa réponse même quand la carte arrivait avant. Le premier
  des deux gagne. Une adresse de la carte n'est jamais rangée en mémoire : morte, elle
  serait relue en boucle.
- **La carte part à l'ouverture de la pop-up** (`devanceLecture`) : elle attendait toute
  la fiche. Demandée à +27-45 ms, au lieu de +45-850 ms.
- **Sans ordre de langues choisi (première visite)**, le classement ignorait la carte :
  ansembed VF, anizone puis megaplay étaient attendus avec l'adresse d'un voir-anime en
  main (20646 : 2 s perdues). Corrigé dans `candidatsDe` et la page de lecture ; et la
  carte dit ansembed VF absent quand la fiche anime-sama copiée n'a aucune VF (39 verdicts
  de visiteurs sur 39 d'accord ; 1 253 titres). Pas fait pour anizone : c'est l'appel à
  /source qui fait découvrir ses titres.
- **Lecteur par défaut inconnu de la carte** : il passe après ceux qu'elle connaît. 7593 :
  vidéo prête à 2,5 s, page bloquée jusqu'à 3,8 s par le « non » d'ansembed.
- **Mesure** (`clic-video.mjs`, pop-up, clic à 1 s, sans ordre de langues, titres jamais
  ouverts, peu de cas) : 1re image 1 030 ms de médiane au départ (6 titres), 440 ms à la
  fin (7 titres, pire cas 1,8 s). `TOUT=<fichier>` sort la chronologie complète.
- **Essayé et retiré : deux lecteurs sûrs lancés ensemble** après 1,2 s. Aucun gain visible
  sur 16 titres.
- **Carte sans aucune adresse** : relue après 30 min, plus 6 h.

## 12/12/2026 (fin de soiree) : la carte des lecteurs, tiree des copies nocturnes

- **Le probleme** : le site ne connaissait les lecteurs que de 34 episodes
  (`ep_hosts`, rempli par les visiteurs). Ailleurs il en ouvrait un au hasard.
  Les copies `as_panneau`, `va_page`, `anizone_ep` savaient deja (ep. 1 du top
  100 : 100/100).
- **`lib/db/carteLecteurs.ts`** : `ok` / `probable` / `absent` + `sources` (la
  reponse de /source quand elle est stable et sans jeton). Le verdict le plus
  RECENT gagne entre copie et visiteur. Servie par `/api/v2/availability` et par le
  rendu serveur (250 ms au plus). `aniscroll:carte = "0"` coupe cote navigateur.
  Justesse : 32 adresses sur 32 identiques au resolveur.
- **Deux pieges trouves par la mesure** : le client Turso envoie les nombres en
  REELS (`'$."' || 37` cherche « 37.0 » : `CAST`) ; sans `+` ni `CROSS JOIN`,
  9 222 lignes lues par appel au lieu de 7 (plafonds dans query-cost.mjs).
- **Classement** : un lecteur sur passe devant un `probable` de sa langue, sauf
  frembed (au catalogue il repond, et vite).
- **/source ansembed lit la copie** (`lienAnsembedCopie`) avant anime-sama.
- **anizone « pas encore copie »** repond `provisoire` : plus jamais publie absent.
- **Embed refuse par l'hote** (404, 503 « Video Processing ») : lecteur suivant, plus
  l'iframe. Beyond the Boundary ep. 1 restait sans image.
- **Echecs de lecture** retenus 30 min par episode (`lib/prefs/echecsLecture.ts`).
- **veille-lecteurs** cassee depuis le 12/12 (`DISPO_VERSION` a change de fichier).
- **Mesures** (clic 1 s apres la pop-up, titres jamais ouverts, lots differents) :
  avant 1,2 / 1,8 / 2,3 s et un titre sans image ; apres, 8 titres : 0,20 / 0,21 /
  0,65 / 1,1 / 1,3 / 1,6 / 2,8 / 7,7 s (mediane 1,2 s).
- **Piste** : quand deux lecteurs surs existent dans la langue, demander les deux
  manifestes et garder celui qui repond le premier.
- **Reste lent** : un fichier vidmoly peu vu met 3 a 8 s a sortir de son CDN (premier
  acces), et anizone 1080p sur mobile 4G ~7 s (identique carte coupee).

## 12/12/2026 (nuit) : video preparee plus tot, vidmoly qui repartait, anime-sama.tv

- **Accueil** : « Regarder » du heros est un lien (`data-regarder`), prepare au
  survol (80 ms) comme la fiche. Survol d'une carte >= 250 ms : adresse de source
  et manifeste, jamais de video (`devineLecture`, 10 animes par page ;
  `aniscroll:survolSource = "0"` coupe).
- **Lecteurs suivants resolus en meme temps** quand l'instantane ne connait pas le
  lecteur ; un lecteur pris par la page qui repond 503 cede sans attendre.
- **`as_lien`** (Turso) : l'adresse derriere `lien.php`, gardee 14 j et servie meme
  perimee si anime-sama refuse (429 pendant la copie nocturne). Semis :
  `tools/anime-sama/semer-liens.mjs`. Accueil : 3,9-5,2 s -> 2,2-3 s a froid.
- **`pages/_error.tsx`** : erreur cote navigateur = un rechargement, 1 fois / 5 min.
- **vidmoly repartait ~1 s apres la premiere image**, deux causes :
  - une source redonnee a l'identique relancait l'extraction (`embedServiRef`) ;
  - hls.js relit `config.progressive` a chaque MORCEAU. Le couper pendant qu'un
    segment arrive jette la fin de chaque morceau (« TS packets do not start with
    0x47 »), puis `recoverMediaError`. Rejoue hors ligne sur le vrai segment : 0
    erreur sans coupure, 11 avec. `coupeProgressif` attend la fin du segment.
- **Deux hls.js a la fois** : si le lecteur se monte avant la video cachee, la fiche
  n'en fabrique plus une seconde (`sansGardee`, lib/watch/videoGardee).
- **anime-sama.to -> anime-sama.tv** partout (site, copie, detecteur). Le domaine
  tourne ; reference officielle : https://anime-sama.pw/. Le Worker accepte deja
  toute extension.

## 12/12/2026 (soir) : « Regarder » de l'accueil plantait, volume a 100 % au depart

- **Accueil -> « Regarder » = page d'erreur.** Pas un 404 : sans fiche en memoire,
  `watchInstant` depose `info: null`, et la source arrive desormais avant l'info ;
  `playerNode` lisait `info.id`. Il prend maintenant `info?.id ?? Number(aniId)`.
- **Volume.** La restauration s'accroche par sondage (250 ms) : une video deja
  prete partait a 1.00 pendant 115 ms (mesure, reglage a 0.3). Pose maintenant
  dans `onProviderSetup` et avant le `play()` automatique (`volumeGarde`).
- Verifie sur dev : accueil (Overgeared ep. 1, ansembed) et fiche (anizone),
  0.30 du debut a la fin, image a 80 ms (clic 3 s apres la pop-up).

## 2026-12-25 — Un épisode lent à cause de son serveur (compris, rien de changé)

Heavy Knight 8 en VF : 0,2 à 2 Mbit/s chez `prx-de-w-3`, 50 sur Blue Box 5 (`prx-fr-t-2`), même lecteur, même
connexion. Le 1080p en demande 3 à 6, et il n'existe que du 1080p et du 480p : avec le plancher à 720p (01/11),
la lecture part, mais tard. Anime-sama passe parce que son lecteur peut partir en 480p.

- Essayé puis **retiré le même jour** (Luc) : quitter le lecteur lent ou descendre en 480p. Le choix automatique du
  lecteur reste tel quel ; ne rien ajouter de propre à un serveur sans le demander.

## 2026-12-25 — La langue se choisit sur la fiche (Sub / VF)

- **Une préférence par animé** (`lib/prefs/animeLangPref.ts`), au-dessus de l'ordre général. Le filtre est
  DANS `getAnimeServer`, `getAnimeHost` et `getPinnedServer` : tous leurs lecteurs en héritent, et un
  lecteur retenu dans l'autre langue ne passe plus devant.
- **Même règle recopiée dans `earlySource`** (fonction et script du `<head>`) : la changer dans les deux.
- **`earlyPick` n'est pas écrit** quand un animé a sa langue : l'ordre d'une série deviendrait celui de toutes.
- **Lecteur prouvé pour un autre épisode** : la fiche prépare l'épisode suivant (peut-être sans VF, donc en Sub)
  et on en clique un autre, qui en a une. `contreSaLangue` l'écarte.
- **La VF par épisode** vient des copies (`lib/db/languesAnime.ts`, `/api/v2/langues`, au bord 6 h). Sinon du
  catalogue des doublages, par animé entier : on n'écrit alors rien sur les épisodes.
- L'ancien bouton « Sub / Dub » de la fiche ouvrait le doublage ANGLAIS de megaplay ; il est remplacé.

## 2026-11-27 — Chantier vitesse des lecteurs : progressif ansembed, prechauffage Worker repare, Workers Caching

Demande de Luc : lecteurs « le plus rapides possible sans les casser », qualite inchangee (depart au
plus haut, plancher 720p, reconfirme deux fois). Banc `player-timeline.mjs` sur dev, Frieren ep1,
**medianes de 3 passages** espaces, avant/apres. « clic → image » = du <video> a la 1re image (sans
la page, froide apres chaque deploiement).

| Serveur | clic → image | saut +5 min | saut −2 min |
|---|---|---|---|
| ansembed (defaut) | 2,34 → **0,61 s** | 1,68 → **1,12 s** | 1,30 → **0,62 s** |
| voiranime-vidmoly | 0,56 → 0,66 s | 2,54 → 2,21 s | 1,35 → **0,31 s** |
| frembed | 1,17 → 1,20 s | 0,73 → 0,71 s | 0,86 → **0,55 s** |

- **Le banc mesurait le mauvais <video>** : sur un profil neuf, la popup des nouveautes (apercu.mp4)
  monte un <video> avant le lecteur → « EN PAUSE », sauts sans image. Il vise `[data-media-player] video`.
- **Mode progressif sur ansembed** (memes segments TS ~10 Mo que vidmoly-va) : le gros du gain.
- **hls.js 1.7.4** (#8058 morceaux progressifs, #8125 stopLoad, #8115 fragment de depart annule).
- **La video de la popup des nouveautes (2,7 Mo) attend la 1re image** : elle partait avec seg-1.
- **Preconnect en en-tete `Link`** sur la page de lecture + **Early Hints active** (Speed → Settings) ;
  plus de connexion vers sibnet (mort).
- **Prechauffage du Worker : il ne marchait pas.** `fetch(rewrite(abs)+"&warm=")` vers son propre
  domaine n'entre pas dans le Worker (Cloudflare) : rien en cache, et des 522 `edgeWorkerFetch` vers
  une origine inexistante. Il tire maintenant 6 segments (hors les 8 premiers, 2 s apres) depuis
  l'amont sous la cle du lecteur — verifie `HIT`. Le master ne chauffe plus (il chauffait la variante
  BASSE quand hls.js joue la haute). `cdnMegaplay` ne bloque plus une playlist.
- **Workers Caching** (cache DEVANT le Worker, gratuit) sur le Worker de test `proxy-dev.aniscroll.com`
  (`--env dev`, NEXT_PUBLIC_PROXY_BASE du projet dev) : des le 2e passage 34-43 segments megaplay sur
  ~100 servis sans executer le Worker. Toute reponse sans Cache-Control → `no-store` (sinon 410 garde
  3 min), suppression d'un import → `ctx.cache.purge`. Prepare en prod dans wrangler.toml.
- **Rejete apres mesure** :
  - chargeur de segments en Range paralleles (`fLoader`) : carte `debit-connexions.mjs` → vmpx
    (ansembed) PAS bride par connexion (le cumul baisse), frembed +58 % a 4, vmbox +30 % a 2 ; mais en
    lecteur, 88 erreurs sur frembed et saut +5 min a 6,5 s sur vidmoly. Retire. Piege : ces CDN
    rendent 206 sans exposer `Content-Range` (CORS) ;
  - megaplay sans le Worker : 403 sans referer `megaplay.buzz` ;
  - Video.js 10 : Vidstack pese 105 Ko gz au plus, gain ≤ ~50 Ko, meme hls.js dessous ;
  - P2P, prerender (Speed Brain), Rocket Loader (retarderait EARLY_SOURCE_SCRIPT).
- **Saut arriere sans image sur voiranime-vidmoly (1 sur 6), CORRIGE** : trace par le nouvel outil
  `saut-trace.mjs` (chaque ecriture de currentTime avec sa pile, evenements video, `hls-error`) →
  « audio SourceBuffer error. MediaSource readyState: ended » apres le saut, MediaSource recree en
  boucle en reculant (seg 11, 9, 7, 6…), 4 reprises puis bascule de serveur. Cause : le mode
  progressif. Sans lui apres le 1er segment : 0 rate sur 15, saut +5 min 1,4 s au lieu de 2,2 s,
  1re image intacte (0,55 s). ansembed garde le progressif (saut arriere plus rapide, 0 echec en 15).
  Filet pour tous : a la 1re erreur de tampon, `hls.config.progressive = false` pour la session.
- Les 26 000 « 504 » de proxy.aniscroll.com du tableau admin sont des operations de **cache interne**
  du Worker (`requestSource = edgeWorkerCacheAPI`), invisibles des spectateurs (pic de 20 032 le
  27/11 a 12 h UTC) ; a revoir apres Workers Caching en prod.

## 2026-11-25 — Anizone sur dev : 403 aux IP de Vercel, servi depuis Turso

Sur dev.aniscroll.com, Frieren ep 1 retombait sur Frembed (« Anizone n'a pas repondu »), alors que
:3123 jouait. `/api/v2/source?server=anizone…` → 503 `anizone page 403`. Mesure : la page d'episode
repond **403 a Vercel ET au Worker**, 200 depuis la connexion de Luc avec les MEMES en-tetes (ceux
du Worker rejoues) — blocage par IP, pas par en-tetes. Le CDN `seiryuu` refuse aussi Vercel (relais
des sous-titres → 502). anizone.to n'a pas de CORS : le navigateur ne peut pas lire la page non plus.

- **Ce qu'on tire d'anizone est stable** : `seiryuu.vid-cdn.xyz/<uuid>/master.m3u8` et
  `/<uuid>/subtitles/N_fr.ass`, sans jeton. Lu UNE fois depuis une IP acceptee, range en base cache :
  `anizone_ep` (slug, ep → src, sous-titres, master demonte, pistes son) et `anizone_sub` (texte des
  .ass **fr et en seulement** : tous ≈ 450 Ko/episode ; fr+en ≈ 80 Ko).
- `lib/anizone/core.mjs` : lecture de l'hote + stockage, sans alias, partage par le site et par
  `tools/anizone/seed.mjs` (`--ids`, `--top N`, `--map`, 1 page / 1,2 s pour leur limite 60/min).
- Site : table d'abord, lecture directe en repli (marche en local et remplit la table). Pas dans la
  table + 403 → chip **tu sans memo Redis** (`bloque`), plus de toast. Cle de cache `az3`.
  Correspondance perimee (`anizone_map`) gardee quand la recherche est refusee.
- Le visiteur lit toujours la video en direct sur leur CDN (HLS natif) : son IP n'est pas refusee.
- **Tout seul : cron GitHub horaire** `.github/workflows/anizone-seed.yml` (`seed.mjs --auto
  --budget 45`) : 1. la file `anizone_demande` (episode ouvert par un visiteur et absent → le titre
  entier) ; 2. les suites des titres EN COURS ou incomplets selon AniList (pas tous : 2 000 titres
  finis = 40 min de requetes pour rien) ; 3. la decouverte par popularite AniList. Le cron ne tourne
  que depuis `main` : le fichier y est seul (inerte pour Vercel) et fait `checkout ref: dev`.
- Pieges vus au premier remplissage : anizone met parfois 10 s a repondre (delai 20 s dans l'outil,
  6 s sur le site) ; un echec SAUTAIT l'episode → trou jamais comble par les suites — il arrete
  desormais la serie ; un .ass en erreur passagere rangeait l'episode sans son francais (sans VO).
- Debit mesure : ~5 episodes/min → ~200 par passage, catalogue (~10 000) en 2 a 3 jours.
- **GitHub aussi refuse en direct**, mais c'est un TEST : `cf-mitigated: challenge` (« Just a
  moment… »). Chrome PILOTE par Playwright → « Attention Required! » (automatisation reperee) ; WARP
  → « Attention Required! » partout (retire). Ce qui passe : `tools/anizone/transport.mjs`, Chrome
  lance A LA MAIN (aucun drapeau d'automatisation, titre lu par `/json/list` sans s'attacher,
  ecran xvfb 1366x768x24, clic xdotool si case a cocher), puis requetes DEPUIS LA PAGE (le cookie
  cf_clearance rejoue par Node est refuse : lie a l'empreinte TLS). Test passe en 3 a 9 s ; Tor en
  dernier recours dans le workflow.
- **Sur dev, le chip basculait** (« Anizone n'a pas repondu »), trois causes : `warmStream` jugeait
  le lecteur en lisant le master par fetch() (CORS anizone.to → toujours faux) ; une sonde d'image
  par le Worker (410) ; et surtout **Safari/iOS refuse un master HLS en blob:** (vu sur iPhone, Chrome
  PC lisait). WebKit expose `audioTracks` : il recoit le master d'origine et la langue se choisit par
  piste (`pistesNatives`/`activePiste`, lib/watch/nativeHls.ts) ; Chrome garde le blob a une piste.
- anizone a PLUSIEURS CDN (`seiryuu.vid-cdn.xyz`, `suzaku.xin-cdn.xyz`) : `*-cdn.xyz` partout.
- anizone est lui-meme INSTABLE (25/11, 15 h) : 502 et pages muettes 60 s depuis la connexion de
  Luc, pendant que d'autres repondent en 0,3 s. Coupe-circuit : 6 echecs d'affilee arretent le
  passage, l'heure suivante reprend.

## 2026-11-25 — Anizone : trois chips, un fichier, lu en HLS NATIF

Luc ajoute anizone.to (« vraiment exceptionnel ») : un master HLS par episode avec toutes les pistes
son (Frieren ep 1 : ja, fr, en, de, es, es-419, pt-BR, hi, ta) et ~15 sous-titres .ass. Voulu
PARTOUT ou il a sa place, toutes pistes dans les trois chips, seul le defaut change :
`anizone` (VF, si piste son fr, sous-titres eteints), `anizone-vo` (si sous-titres fr, son ja),
`anizone-multi` (toujours, son ja). Resolveur `lib/anizone/resolve.js`.

- **Pas d'id AniList chez eux.** Recherche = composant Livewire `pages.anime-index` (POST
  `/livewire/update`, jeton CSRF + cookies de `/anime`) ; le JSON utile est dans l'evenement
  `filters-reset` (titres toutes langues, type, annee, nb d'episodes). Appariement : titre normalise
  identique + annee a ±1, ou titre sans marque de saison + annee EXACTE (« Sousou no Frieren (2026) »).
  Leur recherche est litterale (« Yuukaku-hen » ne trouve pas « Yuukaku Hen ») : jusqu'a 4 requetes,
  jusqu'au nom de franchise avant « : ». Retenu dans la table `anizone_map` (PK, 1 ligne lue ;
  pas player_map, dont les scripts relisent tout avec la logique anime-sama). 15/15 justes au test
  (Frieren S1/S2, SnK S1/S2, JJK S1/S2, Demon Slayer S1/Yuukaku, One Piece, Naruto, Your Name,
  Dr. STONE Part 3…).
- **Le blocage.** Leur CDN (`seiryuu.vid-cdn.xyz`, derriere Cloudflare) rend
  `Access-Control-Allow-Origin: https://anizone.to` sur TOUT (master, segments, cles AES, .ass),
  sans origine reflechie, et refuse notre Worker (403 depuis Cloudflare, 200 avec les memes en-tetes
  depuis une IP ordinaire). Un proxy hors Cloudflare paierait chaque octet.
- **Le contournement : le lecteur HLS natif du navigateur**, qui charge en no-cors comme une `<img>`.
  Chrome 158 l'a (`canPlayType` = `maybe`), Safari et Android aussi, Firefox non. Le resolveur rend le
  master demonte (`native: {audios, variants}`) ; le client remonte un master d'UNE piste son en
  `blob:` (un `data:` est refuse par Chrome) — Chrome n'exposant pas `audioTracks`, changer de langue
  = remonter le master et reprendre au meme instant (menu « Langue audio » dans Parametres).
  `noCors: true` (un `<video crossorigin>` referait du CORS), `preferNativeHLS`, et
  **`streamType: "on-demand"`** : sans hls.js, Vidstack laisse le type a `unknown` et sa mise en page
  ne rend alors RIEN (ni commandes, ni sous-titres). Chips caches la ou l'HLS natif manque
  (`lisibleIci`, lib/watch/serverVisibility.ts). Zero octet video chez nous.
- **Sous-titres** : seul morceau qui exige CORS (charges en `fetch`) → relais
  `pages/api/v2/anizone/sub.js`, ferme a `*.vid-cdn.xyz/<uuid>/subtitles/*.ass|vtt`, cache 1 an a
  l'edge (~30 Ko par fichier, une invocation par fichier). Rendu par le parseur de Vidstack (texte
  simple, signes et positions perdus — choix de Luc, pas de JASSUB).
- Verifie en Chrome headless sur la vraie page (:3123) : VF = son fr ; VO = son ja + « Nous y
  revenons / en heros triomphants. » a 2:11 ; bascule fr → ja par le menu, lecture reprise a la
  meme seconde ; passe seul en 1080p. **Pas teste sur dev** (rien pousse).
- **Rang 1** (demande de Luc : « le plus rapide en premier »). Mesure en Chrome, clic → lecture,
  profil neuf, Frieren ep 1, 3 essais : anizone 1,6 / 1,8 / 2,4 s ; ansembed 2,4-2,6 s ; frembed
  2,6 / 2,8 / 4,1 s. Les autres reculent d'un cran (frembed 2, ansembed 3, voiranime 4, sendvid 5).
  Un visiteur avec un ordre de langues ouvre desormais sur anizone ; sans preference, c'est toujours
  `DEFAULT_SERVER_ID` (ansembed : valeur fixe, identique au rendu serveur, qui ne peut pas savoir si
  le navigateur a l'HLS natif).
- **Chrome natif demarre sur la PLUS BASSE variante**, quel que soit l'ordre du master (verifie :
  1080p en tete, depart en 360p, ~15 s avant de monter). Le master remonte ne garde donc que >= 720p
  quand il existe ; prix : plus de repli en 360p sous ~2,4 Mbit/s.
- Cache de /api/v2/source : prefixe `az2` pour anizone (les reponses de la 1re version, flux par le
  Worker, restaient servies 20 min).

## 2026-11-10 — Steel Ball Run : un episode de retard, et pas de voir-anime

Un visiteur signale : « l'episode est sur anime-sama, pas chez nous ». Luc soupconnait des dates AniList
fausses (sorties Netflix en avance). **Faux : un decalage.** AniList coupe SBR en deux fiches, 190327
« 1st STAGE » (1 ep de 47 min, 19/03) et 210482 « 2nd & 3rd STAGE » (depuis le 25/09). anime-sama
(`jojos-bizarre-adventure/saison7`) et voir-anime (`jojo-no-kimyou-na-bouken-steel-ball-run(-vf)`)
les fusionnent : leur ep 1 est le 1st STAGE. Preuves : durees HLS chez anime-sama (ep 1 = 48,7 min,
ep 2 = 25,3) ; dates de mise en ligne voir-anime (01 le 19/03, 02 le 25/09 = 2nd STAGE ep 1, puis
une par semaine aux dates AniList) ; planning anime-sama (prochaine sortie le 13/11 09:35 UTC, AniList
08:00). Le site servait 210482 depuis saison7 SANS decalage, donc l'ep N jouait l'ep N-1, et
anime-sama affichait « Episode 8 » quand on s'arretait a 7. Le cas « SBR ep 2 en avance » du 28/09,
qui a fait naitre `lib/watch/airedAhead.ts`, etait deja ca.

- **anime-sama** : `detectSeasonNumber` compte le 1st STAGE en S7, le 2nd en S8 ; la garde de saison
  defaisait toute ligne `saison7`, et l'alignement ne peut rien (la fiche JoJo casse des saison1).
  Lignes `manuel` (210482 saison7 +1, 190327 saison7 +0) par
  `tools/player-map/correctifs-2026-11-10-sbr.mjs` ; la garde du site et `verify-player-map --from=due`
  laissent desormais les lignes `verified` notees `manuel` en place.
- **voir-anime** : les deux pages etaient copiees (7 ep vivants) mais sans ancre (`aucun-candidat`) :
  `titre~soustitre` coupait le titre AniList au PREMIER separateur (« JoJo no Kimyou na Bouken »).
  Il essaie aussi sans le DERNIER segment « - … ». Rejoue sur les 173 pages sans ancre : seules les 2
  pages SBR en gagnent une (190327, score 6). La parite de nuit aligne ensuite 190327 +0 / 210482 +1.
- Pas de lecture du planning anime-sama : les dates AniList etaient justes.

## 2026-11-01 — Sendvid rallume

sendvid.com repond de nouveau (200), retire le 31/08 pour un 502 sur tout le site. Test sur 35 fiches
d'anime-sama (saison 1, VF + VOSTFR, 1er / milieu / dernier episode) : sendvid present sur 17 panneaux
sur 51, **47 videos lisibles sur 51** (extracteur du site puis Range sur le MP4 : 206 video/mp4), les
4 autres en **410** (supprimees : One Piece VF, 1 Zombie-sagashitemasu). Anime-sama l'a purge des
titres populaires (0 lien sur SnK, Frieren, JJK, Demon Slayer, Naruto, Spy x Family…) et le garde sur
l'ancien ou le niche (Baki, Baccano, 7 Seeds, Banana Fish, 91 Days, Dandadan VOSTFR) : c'est la qu'il
comble un trou. Chips VF + VO au rang 4 ; le 410 compte maintenant comme une absence (avant :
transitoire, donc chip en « retry »). `/api/v2/source` verifie en local sur Baccano VF/VO et Banana
Fish. **Pas au lot OP/ED** (`lot: false`) tant que le lot du catalogue tourne.

## 2026-10-31 — voir-anime copie comme anime-sama (myTV seul), et servi depuis la copie

**Lecteurs de voir-anime** (200 episodes tires dans les sitemaps, 30 liens testes par lecteur) :
myTV (voembed, famille vidmoly) 27/30 vivants ; MOON (mfw09 = FileMoon) refuse tout site sauf
voir-anime.to ; YU (yourupload) 29/30 ; FHD1 (mail.ru) 22/30 ; VOE 11/30 ; Stape 6/30 ; SB
(streamhide) domaine mort. **Luc garde myTV seul.** Doublons avec anime-sama : aucun lien commun,
mais MEME episode, MEME source (duree identique a la milliseconde sur 5 paires), upload distinct et
qualite parfois differente — utile comme roue de secours, pas comme second chip.

**Copie** (`tools/voir-anime/copie.mjs`, table `va_page`, une ligne par page) : sitemaps (lastmod
par page : seule une page modifiee est relue), titres AniList de la page (natif, romaji, type, date
de debut), episodes numerotes comme les lit `buildVoiranimeEpRegex`, lien myTV de chaque page
d'episode, controle avec la doctrine du temoin d'anime-sama. Tout en direct, sans le Worker.
**Ancre** : voir-anime n'affiche pas d'id ; l'entree AniList de meme titre (romaji, natif, anglais
ou synonyme) ET de meme date de debut (± 1 jour : SNK Final Season est datee la veille chez eux).
59 pages sur 60 ancrees sur l'echantillon. La page Kimetsu 2 VF annonce Yuukaku-hen avec la date
de Mugen Ressha-hen : pas d'ancre, plutot qu'une ancre fausse.

**Parite** (`tools/voir-anime/parite.mjs`) : pages groupees par ancre (VOSTFR + VF), alignees par
nombre d'episodes sur la chaine SEQUEL (`alignement.mjs` d'anime-sama). Decalage dans la
numerotation de la page. SNK saison 3 : une page de 22 ep. = S3 (12) + Part 2 (10, decalage 12).
Le verificateur accepte `id:lang@slug+decalage!` (`--source=voiranime`) et ecrit
`verify:alignement-voir-anime`, MEME quand le resolveur est d'accord : seule cette note dit au site
de prendre le decalage tel quel (0 compris) au lieu de le recalculer (`voiranimeChainOffset`
ajoutait les episodes de la Part 1 a une Part 2 qui a sa propre page).

**Le chip voir-anime ne sortait plus.** Voir-anime repond **503 au Worker** sur toutes ses pages
(robots.txt passe) et refusait deja Vercel : le resolveur ne lisait plus ni la liste des episodes ni
la page d'un episode. Le site lit desormais le lien myTV dans la copie (`lib/db/vaPage.ts`, une
ligne par cle, cache 10 min) ; slug par `player_map`, sinon par l'ancre de la copie, qui l'emporte
aussi sur un `absent`/`broken`. Un episode pas encore copie passe par l'ancien chemin. Effet de bord
du blocage : le verificateur de nuit passait en `absent` les lignes dont la liste etait illisible
(229 le 30/10, 2 468 `absent` voir-anime au total) — un slug trouve sans episodes est desormais
« inconnu », et `warm-player-map` lit le script de dev. Les lignes d'alignement ne sont plus
rejugees par le resolveur (`--from=due`) : elles appartiennent a la parite.

Nuit : jobs `copie-va` (20 tranches) et `parite-va` apres anime-sama dans
`anime-sama-parite.yml` (20 machines a la fois au plus chez GitHub). Lancement manuel :
`sources=voir-anime`, `budget_va` pour tout controler d'un coup.

## 2026-10-30 (soir) — Copie d'anime-sama controlee, et ansembed qui ment en 404

`tools/anime-sama/copie.mjs` copie chaque nuit, pour les seuls lecteurs valides (famille vidmoly),
quels episodes anime-sama a, par saison x langue (table Turso `as_panneau`), en controlant chaque
lien ; `parite.mjs` compare a `player_map` et fait reverifier 100 ecarts tires au sort.

Premiere passe complete : 1 585 fiches, 3 167 saisons x langue, 58 068 liens — 57 020 vivants,
1 042 morts, 6 « Video Processing ». Parite : 3 089 saisons jouables chez eux, 2 261 servies
(73 %) ; un tiers des corrections aboutit, le reste sort « broken »/« absent » (a comprendre).

Le piege : ansembed limite chaque IP (~150 controles en quelques minutes) et, au-dela, rend sa page
« This video not found! » en 404 — octet pour octet celle d'un fichier supprime — puis se tait ;
leve en ~3 min. Vu d'ailleurs (r.jina.ai) les memes liens jouaient. Sans garde, tout le catalogue
sortait mort (820 faux morts sur 5 fiches au premier essai, tout Blood-C au second). Desormais :
- une mort n'est acceptee que si un lien TEMOIN connu vivant repond juste apres ; temoin muet =
  blocage : pause, temoin reteste chaque minute, puis le meme lien est recontrole ;
- un « inconnu » n'efface jamais l'etat connu ;
- la nuit, 20 machines GitHub (`--tranche=i/20`), une IP chacune (depot public : gratuit) ;
- un embed vidmoly.to/.net/.biz se controle sur le miroir ansembed, la ou le site le rejoue.

Parite refaite le meme soir par ALIGNEMENT (`tools/anime-sama/alignement.mjs`) : la fiche donne
l'id AniList de l'oeuvre, ses saisons se remplissent avec la chaine SEQUEL tant que les nombres
d'episodes tombent EXACTEMENT juste — ce qui donne aussi le decalage (Spy x Family Part 2 =
saison1+12). Compter les SEQUEL (« saison N = N-1 suites ») se trompait des qu'AniList coupe une
saison qu'anime-sama reunit ; une tolerance d'un episode collait The Second Raid (13) sur Fumoffu
(12). Seule une fiche alignee de bout en bout peut contredire le resolveur (`--imposer`).
Deux defauts du verificateur trouves en route : `--ids` ignorait un anime sans aucune ligne (184
ecarts jamais corrigeables), et rien ne l'empechait de « verifier » Major S3 sur saison1.
Resultat : 2 012 anime x langue attendus, servis exactement 1 751 -> **1 977**. Corriges entre
autres : Kaiju No. 8 (servait `monster`), toutes les « Part 2 » au decalage 0, Tokyo Revengers,
Mushoku Tensei, Beastars. Restent 22 manquants et 13 contredits a alignement partiel (non touches).

Films et OAV ensuite : les MOVIE (resp. OVA seuls) de la franchise, tries par date, alignes sur
`film`, `film2`… — ordre confirme par les titres des embeds (« Bleach Film 1 Memories of Nobody » …).
Exclus : entrees pas encore sorties (SAO Integral Domain 2028 se posait sur `film1`), `film` + `film1`
sur une meme fiche. Corrige le 1er film servi a la place du 2e (Card Captor Sakura, Violet Evergarden,
Assassination Classroom). Le site, lui, DEFAISAIT une correction de saison sur trois a la premiere
visite : sa garde de coherence (`detectSeasonNumber`, par titres) retrogradait la ligne — exemptee
desormais pour les lignes `verify:alignement-anime-sama`. La prod (code de `main`) garde l'ancienne
garde : elle defera ces 24 lignes a chaque visite, la parite de la nuit les remettra.
Bilan : 2 307 anime x langue attendus, **2 274 servis exactement**.

31/10 — les 33 restants, et deux defauts de plus :
- le verificateur, appele pour UNE langue, rejugeait aussi l'autre avec les vieilles regles et la
  retrogradait (film Gintama VOSTFR « count 4/1 », VF en cours de diffusion « count 10/13 ») :
  `--ids=id:langue` ne touche plus que cette langue ;
- la copie ignorait les panneaux VIDES (fiche qui affiche « Saison 1 », episodes.js « // // // ») :
  Diabolik Lovers, The Outcast… glissaient d'une saison. Ils sont copies a 0 episode et tiennent
  la place d'UNE entree AniList.
Alignement elargi : detour par un film dans la chaine (Major S4 -> film -> S5, GitS 2nd GIG ->
Solid State Society -> SAC_2045) ; complet aussi quand anime-sama ou AniList a des saisons de plus
A LA FIN, ou quand seule la DERNIERE saison d'anime-sama diverge (speciaux ajoutes : SNK saison4) —
jamais quand un compte faux tombe au milieu (Full Metal Panic). Fate/Zero 2nd Season et Initial D
Second Stage ecrits a la main (debut de fiche exact, suite hors chaine).
Bilan : 2 351 attendus, **2 350 servis exactement**. Le dernier (Bungou Stray Dogs VF) est une
fausse attente : la fiche anime-sama affiche l'id du spin-off « Wan! ».

Visiteurs non touches : c'est leur navigateur qui lit ansembed (`lib/clientVidmoly.js`), pas le
Worker. Recap lisible de chaque passe dans le resume du job GitHub. Le workflow vit seul sur
`main` (le cron lit le fichier sur main) ; les scripts sont lus sur `dev`.

## 2026-10-30 — Slug anime-sama prouve par l'id AniList de sa fiche

Signale par Luc : Les Carnets de l'apothicaire S3 (AniList 195516) n'avait que
megaplay, anime-sama porte ansembed en VOSTFR et VF. `inspect` : saison 3
detectee, `slug: null`. La recherche d'anime-sama renvoyait bien
`les-carnets-de-lapothicaire`, mais le score par mots valait 0 contre
« Kusuriya no Hitorigoto 3rd Season » — et la table des candidats ne gardait
meme pas un score nul.

Chaque fiche anime-sama affiche `anilist.co/anime/<id>` (ici 161645, la S1).
Quand le score ne retient rien, les 3 premiers slugs rendus par la recherche
sont ouverts et acceptes si cet id est dans la chaine PREQUEL de la demande.
`inspect` rend `anilistIdFiche` + `idProof`, que verify-player-map accepte a la
place de la confiance par titre. Verifie sur dev : saison3, ansembed VOSTFR et
VF, lecture 1080p sans attente.

Meme jour, Frieren (154587) : `slug: null` alors que la recherche rend
`frieren`. Seules les 8 premieres recherches partent, et les synonymes
(coreen, thai, italien…) passaient AVANT le romaji : aucune des recherches
envoyees ne rendait rien. Ordre refait : titres, formes sans saison, tetes,
puis synonymes latins d'abord. verify-player-map `--ids=154587,195516` :
8 lignes `verified` (anime-sama ET voir-anime, toutes `absent` a tort).

Decision de Luc : seuls les lecteurs valides comptent ; chez anime-sama c'est
donc ansembed seul. Plan : doc « Plan — memes lecteurs qu'anime-sama
(lecteurs valides) » (copie nocturne par id AniList, sentinelle de parite).

## 2026-10-30 — Lecture progressive essayee, eteinte par defaut

Idee de Luc : « charger une toute petite partie en haute qualite, puis la
suite pendant que ca joue » = `progressive: true` de hls.js (FetchLoader en
flux). hls.js le REFUSE des qu'un `loader` maison est pose : le chargeur a
memoire des manifestes (hlsPreload) passe donc en `pLoader` — a garder, c'est
sans effet sur le reste.

Ce que la mesure a montre :
- **frembed** : une seule qualite (1080p), segments de 10 s faits d'UN seul
  `moof`+`mdat` de 5 Mo (verifie, scratch `boxes.mjs`). Aucun navigateur ne
  decode un mdat incomplet : rien a gagner, progressif ou non.
- **megaplay** (MPEG-TS, 0,8 Mo / 4,6 s, servis du cache Worker a 5-8 Mo/s) :
  3 paires au banc, aucun gain lisible, et un saut a 10,6 s une fois AVEC.
- Le banc `player-timeline.mjs` varie du simple au decuple d'une visite a
  l'autre (sauts 155-3837 ms sans rien changer) : une paire ne prouve rien.

- **vidmoly** (High School DxD 11617, voiranime-vidmoly-vo, 2 paires sur
  episodes froids) : premier segment ~1 Mo a 2-3 Mo/s (depart au plus bas
  niveau), premiere image ~1,1 s apres `<video>` dans les deux modes ; avec,
  l'image sort AVANT la fin du segment (20-50 ms de gain). Sauts sans ecart.
- **megaplay FROID** (One Piece 1000/1001, CDN a 276 Ko/s) : sans, premiere
  image a 15,4 s ; avec, 4,2 s — mais 3 attentes ensuite et des sauts de 5 a
  15 s : quand le CDN est plus lent que le debit de la video, rien ne sauve la
  lecture. Une seule paire, episodes differents.

`HLS_PROGRESSIVE = false` ; localStorage `aniscroll:hlsProgressive` = "1"
l'allume sur un navigateur. A rejuger sur vidmoly (TS de 20 s, ~9 Mo) et un
megaplay froid. Le banc se presente desormais comme un Chrome de bureau (le
WAF Cloudflare defie HeadlessChrome).

## 2026-10-02 — Lien à un minutage : viser puis vérifier, et le dire quand c'est impossible

Signalé ainsi : « avec vidmoly-va, charger un épisode à un timing précis ne
marche pas, fais un fix solide global pour tous les lecteurs » — le lien de la
page de relevé ouvrait SnK à 0:00.

**Ce que c'était (journal `?diag=1`, une visite)** : `source
voiranime-vidmoly-vo → absent`, bascule sur frembed à 226 ms, puis le
minutage — qui vaut pour UN fichier — était écarté par la garde `autreFichier`
de `cibleDepart`. Rien à l'écran : on croit être sur vidmoly, on est sur
frembed à 0:00. Et l'absence est fausse : `player_map` porte
`voiranime / 16498 / absent (verify:not-found)` alors que le détecteur OP/ED
lit SnK sur voir-anime sans difficulté. **Non corrigé** (table partagée avec la
prod, audit à valider avec Luc).

**Ce qui était fragile de toute façon**, lu dans `UniversalPlayer.tsx` : le
saut ne partait qu'UNE fois (`resumeApplied`), au premier événement, sur le
premier `<video>` trouvé en 10 s ; durée pas encore connue = pas de saut et
pas de second essai ; l'effet ne se relançait pas quand le flux de vidmoly
arrivait (`clientStream`, extrait dans le navigateur APRÈS `streamData`) ;
l'URL nettoyée au premier passage emportait le `tf`, et le souvenir
(`cibleLien`) expirait en 30 s ; en `<iframe>`, départ à 0:00 sans un mot.

**Correctif** :
- la cible du lien est mémorisée dès qu'elle est LUE (`tf` compris) et vit
  jusqu'à être ATTEINTE ;
- `resume` devient « viser puis vérifier » : à `loadedmetadata`,
  `loadeddata`, `can-play`, `durationchange`, `seeked`, au recalage hls.js et
  sur un battement d'1 s, si la tête de lecture n'est pas à ±0,25 s de la cible
  (±0,5 s pour une reprise), on y retourne ; 8 sauts ou 15 s, puis abandon
  signalé. Un seul critère, `currentTime`, donc le même code pour hls.js, le
  HLS natif et le MP4 ;
- l'effet se relance sur `clientStream` / `clientStatus`, et cherche le
  `<video>` 30 s ;
- un saut de l'utilisateur ailleurs que vers la cible rend la main ; un clic
  « lecture » pendant le chargement, non (premier jet : `pointerdown` — il
  aurait annulé la reprise de quiconque appuie sur play trop tôt) ;
- messages : lien visant un autre lecteur que celui qui joue, lecteur en
  `<iframe>`, cible jamais atteinte ; 15 s au lieu de 6 pour l'extraction
  vidmoly quand un lien horodaté attend.

`frame-truth.mjs` : `UA_NORMAL=1` (agent sans « Headless »), `ICI_S` (suivi
plus long), lecteur réellement joué et `<iframe>` dans chaque relevé.

**Leçon** : « démarre à 0:00 sur vidmoly » décrivait un lecteur qui n'était
pas vidmoly. Le nom du lecteur affiché par le lien n'est pas celui qui joue ;
c'est l'`id=` de l'URL après bascule, ou le journal, qui le dit.

**Vérifié sur dev (SnK ep2, une visite par lecteur, `a4275159`)** — après deux
ratés du premier jet, tous deux figés à 41 s pour 44,286 demandé sur frembed :
le journal disait `minutage: utilisateur` à 1,1 s. Le recalage hls.js était
connu AVANT les métadonnées, la cible fine valait donc déjà 44,286 quand
hls.js se plaçait à sa `startPosition` (41, la position grossière), et
`lacher` prenait ce placement pour un saut de l'utilisateur. `lacher` accepte
maintenant les deux positions. (Le `resume()` en fin de `bind`, ajouté sur une
mauvaise lecture du premier raté, reste : il est juste, mais ce n'était pas la
cause.)

| Lecteur | `tf` demandé | initPTS | attendu | obtenu | sauts |
| --- | --: | --: | --: | --: | --: |
| frembed | 44,286 | 0 | 44,286 | 44,286 | 1 |
| megaplay | 60,218 | 0,100 | 60,118 | 60,1175 | 1 |
| ansembed | 43,736 | 2,935 | 40,801 | 40,8005 | 1 |
| vidmoly (voir-anime) | 44,369 | — | — | 0, sur frembed | — |

Les trois premiers : en pause sur la cible, atteinte en moins de 2 s. Vidmoly :
`source → absent` (`player_map`), bascule frembed, message « autre lecteur »
émis, minutage non appliqué — comportement voulu tant que la table dit absent.
Le journal ne part qu'à 25 s : une visite `ICI_S=8` le laisse vide.

**Le soir même — un lien qui vise la fin du fichier.** Luc, fin de l'ED de SnK
ep1 (frembed VF) : « la fin de l'ED est un peu avant la fin de la musique »,
lecteur à 25:32 sur 25:35. La borne était juste (1535,45 = fin du fichier,
depuis que la fin d'un ED va au bout du thème) ; c'est `resume` qui
abandonnait (`hors-duree`) tout lien visant la dernière seconde, laissant la
lecture sur la position grossière, 3 s avant. Un lien est maintenant RAMENÉ à
0,5 s de la fin (`borne-fin` au journal) ; pas pile la fin, qui déclencherait
`ended` et l'épisode suivant. La garde de 15 s des reprises automatiques ne
change pas. Vérifié (`8c10c0f4`) : `tf=1535.45` → 1535,081, en pause, même
épisode ; contrôle ep2 `tf=44.286` → 44,286. À noter : la durée du lecteur
passe de 1535,45 à 1535,58 pendant le chargement, la cible suit.

## 2026-10-01 (suite) — Ouvrir à un minutage : hls.js y allait déjà, le MP4 non

Signalé ainsi : « quand on ouvre un anime à un certain timing, on charge
l'anime puis on met au bon moment » — barre à 0:00 puis saut, parfois le début
affiché, sur tous les lecteurs, par `?t=`, `?tf=` ou reprise.

**Mesuré d'abord** (`player-timeline.mjs`, qui relève maintenant la tête de
lecture et le compteur toutes les 100 ms, l'instant fichier de la première
image présentée, et les segments demandés deux fois) — Railgun S ep 1,
`?t=900` :

| | 1er segment demandé | 1re image |
| --- | --- | --- |
| megaplay | `seg-new-f2-00224`, puis 225… | celle de 900,0 s |
| frembed | `00090.m4s` | celle de 900,0 s |
| ansembed | `seg-61` | celle de 900,1 s |

Les lecteurs hls.js partaient donc **déjà** du bon segment (`startPosition`,
29/09) : rien du début n'était téléchargé ni montré. Ce qui se voyait, c'est
le compteur à 0:00 pendant le premier segment.

**Une fausse piste, écrite dans un commit puis corrigée.** `seg-61` apparaît
deux fois sur ansembed et j'ai cru à un saut en trop de `resume()`. Les tailles
disent autre chose (1 966 et 1 875 Ko) : ce sont deux QUALITÉS. hls.js part
bas, remonte, et les durées inexactes de la playlist (15,000 s annoncées pour
des segments qui dérivent) lui font reprendre le même segment en plus haut.
Après la première image, donc sans la retarder. Deux requêtes du même nom ne
sont pas deux fois le même fichier.

**Ce qui a changé.**
- La position est posée sur le `<video>` avant toute donnée (`readyState` 0) :
  le navigateur s'y rend seul à l'arrivée des métadonnées. Pour un MP4
  progressif (sibnet, uqload) c'est ce qui évite de décoder et d'afficher
  0:00 ; `resume()` s'accroche aussi à `loadedmetadata` (HLS natif d'iOS).
- `resume()` ne saute plus quand hls.js a reçu la même position, ni quand la
  tête y est déjà.
- La sonde de première image (`blindProbeSrc`) ne tire plus une copie du début
  du fichier quand on n'ouvre pas au début.
- `warmStream` chauffe le segment qui couvre la reprise (cumul des `#EXTINF`),
  plus le premier ; `warmChain` et la bascule préparée lui passent
  `getResumeTime`.

**Ce qui a échoué, à ne pas retenter tel quel.** Pour que le compteur affiche
le minutage tout de suite, un `timeupdate` de synthèse envoyé au `can-play`
(Vidstack ne branche son écoute qu'à ce moment). Résultat au banc : la lecture
repartait de **0,1 s** sur megaplay, frembed et ansembed. Retiré dans la
foulée (`git revert`). Le compteur reste à 0:00 ~0,5 s, le temps du premier
segment ; la tête de lecture, elle, est au minutage dès l'apparition du
lecteur.

**Non vérifié.** Le cas MP4 : sibnet refuse l'IP du Chrome de test et la page
bascule sur frembed, donc le banc ne le voit pas. À regarder à l'œil sur
sibnet avec un lien `?t=`. Et rappel : quand le lien nomme un lecteur
(`?server=`) et que la page bascule sur un autre, `t` n'est volontairement pas
appliqué (28/09) — la lecture part alors de 0:00.

## 2026-10-01 — « Les lecteurs sont lents » : le lecteur était rapide, le serveur froid

Signalé ainsi : « les lecteurs sont lents, j'ai l'impression que tous tes fix
les ont ralentis » — sur dev, tous lecteurs, avant la première image, pendant
la lecture et aux sauts.

**La relecture des commits n'a rien désigné, la mesure si.** Aucun changement
du 22/09 au 01/10 ne ralentit à lui seul tous les lecteurs. Nouveau banc,
`tools/browser-check/player-timeline.mjs` : une visite, chaque maillon
chronométré (document, `/api/v2/source`, playlists, segments avec cache et
Ko/s, première image, avance du tampon, attentes, deux sauts).

Ce qu'il a montré, à froid :

| | document | source | lecteur | 1re image |
| --- | --: | --: | --: | --: |
| megaplay, Railgun S 1 (dev) | 5,0 s | 2,3 s | 0,7 s | 8,05 s |
| frembed-vo, Railgun S 1 (dev) | 2,7 s | 2,4 s | 0,5 s | 5,68 s |
| megaplay, Haikyu!! 7 (dev) | 2,4 s | 1,35 s | 0,7 s | 4,48 s |
| megaplay, Haikyu!! 8 (**prod**) | 2,3 s | 1,3 s | — | 12,8 s |

- **Le lecteur est rapide.** Megaplay : segments à ~6 Mo/s (HIT du Worker),
  240 s d'avance en 15 s, sauts en 150-350 ms, zéro attente, même sur un titre
  que personne n'avait ouvert. Frembed : sauts à 1,4-2 s, le prix de sa
  variante unique (segments de 7 Mo). Ansembed : CDN à 0,4-1,9 Mo/s.
- **Le temps part avant, côté serveur**, et la source ne peut partir qu'une
  fois le document reçu (le script de `earlySource` est dans le HTML).
- **Dev = prod** sur ces deux maillons : ce n'est pas une régression du code
  du lecteur. Même ouverture chaude : première image à 1,79 s.
- Pourquoi on le sent sur dev : chaque push vide le cache du bord, les liens
  de la page de relevé ouvrent une adresse distincte par lecteur, et depuis le
  28/09 le « stale » de la page y était de 60 s (ci-dessous).

**Ce qui a été corrigé.**

- *Le rendu de la page attendait AniList.* Mémoire du lambda, puis la chaîne
  cache Redis → santé → limiteur → AniList → écriture Redis, et Turso seulement
  en repli. Turso passe devant quand sa ligne est fraîche (`expires_at`) et
  complète ; périmée, elle sert de repli sans seconde lecture.
  `Server-Timing` publie le détail (`turso`, `anilist`, `retires`, `total`).
- *`getMediaMeta({ dbFirst })`* pour les lectures d'UN média sur le chemin
  d'ouverture (`/api/v2/source` : megaplay, frembed, titre). L'ordre par défaut
  reste AniList d'abord : les marcheurs de saisons lisent 10 à 30 médias.
- *`getSources` megaplay* : Worker et direct en même temps (`Promise.any`),
  au lieu du refus du Worker puis du direct, pour les fichiers récents.
- *Le « stale » de 60 s sur dev* (28/09) revient à une journée. Un déploiement
  vide déjà le cache du bord (infra, 20/09) : les 60 s n'achetaient rien et
  imposaient un rendu complet à chaque ouverture passé 30 min.
- *Une absence ne se redemande plus.* Les deux essais « anti-leurre » de
  l'ouverture (+0,5 s, +1,2 s) relisaient un `{absent:true}` gardé 30 s par le
  navigateur : 1 ms chacun, même réponse, 1,7 s de roue avant la bascule. Seul
  un 503 (`no-store`) se redemande. Les sondes de fond gardent leur second
  essai : elles ne sont pas sur le chemin de la première image.
- *Chien de garde* : `hlsFragLoading` ne compte plus que pour un segment
  nouveau (hls.js le réémet à chaque essai, un CDN mort n'était jamais
  « calme ») ; plafond 40 s → 20 s, sauf lecteur imposé par `?server=`.
- *Frembed* : son recul sous 12 Mb/s lit sa propre mesure (`srv:frembed`) et
  non plus le meilleur débit tous CDN confondus, qui n'est qu'un plancher de
  la connexion — quelques jours sur megaplay suffisaient à le reculer.

Après, mêmes ouvertures à froid (cache du bord vidé par le déploiement) :

| | document | source | 1re image | avant |
| --- | --: | --: | --: | --: |
| megaplay, Railgun S 1 (lambda neuf) | 2,26 s | 1,54 s | 4,80 s | 8,05 s |
| frembed-vo, Railgun S 1 | 1,10 s | 0,51 s | 2,15 s | 5,68 s |
| megaplay, Haikyu!! 10 | 1,05 s | 1,18 s | 3,54 s | 4,48 s |
| ansembed-vo absent → bascule | | 0,02 s après le verdict | | 1,8 s |

Réserve : la source frembed à 0,51 s a pu profiter d'un reste de cache Redis
de la première passe ; le gain sûr est celui du document.

**Ce qui reste, mesuré et non traité.**
- `retires` : sur un lambda neuf, la lecture Prisma des titres retirés coûte
  ~0,85 s et fait à elle seule le `total` du rendu. Mémoïsée 10 min, donc
  nulle à chaud (1 ms) ; à froid c'est le maillon le plus long.
- Le démarrage à froid du lambda lui-même : ~1,3 s entre `total` et le
  document reçu sur la première requête d'un déploiement.
- La source megaplay à froid : trois allers-retours en série par le Worker
  (page, `getSources`, vérification du master), ~1,2 s.
- Abandonnés faute de preuve : la clé de débit par hôte proxifié et le
  dédoublonnage de la lecture anticipée du Worker — megaplay tient déjà
  240 s d'avance.

## 2026-09-22 — L'instantané de disponibilité ÉLISAIT le lecteur au lieu d'écarter

Signalé ainsi : « sur One Piece ep 1, on a choisi sibnet de base au lieu
d'utiliser frembed ou même ansembed qui ont chargé après ». Sibnet est **rang
4**, frembed **rang 1**, ansembed **rang 2**, et les trois servent la série.

**Deux symptômes, une seule cause.** L'ordre d'ouverture et l'apparition tardive
des chips venaient du même endroit — `/api/v2/availability`, l'instantané par
épisode (18 h de TTL depuis le 22/09).

La page info construit sa liste de candidats en filtrant par cet instantané
(`resolveWatchCandidates`, `pages/en/anime/[...id].tsx`), puis `warmChain`
prouve le n°1 jouable et `setVerifiedServer` le marque ; la page de lecture
ouvre d'emblée un candidat `verifie`. Or elle lisait `ok` comme une **liste
blanche** : le n°1 était le mieux classé *parmi ceux que l'instantané
confirmait*. Comme `warmChain` s'arrête au premier succès, un hôte lent mais
connu battait définitivement des hôtes mieux classés que **personne n'avait
essayés**.

Et côté page de lecture, un hôte hors instantané ne peut pas avoir de chip vert
au premier rendu : il attend le fan-out de sondes, volontairement retardé
jusqu'à la première image + `PROBE_START_DELAY_MS`. D'où « ils ont chargé
après » — c'est le comportement voulu, pas un second bug.

**Le correctif** : lire `absent`, pas `ok`. C'est l'autre moitié de l'instantané
et elle porte, elle, un vrai verdict. Les hôtes prouvés sans source pour cet
épisode sont écartés des candidats, le classement décide du reste. Les deux
appels à `pickServerForLangs` deviennent un seul — le second n'était que le
repli pour liste blanche épuisée.

**Ce que `ok` est, et n'est pas.** « Ceux-ci marchent », jamais « les autres,
non ». Un instantané ne contient que ce qu'un visiteur précédent a eu le temps
de sonder ; le traiter comme exhaustif, c'est laisser une connaissance partielle
gouverner un classement. La règle qui en sort : **un cache de verdicts positifs
peut écarter, il ne peut pas élire.**

**Le garde-fou qu'on croyait tenir par `confirmed` tenait déjà ailleurs.** Le
commentaire d'origine justifiait la liste blanche par « un utilisateur qui
classe la VF en n°1 ferait préchauffer un hôte VF sur une série qui n'en a
pas ». C'est faux : ce cas est couvert par `deprioriser: sansVf` (MyDubList, via
`vfPossible`), qui ne dépend pas de l'instantané. La liste blanche ne protégeait
rien que le reste ne protégeait déjà.

**Les deux autres `confirmed:` du code sont légitimes** — vérifié, pas supposé.
Le filet de sécurité après échec du lecteur actif, et la bascule immédiate au
choix d'un ordre de langues : ce sont des décisions **en direct**, prises avec
les verdicts de sondes en main, où « connu bon » est le bon critère. Ce qui
était fautif, c'est le **pari à froid**, pris avant que rien n'ait été sondé.

**Fausse piste, à ne pas rejouer.** Le `sub=sub` en dur du GET de la page info
ressemble à un bug de langue : il n'en est pas un. `sub` est le drapeau
`?dub=true` du lien, pas la langue — VF et VO sont portés par des **ids de
serveurs distincts** (`animesama-sibnet` / `animesama-sibnet-vo`), et les liens
« Regarder » ne posent jamais `dub`.

**Laissé en place, volontairement** : `getAnimeHost` reste candidat n°1, avant
le classement. C'est la même forme (un souvenir lent devant un rapide jamais
essayé), mais c'est un arbitrage assumé — éviter de rejouer la même bascule
ratée à chaque visite — et il se périme seul en un mois.

## 2026-09-21 — La video ne se rechargeait pas au reveil du PC

Signale ainsi : « quand on recharge une page apres longtemps, par exemple apres
redemarrage du PC, parfois les lecteurs ne se rechargent pas et donc on a une
page d'erreur au lieu que la video se recharge ».

### Le Service Worker servait une source morte

`next.config.js` avait une regle `runtimeCaching` **NetworkFirst** sur
`sameOrigin && pathname.startsWith("/api/")`, 24 h de retention et
`networkTimeoutSeconds: 10`. Le commentaire juste au-dessus affirmait exclure
`/api/v2/source` — mais cette exclusion ne portait que sur la regle `CacheFirst`
`apis-static` qui precede. Le fourre-tout NetworkFirst, lui, l'attrapait, et
depuis le passage de la route en **GET** il l'attrapait vraiment.

Au reveil du PC, l'onglet est restaure AVANT que le reseau soit pret. Workbox
attend ses 10 s, echoue, et sert une reponse `/api/v2/source` vieille de
plusieurs heures. Or les tokens des URL upstream ne vivent que 60 a 240 min : le
proxy repond **410**, que `UniversalPlayer` traite en tier 1 « stream mort »
sans aucune tentative de recovery, la bascule s'enchaine d'un lecteur a l'autre
jusqu'a les avoir tous brules, et on finit sur « serveur indisponible ».

La route dit pourtant elle-meme ce qu'elle vaut : `Cache-Control: max-age=60`.
Le cache du SW ne lit pas cet en-tete — il ne connait que son `maxAgeSeconds`.
**C'est l'ecart 60 s / 24 h qui est le bug.**

### Deux pieges rencontres en le corrigeant

**1. Retirer l'URL de la seule regle `apis` ne corrige rien.** Le routeur
workbox parcourt les routes dans l'ordre d'enregistrement, premiere qui matche
gagne : la requete retombait simplement sur le fourre-tout `others`,
NetworkFirst 10 s / 24 h lui aussi. Le bug aurait change de cache, rien de plus.
La soustraction doit porter sur les DEUX regles. Quand plus AUCUNE route ne
matche, `handleRequest` fait `if (!handler) return` et le SW n'intercepte pas du
tout : le navigateur fait sa propre requete et applique enfin le `max-age=60`.

**2. next-pwa serialise les `urlPattern` avec `.toString()`.** Une constante
partagee du fichier de config est **perdue** a la generation : le `sw.js` produit
appelait `API_VOLATILE.test(...)` sans que rien ne la definisse — ReferenceError
dans le routeur, a chaque requete. Le litteral doit etre recopie dans chaque
`urlPattern`. Comme deux copies derivent tot ou tard, un garde-fou en bas de
`runtimeCaching` fait echouer le build si le litteral n'est pas present sur
exactement `apis` ET `others`.

Endpoints sortis du SW (`API_VOLATILE`) : `source`, `availability`, `track`,
`watch2gether`, `account`, `admin`, `list-entry`, `proxy`, `download`, plus
`/api/auth/` et `/api/user/`. Les user-scoped etaient un bug latent distinct,
que le commentaire d'origine pretendait deja eviter.

### Et rien ne reprenait au retour du reseau

Deuxieme moitie du probleme, independante du SW : il n'y avait **aucun**
listener `online` sur le chemin du lecteur, et **aucun** `pageshow` dans tout le
projet. Les memoires d'echec (`triedFailedRef`, `failedServers`, `hlsData.error`)
ne se vident qu'au changement d'episode. Une fois la page tombee en erreur, plus
rien ne bougeait jusqu'a un rechargement manuel — c'est-a-dire un rendu SSR
complet, l'operation la plus chere du lot.

Pose : une reprise sur `online` + `pageshow(persisted)`, bornee a **3 relances
automatiques par episode**, espacees de 5 s, et **seulement si la page est
cassee** — une micro-coupure pendant une lecture qui tourne ne doit rien
remonter, on perdrait la position. C'est un evenement, jamais un timer.

**Le piege qui rendait la reprise inoperante** : `fetchStreamSource` lit d'abord
le cache memoire des sources (TTL 5 min) et rendait donc la MEME charge utile,
la meme URL au token mort, sans toucher au reseau — exactement dans la fenetre
ou la reprise sert. Il a fallu appeler `clearPrefetchedSourcesFor` dans la
reprise ; sa docstring invoquait deja « a possibly rotated token », c'est le
meme motif.

### Les culs-de-sac visuels

- `CarteIndisponible` ne rendait son bouton que s'il existait un lecteur de
  secours. Sans secours : ecran mort, aucune sortie. « Reessayer » y est
  desormais **toujours**, et le texte devient « connexion perdue » quand
  `navigator.onLine === false` — nommer un lecteur est trompeur quand c'est la
  connexion qui manque.
- L'iframe affichait `"Failed to load player"` **en dur, en anglais, hors i18n,
  sans aucune action**. Traduit, avec un bouton.
  Piege : desarmer le chrono de 30 s par `addEventListener` sur
  `iframeRef.current` ne survit pas a une relance — l'effet rejoue pendant que
  l'ecran d'erreur est encore monte, la ref vaut `null`, aucun ecouteur n'est
  pose, et l'`<iframe>` qui apparait ensuite ne redeclenche pas l'effet. Un
  lecteur parfaitement charge retombait en erreur 30 s plus tard. Passe au prop
  `onLoad`, qui part avec l'element.
- `hls.js` : garde `if (navigator.onLine === false) return;`. Hors ligne, la
  rafale d'erreurs fatales consommait le budget de 4 recoveries en moins d'une
  seconde, ce qui declenchait une bascule — **donc une requete `/api/v2/source`
  par lecteur essaye** — pour une coupure de trois secondes.

### Bilan quota

Le correctif **consomme moins** qu'avant. La regle SW etait deja NetworkFirst,
donc elle allait deja au reseau : l'exclure ne cree aucune requete. La garde
`onLine` supprime la cascade de bascules. Et chaque reprise automatique remplace
un rechargement manuel, c'est-a-dire un SSR complet. Ce qui est ajoute est borne
a 3 relances par episode sur une page deja cassee.

Gain annexe de vitesse : `/api/v2/source` est sur le chemin critique — c'est la
requete que le script pre-bundle (`lib/watch/earlySource.ts`) tire avant meme
React, en `priority:"high"`. On lui retire la traversee du routeur workbox et le
`cache.put` de la reponse.

### A verifier au prochain passage sur dev

L'hypothese n'a pas ete confirmee a l'oeil : DevTools -> Application -> Cache
Storage -> `apis`, chercher des entrees `/api/v2/source` et lire leur en-tete
`date`. Plus de ~4 h prouve le 410. Le discriminant a l'oeil nu dans Network est
la mention **(ServiceWorker)** en colonne Size : elle doit avoir disparu de la
requete de source.

## 2026-09-20 (soir) — `verified` voulait dire deux choses

Parti d'une demande de vitesse, arrive sur un defaut de conception. Le fil :
brancher [MyDubList](https://github.com/Joelis57/MyDubList) pour cesser
d'essayer les lecteurs VF sur des series jamais doublees.

### Un juge exterieur, et ce qu'il a trouve

MyDubList publie par langue la liste des titres doubles, indexee par id MAL.
Croisee avec nos lignes `player_map` en VF **reellement constatees**
(`status='verified'`), la concordance est de **541 sur 553, soit 97,8 %**.

Les douze desaccords, inspectes un par un : **zero faux positif**. Douze vraies
erreurs — `joker-game` servi pour *Kaitou Joker*, `youjo-senki` pour le court
*Youjo Shenki*, `black-cat` pour *Kurokami*, `lets-play` pour *Asobi ni Iku
yo!*. Et **cinq des douze portaient `confidence: 1,00`**.

C'est tout l'interet d'un juge EXTERIEUR : un score calcule sur nos propres
donnees ne peut pas voir une erreur que nos propres donnees produisent.

### Pourquoi la confiance ne les voyait pas

`slugTitleConfidence` divisait par `Math.min(slugLen, titleLen)`. Diviser par le
plus **court** des deux fait qu'un synonyme d'un seul mot certifie n'importe
quel slug qui le contient : *Kaitou Joker* porte le synonyme **« JOKER »**, donc
`joker-game` sortait a 5/5 = 1,00 et « game » n'etait demande a personne. Meme
mecanique pour `isekai-ojisan` contre « Isekai no Yu ».

Symptome mesurable : **6 496 lignes sur 6 962 affichaient 1,00**. La colonne ne
discriminait plus rien. On divise desormais par la longueur du slug. La porte
`<= 0` des appelants ne bouge pas d'un iota — `matched` vaut zero dans les deux
formules ou dans aucune — donc le changement n'accepte ni ne refuse un slug de
plus : il rend seulement la valeur relisible, pour qu'un seuil puisse un jour se
choisir sur des mesures. 216 lignes perdent leur 1,00 : une liste a examiner.

### La racine : un mot gagne par deux chemins

| lignes `verified` | nombre |
| --- | --: |
| total | 2 325 |
| `algo_version = 0` | **2 315** |
| passees par le verificateur (`note='verify:ok'`) | **3** |

Les 2 246 lignes `seed:ok` viennent de `seed-player-map.mjs`, qui rejoue un
audit **fige** produit par le resolveur d'un autre jour et les estampille
`verified`. Verifiees au sens de *semees*, pas de *controlees*.

Or `lib/db/playerMap.ts` n'applique la garde de peremption d'algorithme qu'aux
lignes `heuristic` — « verified/broken/absent are human/verifier-owned states —
always honoured » — en s'appuyant sur une premisse ecrite plus haut dans le meme
fichier : « `verified` rows — checked by verify-player-map.mjs ». **Fausse pour
2 315 lignes sur 2 318.**

Et comme `player_map` est lu AVANT toute heuristique, une ligne semee fausse
masque un resolveur qui a raison. La preuve etait dans la table, a deux lignes
d'ecart :

| AniList | ligne `seed` (algo 0, `verified`) | ligne `runtime` (algo 2, `heuristic`) |
| --: | --- | --- |
| 5079 | `black-cat` | **`kurokami-the-animation`** |
| 6166 | `lets-play` | **`asobi-ni-iku-yo`** |
| 112818 | `super-crooks` | **`dokyuu-hentai-hxeros`** |
| 21451 | `full-metal-panic/saison3` | **`full-metal-panic/saison4`** |

**Nuance mesuree, contre ma propre conclusion initiale** : le resolveur
*voiranime* corrige ces titres, le resolveur *anime-sama* non. Passer les lignes
anime-sama a la re-derivation les reconfirme a l'identique. Flipper la garde de
version ne suffira donc pas pour cette source-la.

Rien ne corrigeait tout ca parce que **personne ne lançait le verificateur** :
`warm-player-map.yml` a ete ecrit la veille et ne vivait que sur `dev`, or
GitHub ne planifie que les workflows de la branche par defaut. Les 2 315 lignes
etaient **toutes** echues, l'arriere total montait a 4 217, et le job nocturne
en traitait 150.

Trois correctifs, dans cet ordre, l'ordre etant le fond du sujet :

1. **Le prerequis.** Le verificateur n'ecrivait JAMAIS `algo_version` — ni dans
   la liste de colonnes, ni dans le `DO UPDATE SET`. Une ligne qu'il venait de
   confirmer restait indiscernable d'une ligne semee, donc toute garde fondee
   sur la version aurait rejete les deux, pour toujours.
2. **Le semis ecrit `heuristic`**, avec l'echeance qui va avec (14 jours, pas
   90). Seul le verificateur promeut, parce que lui seul re-interroge la source.
3. **Drainer avant de changer la lecture.** Mesure : 150 lignes en **1 min 29**
   a concurrence 4, dont **135 re-confirmees, 6 cassees, 9 absentes**. Le semis
   etait donc juste a ~90 % : flipper la garde d'abord aurait envoye neuf titres
   sur dix sur le chemin long pour rien. Le job passe a 500 par nuit et gagne un
   `--from=due|seed|mydublist`.

### Retrograder sur preuve, pas sur comptage

Une incoherence de saison n'est pas un soupcon : le resolveur vient de
**calculer** que le panneau designe une autre saison. Elle passait pourtant par
`fail_count >= 3`, incremente une fois par visite reelle — onze lignes
stagnaient a 1 ou 2 sur des titres que personne n'ouvre, chacune re-payant
`detectSeasonNumber` et le chemin long a chaque passage sans jamais converger.
Ce n'etait pas une faute de contenu (le resolveur contourne bien la ligne) mais
une fuite de performance qui ne se refermait jamais.

`flagPlayerMap` prend un `proven` : sur preuve, retrogradation immediate en
`heuristic` et `algo_version` remis a 0. Le seuil a trois coups **reste** pour
les echecs d'execution — un CDN qui coupe ne prouve rien.

### Un effet de cascade rattrape de justesse

La porte MyDubList cassait la ligne VF, et la garde inter-langues propageait au
VOSTFR du meme slug. Sur les douze c'etait le bon resultat. Mais « pas de
doublage francais » a **deux** lectures — le slug pointe ailleurs, ou la VF
n'est pas officielle — et propager choisit la premiere sans preuve. Sur les ~2 %
ou c'est la seconde, ca retirerait un VOSTFR parfaitement valable, dans la
langue principale du site. La cascade est donc desarmee pour cette porte-la, et
pour elle seule.

### Cote navigateur : retrograder, pas exclure

`vfPossible(idMal)` renvoie les lecteurs VF en **fin** d'ordre au lieu de les
retirer. Les sondes de fond les atteignent toujours, en dernier, donc le chip
s'allume si une VF existe malgre tout. L'exclusion franche ne gagnerait que des
invocations de sonde, pas une seconde pour la personne qui regarde, et rendrait
les ~2 % invisibles ET irrecuperables.

**Ce que ça ne couvre pas, et pourquoi.** Le script du `<head>` connait l'id
AniList de la page, jamais son `idMal`. Lui donner une liste indexee AniList
supposerait de passer par `fribb_map`, qui a des trous — on echangerait un
signal exact contre un signal approximatif. On ne memorise donc simplement pas
l'ordre calcule sur une serie sans VF : le chargement suivant retombe sur le
comportement d'avant, correct, seulement moins rapide.

### Le seek : une piste fermee, une piste rouverte

Le constat de depart etait juste. En mettant ansembed en tete la veille, on
avait desactive les **deux** accelerateurs de saut : ansembed joue en
`directUrl: true`, donc sans le Worker qui pre-chauffe tous les segments d'une
playlist media dans le cache edge, et le pre-chauffage au survol de la barre
etait explicitement coupe pour les flux directs.

**Faire repasser les segments par le Worker : mesure, puis abandon.** Le meme
segment, a la meme seconde :

```
direct        : 200  video/MP2T  6 437 496 octets
par le Worker : 410  {"error":"Upstream error","upstream":403}
```

Le jeton est lie a l'IP : Cloudflare n'est pas le navigateur, le CDN refuse.
Abandonne, comme le montage recouvrant la veille.

**Mais la meme mesure en a ouvert une autre.** Le garde-fou du survol disait que
« chauffer n'aide que les sources proxifiees, ou la requete peuple le cache
edge ». Faux pour moitie : la reponse directe porte

```
cache-control: max-age=8640000, public, no-transform
etag: "5f693e80-623a78"
accept-ranges: bytes
```

Cent jours. Le CDN autorise le cache du **navigateur** — le Worker n'a jamais
ete necessaire pour ca. Le survol chauffe donc aussi les sources directes, avec
trois freins qui n'existent que sur ce chemin, parce que l'autre moitie du
commentaire restait vraie (marteler ce CDN declenche `ERR_EMPTY_RESPONSE`) :
repos de 400 ms au lieu de 120 — « ou est-ce que je saute ? » et non un
balayage —, plafond de 4 chauffes par episode, et rien du tout sous `saveData`
ou en 2G. Un segment pese ~6 Mo : on chauffe l'endroit ou le curseur s'arrete,
jamais ceux qu'il survole.

### Pourquoi un mauvais slug est choisi — et pourquoi on ne peut pas le durcir

`scoreSlugAgainstTitle` n'additionne que les correspondances : ce que le slug
porte **en trop** ne lui coute rien. Un seul token partage suffit donc a faire
gagner un candidat quand le bon n'est pas au catalogue.

Les deux filets censes rattraper ca en sont incapables, et c'est **mesure** :

**La confiance titre↔slug.** Un plancher a 0,60 rejetterait 534 lignes. Les
quatorze echantillonnees sont **toutes correctes** — titres francais et
variantes d'orthographe : `shirayuki-aux-cheveux-rouges` (0,41),
`craque-pour-moi-medaka` (0,32), `le-healer-rejete-est-invincible` (0,19),
`amagi-brillant-park` (0,53, « brillant » a la francaise). Le score ne sait pas
distinguer une traduction francaise du bon anime d'un titre anglais du mauvais :
les deux ne partagent qu'un token. **Piste fermee, et il faut le dire, sans quoi
quelqu'un la rouvrira en croyant bien faire.**

**Le nombre d'episodes.** Les sept mauvais slugs tombent tous a ±1 :

| AniList | vrai titre | eps | slug choisi | eps | ecart |
| --: | --- | --: | --- | --: | --: |
| 20818 | Mysterious Joker | 13 | `joker-game` | 12 | −1 |
| 98186 | Youjo Shenki | 13 | `youjo-senki` | 12 | −1 |
| 171019 | Isekai Onsen Paradise | 12 | `isekai-ojisan` | 13 | +1 |
| 112818 | SUPER HXEROS | 12 | `super-crooks` | 13 | +1 |
| 6166 | Cat Planet Cuties | 12 | `lets-play` | 12 | 0 |
| 5079 | Black God | 23 | `black-cat` | 24 | +1 |
| **20779** | **Beyond the Boundary: Daybreak** | **1** | `beyond-the-boundary` | **12** | **+11** |

La porte accepte ±1. Sur un parc ou presque tout fait 12 ou 13 episodes, elle ne
discrimine rien.

La derniere ligne est d'une autre nature : une OVA d'**un** episode posee sur un
panneau de douze, acceptee par la clause « panneau plus gros = cours fusionnes ».
Cette clause acceptait n'importe quel depassement. Resserree pour les fiches
minuscules (< 6 episodes sans `ep_offset`), et le cout a ete mesure avant :
490 lignes entrent dans ce cas, **aucune n'est `verified`** — on n'en retrograde
donc pas une, on empeche seulement de les certifier a tort quand le
verificateur passera.

A egalite de score, le departage se fait desormais sur la couverture avant la
longueur : `hokuto-no-ken` est entierement explique par son titre,
`ken-le-survivant` au quart, et les deux partagent le meme token.

**Ce qui reste ouvert, honnetement** : la moitie VOSTFR. MyDubList couvre la
moitie VF. L'annee de diffusion serait le bon signal — `joker-game` est de 2016,
*Mysterious Joker* de 2014 — mais il faudrait qu'anime-sama l'expose sur sa page
catalogue, et je n'ai pas pu le verifier (le Worker n'a pas joint le site).

### A retenir

- Un statut qui porte une autorite doit etre gagne par **un seul** chemin.
  `verified` en avait deux, dont un qui ne verifiait rien.
- Un score calcule sur ses propres donnees ne voit pas les erreurs que ces
  donnees produisent. Cinq des douze etaient notees 1,00.
- `hlsDirect` etait un bon pari pour la premiere image et un mauvais pour le
  seek. Les deux ne se mesurent pas au meme endroit.
- Mesurer AVANT de conclure a coute trois conclusions ce jour-la : le Worker
  (ferme), le cache navigateur (ouvert), et le resolveur anime-sama qui, lui,
  ne se corrige pas tout seul.

## 2026-09-20 (nuit) — ansembed devant, et trois fausses pistes instructives

**L'ordre ne se change pas en deplaçant une ligne.** Demande : « priorise
ansembed qui est plus rapide a se lancer ». `voiranime-vidmoly` et
`animesama-ansembed` avaient tous deux `speed: 2` et l'egalite semblait
tranchee par l'ordre de declaration. Elle ne l'etait pas : l'ordre effectif
melange trois etages (`speed` ecrit a la main → agregat mesure des visiteurs,
plafond 0,6 → mesures locales de l'appareil, plafond 0,75), et l'agregat placait
deja voiranime devant — **19,3 contre 19,6** au calcul. Les permuter dans le
fichier n'aurait rien change. Il a fallu les separer d'un rang.

Releve dans `server_perf` ce jour-la, qui donne raison a la demande cote VO :

| lecteur | demarrage `t` |
| --- | --: |
| `voiranime-vidmoly-vo` | 3 103 ms (n10) |
| `animesama-ansembed-vo` | **1 312 ms** (n4) |

Cote VF l'agregat ne dit rien d'ansembed. Le rang y est pose sur la foi du
report — c'est l'usage meme de `speed` : un prior, que la mesure corrigera si
elle le contredit. Les rangs sont desormais tenus **sans ex aequo** (1 frembed,
2 ansembed, 3 voiranime, 4 sibnet, 5 uqload) pour que l'ordre ne depende plus
jamais de l'ordre de declaration. Ce qu'on echange est ecrit dans le fichier :
voir-anime gardait des uploads frais plus longtemps, et c'est le verdict de la
page info, le souvenir par anime et la bascule qui rendent l'echange tenable.

**Le montage du lecteur ne coutait rien — mesure avant de corriger.** Le plan
prevoyait de monter Vidstack PENDANT l'extraction, au motif que
`UniversalPlayer` renvoie une div « chargement » tant que l'URL du master est
inconnue : le montage semblait donc suivre les ~2 s au lieu de courir pendant.
Chronometre sur dev avant d'y toucher :

```
  1404  requete embed part
  1528  requete embed FINIE
  1529  1er manifeste demande      <- 1 ms plus tard
  1863  1er segment demande
  2929  PREMIERE IMAGE
```

**1 ms.** `prechargeManifeste` part a la reussite de l'extraction, dans
`essayeDomaine`, donc avant tout rendu React : le montage ne s'intercale nulle
part. Le changement a ete abandonne. La lecon n'est pas « le plan avait tort »
mais « la lecture du code disait ou etait le retour anticipe, pas ce qu'il
coutait » — et un refactor de rendu sur 400 lignes se justifie par une mesure,
pas par une lecture.

**Ce qui a ete retire du chemin critique**, lui :

- la **sonde de liveness** (`isVidmolyEmbedAlive`, HEAD, 3 s de budget) courait
  en serie devant la reponse que l'utilisateur attend, pour n'attraper qu'un
  404 franc — une erreur reseau rend « vivant » de toute facon. Elle ne sert
  plus qu'aux **sondes de fond** (`probe=1`), celles qui peignent les chips et
  que personne n'attend ; le lecteur actif decouvre le meme 404 seul et bascule.
  `probe` n'entre **pas** dans la cle Redis : separer les deux doublerait les
  entrees (budget Upstash) et surtout la sonde ne rechaufferait plus le cache du
  lecteur, donc changer de lecteur repartirait a froid — on echangerait une
  latence contre une autre. Au bord, en revanche, les deux URL sont distinctes,
  ce qui est assume : la separation suit l'USAGE, et chaque population alimente
  son entree (le cas pathologique de 2026-08, `title` present/absent, coupait en
  deux LA MEME population) ;
- le **script du `<head>`** ne s'abstient plus des qu'un ordre de langues
  existe — c'est-a-dire presque toujours. Il lit maintenant le lecteur qui a
  reellement joue la serie (`aniscroll:animeHost`), puis l'ordre que la regle a
  produit au chargement precedent (`aniscroll:earlyPick`). **On ne copie pas la
  regle, on met en cache sa sortie, ecrite par elle** : une copie derive, un
  cache non. Invalide des que la signature de `lang_pref_order` change ;
- l'**extraction ansembed** n'avait qu'un seul candidat de domaine, donc
  `RELANCE_MS` ne relançait rien : une requete qui pend coutait les 6 s de
  l'abandon. Une relance de la meme adresse part passe le delai — et c'est
  desormais la premiere qui ABOUTIT qui gagne, non la derniere qui finit (un
  `Promise.all` annulait le benefice de sa propre relance) ;
- `warmStream` relisait master et variante **par le reseau** alors que
  `prechargeManifeste` les tenait en memoire.

Plus deux constantes mal reglees : `PEREMPTION_MS` valait 30 s, soit la MOITIE
de la duree de vie de l'extraction qu'elle sert (60 s) — une chauffe consommee
entre les deux rendait une URL valable et un manifeste deja jete ; et
`DECOY_BACKOFF_MS` tenait jusqu'a 5,6 s de roue qui tourne avant qu'un autre
lecteur soit tente, ramene a 1,7 s.

**Le script du `<head>` ne passe ni par `tsc` ni par le bundler.** Il part en
clair dans le HTML, ecrit en ES5, et rien ne le verifie. Il est desormais
eprouve hors navigateur sur dix etats de stockage — dont « serie hors catalogue
frembed » et « signature de langues perimee », les deux qui se traduiraient par
une abstention silencieuse, donc par une lenteur que personne ne relierait a ce
fichier.

## 2026-09-20 (soir, 2) — deux pannes que la mesure reseau ne pouvait pas voir

Deux bugs signales a quelques minutes d'intervalle, tous deux rendant la page de
lecture inutilisable, tous deux invisibles aux outils que j'utilisais.

**`ReferenceError: SERVERS is not defined`.** Regression du jour meme :
`SERVERS` etait `require` a l'interieur de trois fonctions de
`pages/en/anime/watch/[...info].js`, et le filtre frembed ajoute a l'effet de
preference l'a ecrit dans une **quatrieme** portee sans le require qui va avec.

Ce qui rend le cas instructif, c'est que **rien de la chaine de verification ne
pouvait l'attraper** : pas la relecture (le nom est defini trois fois dans le
fichier), pas `tsc --noEmit` (le fichier est en JS), pas `next build` (une
variable libre est du JavaScript parfaitement valide). J'ai annonce « build ✓ »
sur du code casse, puis cherche la panne du cote du reseau — en mesurant des
routes au lieu de charger la page. **La console du navigateur avait la reponse
depuis le debut.**

Deux corrections, l'une pour le bug, l'autre pour sa classe : un import de
module unique en tete (la forme qui a permis l'oubli n'existe plus), et
`no-undef` active **sur le JS seulement**. Il rendait 93 faux positifs faute
d'`env` declare ; avec `browser/node/es2022`, zero sur `pages+lib+components+
tools`. Cantonne au JS parce qu'en TypeScript `tsc` fait deja ce controle et que
la regle y bute sur les noms de TYPES (`React.ReactNode` sans import de React).
`next build` fait tourner ESLint : ce bug ne peut plus passer un build.

**Le prefixe `/fr` ne couvrait pas les routes de donnees.** Une page a
`getServerSideProps` voit son URL de donnees construite par Next a partir de
`asPath` — donc du chemin cosmetique `/fr/...` que pose `I18nProvider`. Le
rewrite `/fr/:path*` → `/en/:path*` ne couvrant que les documents, toute
navigation client redemandant les props tombait sur
`/_next/data/<build>/fr/....json` → 404 → `_error`.

Mesure qui isole le fait : `/en/.../frieren.json` rend **200**, `/fr/.../frieren.json`
rend **404** — pour Frieren comme pour l'anime signale, donc ni megaplay ni
frembed n'y etaient pour rien, et **toute** page SSR ouverte en francais etait
touchee. Le document, lui, repondait parfaitement : le bug ne se voyait qu'en
navigation interne, jamais au rechargement ni au partage de lien. Le rewrite
couvre desormais `/_next/data/:build/fr/:path*`, en `beforeFiles` — seul rang
qui passe devant le gestionnaire `_next/data` de Next.

**Au passage, le lecteur fantome qui a mis sur la piste.** `megaplay`, retire de
`lib/servers.js` le 08/09/2026, etait encore ecrit en dur dans les liens
« ouvrir dans le lecteur » de **sept** fichiers. Cosmetique — la page de lecture
choisit son hote d'apres les preferences, jamais d'apres l'URL — mais trompeur
jusque dans la barre d'adresse, au point de designer un coupable innocent. Une
seule fabrique desormais, `watchHref()`, dont le nom vient de
`DEFAULT_SERVER_ID` : il ne peut plus designer un hote disparu.

## 2026-09-20 (soir) — frembed publie son catalogue : 146 titres, et on l'ignorait

**Le fait qui change tout.** frembed a une API publique, `/api/public/v1/anime`,
qui rend chaque titre avec son **id TMDB** — la cle meme sur laquelle notre
resolveur l'interroge. Relevé du 20/09/2026 : **146 entrees** (104 series,
42 films), soit **340 fiches AniList** apres passage par `fribb_map`.

Or on essayait frembed sur TOUT le catalogue, parce qu'il est classe premier
(CDN direct, ~100 ms). Pour l'immense majorite des animes, cela voulait dire :
une lecture Fribb, un appel a l'API frembed, une sonde du CDN — **1,66 s
mesurees** — pour apprendre « absent ». Plus deux sondes de chip par ouverture.
Plus un chip qui s'allume avant de s'eteindre. Tout cela pour une reponse que
frembed publie.

Une table `frembed_catalog`, synchronisee chaque nuit par une GitHub Action
(donc **zero invocation Vercel** : le script parle directement a frembed et a
Turso), rend la reponse gratuite. La route repond « absent » sans rien resoudre,
et le navigateur ne propose meme plus frembed pour un anime qu'il n'a pas.
Garde-fou : **table vide = liste inconnue = ancien comportement**. Une panne de
synchronisation ne doit pas eteindre le lecteur le plus rapide du site, et le
script refuse d'ecraser la table avec une liste vide ou minuscule.

**La page info publiait son PARI, pas son verdict.** Signale le meme jour : dix
secondes passees sur la fiche, clic sur « Regarder », frembed demarre, echoue,
vidmoly prend le relais. `setPlannedServer` etait appele **avant** le moindre
test, et la page de lecture ouvrait ce serveur sur parole. Le relais porte
desormais un verdict — `verifie` / `recales` — et la page de lecture n'ouvre
plus un hote que la fiche vient de prouver mort.

**Et le test mentait aussi.** `warmStream` telechargeait bien 256 Ko du premier
segment, mais le `fetch` etait suivi d'un `.catch(() => {})` et la fonction
renvoyait `true` quand meme : un hote dont le manifeste repond et dont les
**segments** sont refuses (403 du CDN) passait pour sain. Il juge maintenant le
segment, et teste dans les memes conditions que la lecture (`no-referrer` sur un
flux direct, comme le lecteur le pose sur le `<video>`).

**Chemin froid anime-sama : ce qui etait en serie sans raison.**
- `findAnimeSamaSlug` lancait **5 a 12 recherches catalogue l'une apres
  l'autre** (5 s de plafond chacune) **sans sortie anticipee** — alors que le
  score se calcule sur l'ensemble des reponses et que la fusion se moque de
  l'ordre. 2 a 8 s, le premier poste du chemin froid. En parallele, plafonnees
  a huit.
- `pickLangDirForHost` enchainait jusqu'a 4 `episodes.js` (`vf`, `vf1`, `vf2`,
  `vf3`). Depart **hedge** : le premier seul, les autres seulement s'il tarde
  (250 ms) ou ne donne rien — un `Promise.all` sec aurait ajoute trois requetes
  Worker inutiles a chaque resolution, `vf1/vf2/vf3` n'existant presque jamais.
- Les membres Fribb d'une franchise sont charges en parallele (leurs ids sont
  tous connus d'avance, contrairement a la marche PREQUEL/SEQUEL).
- Le suiveur du verrou **dormait 350 ms avant de regarder le cache**, et si le
  leader depassait 6 s il refaisait **tout le scrape lui-meme** — 6 s brulees
  plus 8 a 13 s de resolution contre un `maxDuration` de 15, donc deux timeouts
  au lieu d'un. Il regarde d'abord, et rend la main (503, le client reessaie)
  si le leader travaille encore. La cadence de 350 ms est CONSERVEE : elle
  protege le budget de commandes Upstash, ce que son commentaire explique.
- La lecture de `player_map` part en meme temps que la resolution du titre, et
  `getPlayerMap` deduplique enfin ses vols en cours.
- `isIframeReachable` (sonde de 4 s) supprimee : appelee nulle part.

**Le lecteur retient qui a marche.** Rien ne reliait un anime a un hote :
`serverPerf` mesure les hotes globalement, `animeServerPref` attend un clic, et
l'instantane de disponibilite est lu APRES le premier rendu. La meme bascule
ratee se rejouait donc a chaque ouverture. `animeHostMemory` retient l'hote qui
a **reellement rendu une image** pour cette serie — la seule preuve qui vaille.

**Episode suivant, prepare a l'APPARITION du bouton** (debut de l'ED, ou fin de
l'episode) et non a son survol : l'enchainement automatique ne survole rien et
repartait a froid. On y prepare le FLUX (extraction + manifeste), pas seulement
la source — le jeton etant lie a l'IP et a l'instant, plus tot ne servirait a
rien. Survol d'une ligne de la liste aussi, par delegation.

**Manifeste precharge.** Des que l'extraction rend l'adresse du master, on ouvre
la connexion vers le CDN (son nom change a chaque resolution : aucun preconnect
ecrit dans la page ne peut le couvrir) et on telecharge le manifeste — plus la
variante de depart. hls.js les lit ensuite **en memoire** via un `loader`
dedie, au lieu de deux allers-retours sur un CDN lent.

**Consolidation.** La famille de domaines vidmoly existait en **cinq copies**
litterales dans deux ordres, avec la regex reecrite a la main a chaque fois :
elle vit dans `lib/players/vidmolyDomains.js`, regex DERIVEE de la liste. Et
~300 lignes nettes de code mort sont parties : CoorenLabs (4 resolveurs qu'aucun
dispatch n'atteignait), la branche megaplay, `EXTRACTABLE_HOSTS` (15 entrees →
2), les aiguillages de `getExtractor` vers des hotes retires, quatre ids
fantomes d'`ANIMESAMA_SERVERS`. `hostRegistry` surveille desormais le sens
inverse (mapping sans serveur) — c'est ce trou qui avait laisse `megaplay` dans
trois des quatre listes d'hotes du depot.

**Reste ouvert** : les outils OP/ED en Python gardent `megaplay` et il leur
manque toujours `frembed` dans `MULTI_HOSTS` — la derive que leur propre
commentaire signale. Y toucher engage les skips deja stockes, d'ou le garde qui
avertit plutot que de lever.

## 2026-09-20 — hls.js jetait son premier segment, et le bouton play mentait

Chronologie CDP, profil Chrome neuf, One Piece 1100 sur ansembed (le lecteur
par defaut), `tools/browser-check` + un script de chronologie maison :

| | avant |
| --- | --: |
| document (HIT) | 0,33 s |
| `/api/v2/source` (HIT) | 0,46 s |
| `/api/v2/episode` (HIT) | 0,76 s |
| element `<video>` | 1,5 s |
| **bouton play affiche** | **4,4 s** |
| premiere image | **17,4 s** |

**Le bouton play mentait.** Il etait garde par `canPlay` de Vidstack — qui,
sur un flux HLS, emet un `canplay` de SYNTHESE des que la playlist de niveau
est lue (`_onLevelLoaded`), avant tout segment, `readyState` a 0. D'ou le
signalement : on clique, le bouton disparait (la video n'est plus en pause),
et l'ecran reste noir plusieurs secondes. Il attend maintenant une image
DECODEE sur l'element lui-meme, et une roue occupe l'attente — Vidstack ne
dessine la sienne que tant que `canPlay` est faux, c'est-a-dire pas pendant
cette fenetre-la. `preload` n'etait pas pose non plus (« metadata ») : sans
correctif, un MP4 progressif s'arretait apres l'entete et le bouton n'arrivait
jamais.

**hls.js jetait son premier segment.** En qualite auto sans debit memorise, il
charge `_l/seg-1` pour TESTER la connexion — un fragment `bitrateTest` n'est
jamais ajoute au tampon —, puis bascule sur `_n` et redemande le meme segment,
que vmpx.online a mis **10 s** a livrer. Un segment jouable etait arrive a
5,8 s ; la premiere image est tombee a 17,4 s. Et le correctif du 19/09 avait
le travers inverse : avec un debit memorise, on partait d'emblee au plus haut
niveau, dont le premier segment pese 8x celui du plus bas.
Regle posee : **partir bas, monter tout de suite**. `testBandwidth: false`
toujours, estimation de depart = debit memorise x 0,25, l'ABR remonte des le
2e segment avec la vraie mesure. Le debit est desormais range PAR CDN
(domaine enregistrable) et non par profil direct/proxifie : frembed (~100 ms)
et vidmoly (plusieurs secondes) etaient melanges, l'un reglait le depart de
l'autre.

**hls.js etait telecharge DEUX fois.** Vidstack le charge depuis
`cdn.jsdelivr.net/npm/hls.js@^1.0.0` (autre origine, DNS+TLS a froid, version
flottante, dependance externe) — alors que `HoverPreview` l'importe
statiquement, donc le bundle en servait deja un exemplaire de 572 Ko. Il vient
maintenant du bundle seul (`provider.library = () => import("hls.js")`,
version epinglee a celle que servait jsDelivr), precharge avec le chunk du
lecteur.

**Ce que le lecteur attendait pour rien.**
- Le chunk du lecteur ne partait qu'au PREMIER RENDU de `<UniversalPlayer>`,
  donc apres la source et la liste d'episodes. Il part a l'evaluation du module
  de la page (`preloadPlayerCode`).
- `playerNode` rendait une roue tant que `episodeNavigation` etait nul, et
  celui-ci attendait `/api/v2/episode`. Or l'URL porte le numero d'episode :
  on pose la navigation minimale tout de suite, la vraie liste l'enrichit.
- L'extraction vidmoly essayait ses domaines strictement l'un apres l'autre
  (2,2 s pour ansembed) : course decalee de 700 ms, le premier master gagne.
- La sonde de vignette (`blindProbeSrc`) tirait une COPIE du debut du fichier
  par le Worker pendant que le vrai flux chargeait son premier segment, pour un
  verdict que l'autoplay ne lit jamais — le voile tombe sur `data-started`.
  Coupee dans ce cas.

**Deux bugs trouves en lisant.**
- `PREFERRED_FALLBACK_ORDER` etait encore lu dans le filet de securite de la
  page de lecture alors que la constante n'existe plus (retiree avec la liste
  ecrite a la main) : ReferenceError dans un `useEffect`, donc page emportee,
  des qu'aucun ordre de langues n'etait regle.
- Le gestionnaire `hls-error` lisait `playerRef.current?.el` avec `streamData`
  en dependance. Sur le chemin d'extraction navigateur — ansembed et vidmoly,
  donc le lecteur PAR DEFAUT — le rendu qui change `streamData` affiche
  « Loading… », il n'y a pas encore de `<MediaPlayer>` ; quand l'extraction
  aboutit, `streamData` n'a pas bouge et l'effet ne repassait pas. Ni la
  detection « flux disparu » (401/403/404/410) ni la reprise (`startLoad` /
  `recoverMediaError`) n'etaient donc JAMAIS posees sur l'hote le plus
  utilise. Meme defaut sur l'effet anti-spam de seek. Les deux s'accrochent
  desormais a `playerElState`.

**Le doute, un etat qu'on ne nommait pas.** Entre « tout va bien » et
« erreur », il n'y avait rien : un flux dont les segments n'arrivent jamais
restait noir le temps des retries d'hls.js (jusqu'a 30 s par segment) puis des
5 s de Vidstack. Le lecteur emet maintenant `onDoubt` (extraction qui depasse
2,5 s, aucune image a 3,5 s, deux erreurs de chargement non fatales) et la page
prechauffe le lecteur SUIVANT en parallele, sans rien interrompre : si ca
repart, le prechauffage est perdu et tant mieux. Passe 10 s sans image (15 s en
MP4 progressif), le lecteur est declare mort et la page bascule sur celui qui
est deja chaud. Le suivant est choisi par `pickNextServer`, extrait de
`markFailed` et partage avec le filet de securite — sans quoi on prechaufferait
un lecteur pour en ouvrir un autre.

**Page info : une chaine, pas un seul lecteur.** `runCritical` n'en prechauffait
qu'UN ; s'il ne repondait pas, personne ne prenait le relais. `warmChain`
descend jusqu'a 3 candidats, mais ne lance le suivant que sur une mort
(absence, hote a terre, manifeste injouable) ou un silence de 2,5 s — le cas
normal coute donc toujours UNE resolution, ce qui etait tout l'enjeu : huit
scrapes par visite d'une page que la plupart des gens quittent sans rien
regarder, c'etait le poste le plus cher du site.
Au passage, `warmStream` ne chauffait rien : il prenait la premiere URI d'un
MASTER, qui est une playlist de VARIANTE et non un segment. Il descend
maintenant jusqu'au vrai segment, par la variante qu'hls.js demandera.

**Frembed.** Le domaine d'arrivee apres redirection n'etait retenu nulle part :
chaque appel payait la redirection PLUS la vraie requete, jusqu'a ce que
quelqu'un edite la constante. Il est desormais memorise (Redis `frembed:base`,
7 j, une ecriture par demenagement) — le prochain demenagement se repare seul.
Et un master lisible ne dit pas qu'une VARIANTE l'est (deux chemins
differents) : la premiere variante est verifiee en parallele des sous-titres,
donc sans allonger la reponse.

## 2026-09-19 — Frembed a demenage ; le lecteur demarre deux fois plus tot

**Frembed mort** (`bc5ac24`) : `frembed.casa` redirige (302) vers
`frembed.surf`. `fetch` suit la redirection mais garde le Referer de l'ancien
domaine, que l'API refuse : 403 sur tout, `/source` en 503, les chips VF et VO
morts. Base passee a `frembed.surf`, et si une redirection finit en refus, un
second essai part avec le Referer du domaine d'arrivee — le prochain
demenagement se rattrape sans deploiement. Verifie dans Chrome : master, VTT et
video en 200 depuis `free.finepulfe.xyz`, `readyState` 4. (Ce CDN repond un
challenge Cloudflare a un UA curl : tester avec un UA navigateur.)

**Demarrage du lecteur** (`60caa2c`), chronologie CDP sur ansembed/One Piece 1 :
tout etait en cascade, premiere image a 3,4-5,2 s.
- l'embed ansembed partait a 1,29 s pour un `/source` repondu a 0,4 s : il
  attendait le code du lecteur, son montage, puis l'import de `clientVidmoly`.
  La page lance maintenant l'extraction des la reponse (`warmVidmolyClient`,
  appele AVANT `setHlsData` — un effet parent passerait apres celui du
  lecteur) et le lecteur reprend la promesse (`takeWarmVidmoly`, usage
  unique, 60 s, sous son delai de 6 s) ;
- hls.js vient de jsDelivr, charge par vidstack : `preload` dans le HTML (sans
  `crossorigin`, comme le `<script>` que vidstack injecte) ;
- le TEST DE DEBIT d'hls.js (1er segment en 480p, jete, recharge en 1080p :
  ~0,5 s) est coupe quand un debit mesure existe : `aniscroll:hlsBandwidth`,
  par profil proxifie/direct, 7 jours, redonne en `abrEwmaDefaultEstimate`.
  Premiere visite inchangee.
Second passage mesure : premiere image a 0,96 s, directement en 1080p.

## 2026-08-31 — Frembed connait les films, et sendvid n'existe plus

Deux hotes, deux verdicts opposes tires de la meme question : « ce que notre
mapping declare, l'hote le sert-il vraiment ? »

### Frembed avait un second index qu'on n'interrogeait jamais

Frembed range les series sous `type=serie` (id TMDB **tv** + saison + episode)
et les films sous `type=movie` (id TMDB **movie**, sans coordonnees). On ne
lisait que `tmdbTvId` : tout film sortait sur « no tmdb.tv mapping » alors que
le fichier etait la. Fribb nous donnait l'autre id depuis le premier jour
(`tmdb_movie_id`, deja ingere et stocke) — il ne manquait que de le lire.

Verifie apres coup sur dev : Suzume, Les Enfants du temps, Silent Voice et Your
Name repondent tous, la ou les quatre etaient absents le matin.

**Ce qui n'etait PAS transposable des series.** Les 12 series sondees renvoient
toutes une source unique `Premium`, dont le master declare les deux pistes audio
`fr` et `ja` — c'est ce qui autorisait a peindre les deux chips sans rien
verifier. Les films, non : Your Name arrive en `Free VF`, **une seule** piste
muxee, sans liste de rendus et sans le moindre sous-titre. Le chip VO y aurait
epingle un `ja` introuvable et joue le doublage francais en silence — la panne
qu'un spectateur ne peut pas diagnostiquer.

D'ou `frembedCarriesAudio`, qui repond dans cet ordre : la liste des rendus
quand le master en publie une, le label de la source sinon (c'est alors le SEUL
signal de langue du payload), et le francais par defaut — frembed est un hote
francais et ses uploads mono-piste sont des doublages. La comparaison passe par
les memes alias que les sous-titres : le manifeste melange les normes (`fr`/`ja`
cote audio, `fra`/`eng` cote sous-titres), et un `slice(0,2)` seul aurait fait
de `jpn` un `jp` qui n'egale aucun `audioLang`.

Deux garde-fous en plus, tous deux pour la meme raison — un id film designe UN
fichier : la route film n'est ouverte que sur l'episode 1 (une fiche film a
plusieurs episodes n'a rien a quoi rattacher les suivants), et AniList n'est
interroge que dans le cas ambigu ou les deux ids existent, pour ne rien couter
aux series.

**Piege de mesure, note pour la prochaine fois** : mes deux premiers essais sur
dev ont repondu « absent » apres le deploiement, alors que le code etait bon.
C'etait le cache negatif de 600 s pose par MA sonde d'avant-deploiement. On ne
peut pas l'invalider — la cle est `(server, aniId, episode, sub)` — mais on peut
la contourner : `&sub=dub` change la cle et force le recalcul. Deuxieme piege du
meme genre : j'avais teste « Silent Voice » sur un id TMDB errone (378148 au
lieu de 378064) et conclu que frembed ne l'hebergeait pas.

### Sendvid : ce n'est pas l'extraction qui casse, c'est le site

`sendvid.com` repond **502 sur toutes ses urls, page d'accueil comprise**, avec
une page « We are experiencing technical difficulties » de 1 146 octets. Verifie
depuis deux reseaux (la ligne d'ici et le Worker Cloudflare) : ce n'est ni un
blocage d'egress ni un anti-bot.

Avant de le retirer, un bug reel a corriger dans l'extracteur, parce qu'il aurait
survecu au retour de l'hote : **chaque 502 etait publie comme une absence
prouvee**, mise en cache negatif 6 h. Sendvid serait revenu que les chips
seraient restes eteints. C'est exactement le partage que sibnet avait deja pose
le 08/08 — seul un 404 prouve qu'un episode n'existe pas, un echec de transport
ne prouve rien — et sendvid ne l'avait jamais recu. Il l'a maintenant : 404 =
absence, tout le reste = transitoire, et les 5xx/429 portent `hostDown` (que
`serverVisibility` traite deja comme un verdict de masquage, sans cache
negatif). La page de maintenance servie en 200 est detectee a part, sinon elle
ressortait en « no source found », c'est-a-dire en absence prouvee — le meme
piege par une autre porte.

Puis retrait, sur demande. **Cinq ancrages partent ensemble**, et c'est la seule
chose a retenir de l'operation : les deux chips (`lib/servers.js`), les deux
correspondances (`lib/hostRegistry.js`), la cle de `host_versions.json`,
`MULTI_HOSTS` du detecteur, et les deux entrees d'`ANIMESAMA_SERVERS`. Les trois
listes d'hotes affiches restent en phase (6 de part et d'autre), ce que le garde
de `hostRegistry.js` verifie au chargement. Aucune donnee OP/ED perdue a la
purge : `oped_host_skips` ne portait aucune ligne sendvid (table vide, comptee
avant de toucher au code). L'extracteur, lui, reste en place.

A savoir si la question revient : anime-sama continue de lister les embeds
sendvid (25 sur la S1 VF de SnK), donc **aucun signal en amont n'annoncera son
retour** — il faudra reposer la question a la main.

### Reste ouvert

`frembed` figure dans `DISPLAYED_HOSTS` et dans `host_versions.json`, mais le
detecteur ne le resout pas : ni `MULTI_HOSTS`, ni resolveur dans
`bridge/resolve.mjs`. `oped_host_skips` ne portera donc jamais de ligne frembed,
et ses spectateurs retombent sur l'agregat reconcilie — les minutages d'un AUTRE
encodage.

## 2026-08-30 (soir) — Les sous-titres fantomes de frembed, et la position qui revenait

Trois symptomes signales plusieurs fois, que j'ai tente de corriger a l'aveugle
sans les mesurer. Deux d'entre eux n'etaient qu'un seul bug, et le troisieme
etait dans un fichier que je n'avais pas regarde.

### La quatrieme piste que personne ne voyait

Le master de frembed ne sert pas que la video :

```
#EXT-X-MEDIA:TYPE=SUBTITLES,...,NAME="FR Forced : SRT",DEFAULT=YES,AUTOSELECT=YES,FORCED=YES
#EXT-X-MEDIA:TYPE=SUBTITLES,...,NAME="FR Full : SRT",DEFAULT=NO,AUTOSELECT=NO,FORCED=NO
```

Avec `renderTextTracksNatively` a `true` — le defaut d'hls.js, jamais touche —
hls.js cree une TextTrack NATIVE par rendition. La liste de Vidstack en
contenait donc **quatre** (nos deux sidecar + les deux siennes) la ou le menu
n'en affichait que deux. Tout le reste en decoule :

- **Aucune ligne surlignee en rose.** `activeTrackIdx` est compte sur la liste
  de Vidstack, `activeIndex` du menu sur la notre. Des que l'index actif tombait
  sur une fantome (2 ou 3), il sortait de la plage du menu : la bascule affichait
  « active », des sous-titres s'affichaient, et aucune ligne n'etait cochee. Le
  chemin le plus court pour y arriver : `moopa.subs.lang` avait ete enregistre a
  `fra` (le code a trois lettres du manifeste, que portent les fantomes), et
  `findByLang("fra")` ne matchait donc QUE des fantomes.
- **Des sous-titres en VF malgre `subtitlePref: "none"`.** La piste `DEFAULT=YES`
  est la forcee ; c'est elle que notre propre boucle passait a `showing`.

`hls.subtitleDisplay = false`, pose le matin meme, ne pouvait pas suffire : il
empeche l'AFFICHAGE, pas la CREATION — donc pas le decalage d'index. La coupure
juste est `renderTextTracksNatively: false`, posee dans `onProviderChange` hors
des deux profils HLS : ce n'est pas un reglage de resilience mais une regle de
l'application (les sous-titres sont toujours sidecar, seule liste que le menu et
l'editeur de style savent voir). `subtitleTrack = -1` complete, pour ne meme pas
telecharger les WebVTT d'une piste qu'on sert deja.

**Lecon** : j'ai corrige trois fois notre liste de pistes et notre logique de
preference alors qu'une SECONDE liste, invisible depuis le code que je lisais,
etait geree en dessous. Trente secondes de `curl` sur le manifeste — ce qui a
finalement tranche — auraient economise les trois tentatives.

### Deux fautes de plus sur le meme defaut

- `default={t.default || i === 0}` rallumait la premiere piste au niveau de
  Vidstack meme quand la source annonce `none`. Le repli « a defaut, la
  premiere » ne vaut que pour une source qui ne s'est pas prononcee.
- **`selectSubtitleTrack` enregistrait la preference meme appelee par la passe
  AUTOMATIQUE.** Des le premier episode jamais regarde, `moopa.subs.enabled`
  valait « 1 » — un choix que personne n'avait fait, et qui primait ensuite pour
  toujours sur le defaut de la source. D'ou un `subtitlePref: "none"` qui ne
  pouvait structurellement jamais s'appliquer. Le parametre `persist` distingue
  desormais un geste d'une application de nos regles, et la cle est renommee
  (`aniscroll:subs.enabled`) : la valeur ecrite par le bug ne doit pas survivre
  a sa correction.

### La position de lecture qui revenait apres « restaurer les reglages »

`clearAllProgress` avait ete corrige le matin (vider, ne pas supprimer) et
etait juste. Mais **`restoreDefaultSettings` porte encore le meme defaut**, et
c'est LUI qu'on presse en croyant tout remettre a zero : son balayage des cles
`aniscroll:*` emportait `aniscroll:progress` par `removeItem`. `readKind` rend
`null` sur une categorie entierement absente, `pullAll` lit ce null comme « cet
appareil n'a rien » — et reecrit la copie du compte. 12:42 revenait au
rechargement.

Il delegue maintenant a `clearAllProgress` et pousse l'effacement, et il est
devenu `async` : le `window.location.reload()` a 600 ms coupait la requete en
vol, ce qui aurait suffi a reproduire le bug par un autre chemin.

**Lecon** : j'avais REPERE ce defaut sur `restoreDefaultSettings` et choisi de
ne pas y toucher « en attendant une decision ». Un defaut deja demontre ailleurs
dans la meme session n'a pas besoin d'arbitrage ; le laisser en place, c'est
signer le meme bug une deuxieme fois.

## 2026-08-30 (soir) — Un lecteur qui ne marche pas ne s'affiche plus

Retour en arriere assume sur la regle du 29/08 (« l'absence prouvee masque,
l'echec grise »). Elle etait defendable en principe — une panne se termine, un
hote retabli doit rester atteignable — mais elle ne se lit pas : cote
spectateur, un « Sibnet » gris qui ne joue rien est un lecteur casse, pas une
invitation a reessayer. Signale sur *Jaadugar: A Witch in Mongolia*, ou sibnet
n'a tout simplement rien.

Desormais **tout echec retire le chip**, dans `shouldShowServer` — donc d'un
seul endroit, et la barre, le raccourci `z` et le lecteur de secours de la carte
d'erreur suivent ensemble.

**Pourquoi ca ne rejoue pas le bug du 17/08** (« sibnet s'affiche puis
disparait »). Le filtre qui manquait alors existe maintenant en amont :
`markFailed` n'inscrit dans `failedServers` que l'absence prouvee, le
`hostDown`, et l'echec d'un hote **jamais confirme**. Un 503 sur un hote deja
vu marcher n'y entre pas — il dit « je n'ai pas pu savoir », pas « ce lecteur
n'existe pas ». On ne masque donc que des VERDICTS, jamais une
non-connaissance. C'est cette asymetrie, et elle seule, qui rend la regle
simple tenable ; la retirer ferait revenir le clignotement.

Deux filets restent : le lecteur ACTIF est toujours peint, meme apres son echec
(sinon on regarde un flux qu'aucun chip ne designe — et son infobulle devient le
seul endroit ou lire la raison, d'ou le `title` desormais inconditionnel), et
l'etat est remis a zero au changement d'episode.

Le gris ne veut donc plus dire « en panne » : il ne reste qu'a `degradedServers`
— resolu et jouable, par une voie amoindrie. `aria-disabled` saute avec, il
mentait sur une chip parfaitement utilisable. Et le raccourci `z` perd son
second filtre (`sains` vs `visibles`) : les deux ensembles sont maintenant le
meme, le garder aurait fait croire a une distinction disparue.

Ce qu'on perd, en toute honnetete : un hote qui tombe puis se releve pendant
qu'on est sur la page ne revient qu'au prochain episode ou au rechargement. Le
prix parait juste — cet hote-la ne se releve, precisement, que s'il avait deja
ete confirme, cas que `markFailed` n'inscrit pas.

## 2026-08-30 — Frembed : le premier lecteur qui ne passe par aucun proxy

Nouvelle source, indexee sur TMDB. Deux requetes, aucun jeton :
`GET frembed.casa/api/streaming/player?tmdb=&type=serie&sa=&ep=` rend un
`master.m3u8` direct sur `free.finepulfe.xyz`.

**Les deux portes sont inversees, et c'est le piege du dossier.** L'API EXIGE
un `Referer: frembed.casa` (403 sans). Son CDN REFUSE ce meme referer (403) et
sert tout le monde d'autre. D'ou : l'appel serveur l'envoie, la lecture le
retire (`directUrl` -> `referrerPolicy="no-referrer"`). Se tromper de sens ne
donne pas un flux degrade, il donne 403 des deux cotes.

**Ce que ca vaut** (10 titres sondes, 9 identiques) : 1080p, fMP4/CMAF, DEUX
pistes audio `fr` + `ja` dans le MEME manifest, sous-titres FR forced + full en
piste HLS, `Access-Control-Allow-Origin: *`, `max-age=3600` derriere Cloudflare.
Le CORS ouvert est l'interet principal : **c'est notre seule source qui ne
touche ni le Worker, ni le Fast Origin Transfer, ni le budget Fluid** — le
navigateur tape le CDN en direct. D'ou `speed: 1`.

Deux chips (VF/VO) plutot qu'un chip `multi` a la megaplay, pour qu'ils tombent
dans les groupes que la preference de langue pilote deja. Ils resolvent la meme
URL et ne different que par la piste audio epinglee (`audioLang` ->
`hls.audioTrack` dans UniversalPlayer). Les deux pistes sont `DEFAULT=NO` : sans
l'epinglage, un choix VOSTFR jouerait le doublage francais. Corollaire pour le
detecteur OP/ED : les lignes `(frembed, vf)` et `(frembed, vostfr)` decrivent le
MEME encode, leurs minutages sont identiques par construction.

### Le vrai travail : la numerotation

Frembed herite des saisons TMDB, pas d'AniList. Trois formes, et la troisieme
n'etait pas prevue :

1. **Direct** — la saison detectee existe : `(S, ep)` tel quel. Le cas courant.
2. **Fusion** — TMDB replie plusieurs saisons AniList en une (Jujutsu Kaisen :
   pas de saison 2 du tout). La saison demandee est ABSENTE -> on repasse par la
   ligne absolue avec l'offset de `resolveMergedOffset`, deja ecrit pour les
   panneaux fusionnes d'anime-sama.
3. **Decoupage en arcs** — One Piece : 22 « saisons » TMDB pour une entree
   AniList numerotee en absolu.

**La lecon, mesuree** : j'indexais d'abord par POSITION dans la concatenation
des saisons. Faux. Les tableaux de frembed portent les numeros d'episode REELS
et leur catalogue a des trous — One Piece expose 1021 episodes etales sur les
labels 1 a 1155, soit **134 manquants**. Compter jusqu'au 500e creneau tombait
sur l'episode **577**, le mauvais arc, en silence. La recherche se fait donc par
LABEL : exact, et un label non heberge est une absence honnete (les episodes
998-1001 de One Piece ne sont vraiment pas la, 1050 et 1100 oui).

Deux garde-fous plutot qu'une devinette :
- une saison >=2 qui retombe a l'offset 0 est, par definition, l'episode de la
  saison 1 -> on REFUSE. `resolveMergedOffset` rend 0 des qu'il ne peut pas
  ancrer, et frembed hebergeant MOINS d'episodes qu'AniList n'en compte suffit a
  le faire decliner. Un chip perdu vaut mieux qu'un episode faux que le
  spectateur n'a aucun moyen de detecter ;
- la ligne absolue n'est prise pour une saison qui EXISTE que sur un feuilleton
  d'au moins 6 saisons TMDB. Sinon une serie de 12 episodes a moitie hebergee se
  ferait « sauver » vers l'episode 1 de la saison suivante.

Le mapping AniList -> TMDB ne coute aucun appel : `themoviedb_id` de Fribb est
un cross-map statique deja ingere. Son champ faible est `season` — precisement
celui qu'on ne lit pas.

### Correctif du meme jour : « il manque les sous-titres en VO »

Deux defauts qui se cumulaient, tous deux dans la selection de piste du lecteur
et tous deux plus larges que frembed :

1. **Les codes de langue.** `findByLang` comparait `t.language === "fr"` en
   egalite stricte. Frembed declare ses pistes en ISO 639-2 (`LANGUAGE="fra"`),
   donc ni la preference enregistree ni la langue du site ne trouvaient quoi que
   ce soit, et la selection retombait sur `firstAvailable`. Un `norm()` replie
   desormais les codes a trois lettres (et le doublet fra/fre) sur ceux a deux.
2. **Les pistes forcees.** Une piste FORCED ne porte que les panneaux a l'ecran,
   pas les dialogues : ce n'est pas un substitut. Frembed en expose deux sous la
   MEME langue, la forcee en premier et marquee `DEFAULT=YES` — donc le repli du
   point 1 tombait pile sur la quasi-vide. A langue egale on prefere maintenant
   la piste complete, sauf si la source demande explicitement la forcee.

D'ou `subtitlePref` sur le flux : `forced` pour le chip VF (un doublage ne veut
que les panneaux), `full` pour le chip VO. Meme mecanique de passage que
`audioLang`.

**Ce correctif etait insuffisant** — il operait sur une liste vide. Voir la
suite.

### Deuxieme passe : le bouton sous-titres n'apparaissait meme pas

Le rapport « il manque toujours les sous-titres, et pas de bouton » a invalide
le diagnostic ci-dessus. Trois barrages empiles, dont le dernier est le vrai :

1. **hls.js rend les pistes en NATIF par defaut** (`renderTextTracksNatively`
   n'est pose nulle part), donc il n'emet jamais l'evenement non-natif que
   Vidstack ecoute : `player.textTracks` restait VIDE. Le tri par langue de la
   passe precedente travaillait donc sur rien.
2. **La liste du menu vient de `streamData.subtitles`**, pas des pistes du
   manifeste. Rendre `subtitles: []` garantissait un menu vide.
3. **`subMode` se deduisait du `lang` du serveur** : `vo` -> `"hard"`,
   c'est-a-dire « incrustes, rien a basculer ». Le raccourci ne tenait que tant
   que VO signifiait anime-sama. Frembed est un serveur `vo` a sous-titres
   SOUPLES — categorie qui n'existait pas — et le bouton expliquait qu'il n'y
   avait rien a regler pendant que deux pistes valides dormaient.

**La sortie est le sidecar.** Chaque rendition de frembed est une playlist d'une
ligne pointant un unique `subtitle.vtt` (`text/vtt`, `ACAO: *`). L'API les
resout donc en pistes sidecar ordinaires — le chemin que megaplay emprunte
deja, ou le bouton CC, l'editeur de style et le menu de langue marchent tous.
Cout : le master plus les renditions, en parallele, mis en cache 5 min comme
n'importe quelle resolution.

Mesure qui confirme le symptome d'origine (Chainsaw Man ep1) :

| piste | taille | cues |
|---|---|---|
| FR Forced (etait choisie par defaut) | 3 035 o | **38** |
| FR Full | 13 634 o | **228** |

38 cues, c'est la chanson du generique et les panneaux : sur de l'audio japonais
ca se lit comme une absence totale de sous-titres.

Deux pieges refermes au passage :
- **ne pas proxifier les sous-titres d'un flux direct**. Le Worker refuse les
  hotes hors liste (410) : proxifier un `.vtt` deja CORS-ouvert transformait une
  piste vivante en piste morte ;
- **`hls.subtitleDisplay = false`** sur l'instance (propriete d'instance, pas
  cle de config en hls.js 1.4). Sans ca hls.js peignait sa piste `DEFAULT=YES`
  — la forcee — PAR-DESSUS le sidecar qui porte les memes dialogues.

`subMode` se decide desormais sur les pistes reellement presentes ; le `lang` ne
repond plus que pour une source qui n'en fournit aucune.

### Pourquoi `speed: 1` (mesure, pas intuition)

Depuis une connexion francaise, sur le meme master AoT S1E1 :

| | TTFB | debit |
|---|---|---|
| CDN frembed, direct | **88-105 ms** | 6,2-9,6 Mo/s (segment de 10 s = 7,8 Mo en 0,8-1,3 s) |
| le MEME fichier via `proxy.aniscroll.com` | 430-720 ms | — (410, le Worker refuse cet hote) |
| resolution (1 appel API frembed) | 147-174 ms | une requete, aucun scraping |

Le saut par le Worker coute donc ~350-600 ms sur le manifeste **et sur chaque
segment**. A cela s'ajoute la resolution : un appel ici, contre 4 a 8 fetches
amont pour anime-sama. Reserve honnete : mesure depuis UNE localisation, et la
ligne « via proxy » est lue sur un refus 410 — elle date le saut reseau, pas un
transfert complet. De toute facon `speed` n'est qu'un a priori : `serverPerf`
le remplace des que les mesures reelles des visiteurs arrivent.

## 2026-08-30 — L'ordre des lecteurs : fige a l'ecran, partage entre visiteurs

Trois defauts d'un seul mecanisme — le classement des lecteurs — signales le
meme jour.

**Il bougeait sous les yeux.** `commitSession()` emet `SERVER_PERF_EVENT` a
chaque fin de session de mesure ; `useServerPerfRank` y etait abonne, et
`serverPerfRank` relisant localStorage a chaque appel, la rangee de chips se
RETRIAIT en pleine lecture. Une barre de choix se lit autant a la position
qu'au nom : on y revient par reflexe, sans relire. Un ordre qui bouge tout seul
detruit ce reflexe, et apprendre en direct ne vaut pas ce prix — les mesures
d'une page servent tres bien a la suivante.

`serverPerfRankFrozen` prend donc un instantane a la premiere demande et le
garde jusqu'au rechargement, navigation interne comprise. Les QUATRE
consommateurs y passent ensemble (selecteur, raccourci « lecteur suivant »,
lecteur de secours, choix par defaut de `pickServerForLangs`) : un ordre
affiche qui differe de l'ordre choisi aurait ete une divergence de plus, et ce
fichier en a deja paye une.

**Il ne mesurait pas le debit.** Demarrage, stall, seek et qualite ne disent
rien du DEBIT SOUTENU — or c'est lui qui separe le mieux les hotes. Sibnet sert
un MP4 progressif a 674 Ko/s : ca ne produit ni stall (la lecture n'a pas
commence) ni mauvais seek (personne n'a saute), seulement une attente que rien
n'enregistrait.

Nouveau critere `b` : le temps mis pour constituer **20 s d'avance** devant la
tete de lecture. Comparable entre HLS et MP4 progressif, sans en-tete a
negocier (`transferSize` vaut 0 en cross-origin sans Timing-Allow-Origin), sans
requete ajoutee. 20 s et non 30 : `maxBufferLength` vaut 60 chez hls.js, il faut
rester franchement sous le plafond. Mesure sur `progress` et non sur la boucle a
2 500 ms, qui quantifierait le bas de l'echelle par pas de 2,5 s — precisement
la ou les bons hotes se departagent.

Premieres valeurs reelles, ansembed-vo : demarrage 588 ms, **20 s d'avance en
3,5 s**, 1080p. Le critere discrimine comme espere.

**Il ne profitait qu'a celui qui avait mesure.** Tout vivait en localStorage :
un nouveau visiteur repartait du rang `speed` ecrit a la main, faux au moins une
fois et incapable de suivre un hote qui se degrade. Nouvelle table Turso
`server_perf`, une ligne par (hote, critere), ~55 au total — un agregat mis a
jour en place, pas un journal. Trois etages, chacun ne parlant que la ou le
suivant se tait :

    `speed` (ecrit a la main)  →  l'agregat des visiteurs  →  mes mesures

Un appareil qui a ses propres mesures decide donc toujours seul.

Le COUT a pilote la conception : le GET ne depend d'AUCUN parametre (une seule
cle de cache pour tout le monde, edge 1 h + 1 j de stale-while-revalidate), donc
la charge de la base est constante quel que soit le trafic ; l'ecriture est
ECHANTILLONNEE a 1 sur 10, en `sendBeacon` sur `pagehide`. La moyenne mobile est
calculee EN SQL, sinon deux depots simultanes en perdraient un.

**Deux pieges rencontres a la verification.**

1. dev.aniscroll.com et la production partagent la MEME base. Les mesures d'une
   preview — compilations froides, Chrome headless de test, lecteurs
   volontairement casses — seraient versees dans l'agregat que lisent les vrais
   visiteurs, et une fois fondues dans la moyenne rien ne les distingue. Seule
   la production ecrit desormais ; tout le monde lit.
2. Les lignes d'essai postees pendant la verification ont du etre retirees a la
   main. Avec un pas de moyenne de 0,05 — volontairement court pour qu'un
   visiteur seul ne deplace pas le verdict de tous — une valeur inventee met
   tres longtemps a s'effacer. Verifier une table partagee laisse des traces
   qu'il faut nettoyer soi-meme.

## 2026-08-29 — Quatre corrections pour un seul defaut : la vignette qui revient

Journee de correctifs sur la page de lecture. Trois d'entre eux ont echoue, et
ils ont echoue de la meme facon — ce qui est la seule chose interessante ici.

**Le defaut, tel qu'il se voit.** Avant la lecture, deux calques peuvent
couvrir la video : la vignette de l'episode (`as-poster`) et un voile noir
(`as-veil`). La video, elle, ouvre presque toujours sur un fondu — donc sur
une image vide. La vignette existe pour ne pas montrer ce vide.

**Ce qui n'allait pas.** Ces deux calques etaient gouvernes par DEUX predicats
distincts, tous deux derives d'un etat a quatre valeurs (`true` / `false` /
`null` / `undefined`). Deux predicats pour un seul fait : ils pouvaient etre en
desaccord, et chaque desaccord etait un defaut visible. Les quatre signalements
de la journee sont le meme aller-retour, sous quatre habillages :

| tentative | ce qu'on voyait |
| --- | --- |
| seuil a 500 ms | vignette -> video -> vignette |
| seuil a 3 s | idem, plus tard |
| pilotage par l'etat (`videoAUneImage`) | vignette -> **noir** -> vignette (la vignette partait, le voile restait) |
| valeur par defaut inversee | vignette -> video -> vignette (fenetre de mesure) |

Mesure de la troisieme, sur sibnet : la video obtient son image a 8,02 s
(`readyState` 4, 1440 px), la vignette s'efface aussitot — mais le verdict
n'est pas encore tombe, donc le voile RESTE. Elle s'efface pour laisser voir du
noir, puis revient a 8,82 s. **Un demi-seconde de noir, sur chaque lecteur.**

**Ce qui les a toutes fait echouer.** Je cherchais chaque fois *quoi afficher
dans tel etat*. Or le defaut n'etait jamais la valeur choisie : c'etait le
RETOUR EN ARRIERE. Un calque qui part puis revient se voit toujours, quelle que
soit la valeur. La propriete a garantir est la **monotonie**, pas la justesse
case par case.

D'ou la forme finale, un predicat unique et monotone :

```
vignetteVisible = !(videoAUneImage && (verdict === true || verdict === null))
```

La video prend la main quand deux faits sont acquis — elle a une image decodee,
ET la question de sa premiere frame est tranchee en sa faveur — et ne la rend
plus. Le voile a disparu avec le second predicat, CSS compris.

**Une hypothese fausse, ecartee par la mesure avant d'ecrire du code.** Je
soupconnais la lecture canvas de rendre du noir a tort, en lisant une frame
decodee mais pas encore *presentee* (`readyState >= 2` dit « decodable », pas
« peinte »). C'etait faux, et de facon nette : sur trois fichiers sans rapport,
trois lectures espacees de 300 ms rendent la meme valeur, identique a celle
relevee apres un `play()` puis un retour a `currentTime = 0` — donc sur une
frame certainement presentee.

| fichier | frame 0 (moyenne / amplitude) | a 1,17 s |
| --- | --- | --- |
| One Piece 3, megaplay (HLS) | 0 / 0 | 77,9 |
| Frieren 2, megaplay | 250,7 / 4 | 249,8 / 108 |
| One Piece 5, sibnet (MP4) | 0,85 / 0 | 79,8 |

Ces episodes ouvrent reellement sur un fondu — au noir, au blanc, au noir. La
mesure est juste, le verdict aussi, et la vignette ne couvrait rien. Le
durcissement prevu (`requestVideoFrameCallback`, purge du memo de verdicts) a
donc ete **abandonne plutot que fait pour rien**.

**Verification** (`scratchpad/poster-trace.mjs`, sur dev) : opacite de la
vignette 1 -> 1 sur sibnet et sur ansembed (verdict « frame vide »), et
1 -> 0 au premier play, sans retour pendant 14 s de lecture.

## 2026-08-29 — Une panne de lecteur doit se dire

Meme journee, autre moitie du probleme : « spinner infini », « ecran noir avec
bouton play », « bascule automatique », sur tous les lecteurs. La chaine serveur
etait pourtant saine — `/api/v2/source` repondait 200 sur six lecteurs, sibnet
resolvait en 0,10 s. Ce qui manquait n'etait pas un correctif de resolution,
c'etait de l'**information**.

**Le spinner n'etait pas un etat d'arrivee.** `playerNode` rend `<SpinLoader/>`
tant que `episodeNavigation` est nul ; or celui-ci n'est pose que par un effet
qui abandonne sur `if (!info) return`. Metadonnees absentes = roue qui ne
s'arrete jamais — alors que la source est peut-etre deja resolue, `earlySource`
ne touchant jamais AniList. Le lecteur n'a pas a dependre des metadonnees pour
exister : une navigation minimale est desormais construite depuis l'URL, et
passe 15 s la carte d'erreur remplace la roue. Cette carte existait deja ; elle
etait **inatteignable** dans les deux cas ou elle sert le plus.

**La bascule automatique partait muette.** Le lecteur changeait sous les yeux
sans dire lequel avait lache — lu comme une panne du site plutot que comme le
repli qu'elle est. Elle s'annonce maintenant, en nommant les deux lecteurs.
L'annonce vient d'un effet et non de `markFailed` : la cible y est choisie dans
un updater d'etat, que React n'execute pas forcement au moment de l'appel.

**L'absence prouvee masque, l'echec grise.** `shouldShowServer` retirait tout
chip en echec, quelle qu'en soit la raison — donc un hote retabli n'etait plus
atteignable et la barre se vidait. Les deux natures d'echec sont maintenant
distinguees : « cet episode n'existe pas chez cet hote » (204/404) retire le
chip ; une panne le laisse, grise et cliquable, avec sa raison en infobulle.

**Et une sur-interpretation cote serveur.** `hostDown` — « cet hote nous refuse
TOUT » — etait arme par `sibnetShellBlocked()`, un memo declenche par UN SEUL
400/403 pour dix minutes, et qui ne coupe qu'UNE des deux jambes : la page de
visionnage continue de resoudre. On condamnait donc un lecteur qui repondait
encore en 0,10 s, a l'echelle du lambda. Seul le throttle 429, global par
nature, arme encore `hostDown`.

Hors de portee, et mesure : le CDN de sibnet sert **674 Ko/s sur un MP4
progressif** (pas de HLS, donc pas de palier de qualite inferieur). Il n'y a
aucune image avant plusieurs secondes, et rien chez nous ne peut l'accelerer.

## 2026-08-29 — Le vrai cout d'un visionnage : 310 requetes, dont 51 utiles

Suite de l'entree precedente. Le correctif des 429 avait reduit la RAFALE
(six decodeurs -> trois) sans toucher au TOTAL : la marche des vignettes
demandait toujours autant de segments, simplement moins vite.

**Le compte.** Sur une page de lecture, `tools/browser-check/proxy-429.mjs`
donne ~310 requetes vers le Worker Cloudflare, dont **51 pour la lecture** et
le reste pour les vignettes de la barre. C'est structurel : capturer une
vignette veut dire decoder l'episode, donc retelecharger une image toutes les
dix secondes de film — ~145 segments pour 24 minutes, a chaque visionnage et
pour chaque visiteur.

Le palier gratuit des Workers est de 100 000 requetes/jour. A 310 par
visionnage, le site plafonnait vers **320 lectures quotidiennes**. C'est le
genre de mur qu'on ne voit pas venir : rien ne ralentit, rien n'echoue, et un
jour tout s'arrete.

**La correction n'est pas un reglage, c'est une question de qui paie.** La
plupart des visiteurs regardent sans jamais toucher la barre de progression.
Ils payaient integralement une fonctionnalite qu'ils n'ouvrent pas. Les
decodeurs ne demarrent donc qu'au **premier survol de la barre**. La machinerie
existait deja : `pumpPriority` sert la position survolee a la demande (c'est le
mode `lazy` des CDN fragiles), la marche grossier-vers-fin remplit le reste
derriere.

Mesure sur dev, meme banc, avant puis apres un `pointermove` sur la barre :

    avant : videos cachees = [avec-src, sans-src, sans-src, sans-src] | proxy 57
    apres : videos cachees = [avec-src, avec-src, avec-src, avec-src] | proxy 354

C'est la preuve qui compte : la fonctionnalite n'est pas coupee, elle est
differee. Ce que le scrubeur perd est un seek d'attente sur la toute premiere
vignette — exactement le cas pour lequel le placeholder du tooltip existe.

**310 -> 55 requetes par visionnage, verifie en production.** Le plafond passe
de ~320 a ~1 800 lectures par jour.

**Deux pieges rencontres en le verifiant.**

1. *La premiere mesure en prod donnait encore 362.* Le deploiement n'avait pas
   fini de se propager. Le signe qui ne trompe pas : le nom du chunk servi
   etait celui d'AVANT le correctif. Cinq minutes plus tard, 55. Toujours
   verifier QUEL build repond avant de conclure qu'un correctif ne prend pas.
2. *Upstash n'etait pas le sujet.* Le reflexe, sur ce projet, est d'aller voir
   Redis (cf. la crise de juillet). Le rapport du jour dit 6 685 commandes/jour,
   **40 % du plafond gratuit** en projection. Le cout qui montait etait celui du
   Worker. Le nom du fournisseur qu'on a deja fait exploser une fois n'est pas
   un diagnostic.

**Au passage** : `/api/v2/changelog-popup` partait **quatre fois par
chargement** pour deux fichiers markdown — le composant se remonte a chaque
navigation et son effet se rejoue a chaque changement de langue. La promesse
(pas le resultat : la promesse, pour que deux montages simultanes partagent le
meme vol) est desormais mise en cache au niveau du module. Quatre -> deux, une
fois par onglet.

## 2026-08-29 — AniSkip interroge sur une serie qu'il ignore

Une ligne rouge dans la console : `404` sur `api.aniskip.com/v2/skip-times/80/7`.
Ce n'est pas une panne — c'est la reponse d'AniSkip quand personne n'a soumis
de mesure pour cet episode. Le defaut est ailleurs : **on la redemandait pour
chaque ligne**. Sur Mobile Suit Gundam (1979), qu'AniSkip ne couvre pas du tout,
ouvrir la page partait en 43 requetes vouees a l'echec, 43 lignes rouges, et
autant de prises sur les 120 requetes/minute qu'AniSkip autorise.

Trois refus d'affilee valent desormais verdict pour la serie entiere, memorise
avec le meme TTL d'absence que les episodes (7 jours — une soumission peut
arriver plus tard). **Trois et pas un** : une serie partiellement couverte
existe, et un trou isole ne doit pas la condamner ; symetriquement une reponse
utile remet le compteur a zero.

Ce que ca ne fait pas : descendre a zero ligne. Chrome journalise tout 4xx au
niveau reseau, quoi que le code en fasse — la seule facon de ne pas voir un 404
est de ne pas poser la question. On passe de 43 possibles a 3 au plus, puis au
silence pour une semaine.

**Verifie au passage, et a ne pas rechercher** : l'avertissement
`powerPreference is currently ignored when calling requestAdapter()` ne vient
pas d'AniScroll. La chaine n'est ni dans le source ni dans `node_modules`, sa
source est `VM2056` / `VM2243` (script injecte, pas un fichier servi), et elle
ne se reproduit pas sur un profil neuf. C'est une extension du navigateur.

## 2026-08-29 — Les vignettes de la barre faisaient refuser la lecture

**Le symptome** : console pleine de `429 Too Many Requests` sur
`proxy.aniscroll.com`, sur des segments video, les memes revenant cinq ou six
fois de suite.

**Ce que la mesure a dit, et qui n'etait pas ce qu'on croyait.** Nouveau banc,
`tools/browser-check/proxy-429.mjs` : il enregistre chaque requete vers le proxy
avec son STATUT et la premiere image de sa pile d'appel — c'est cette derniere
qui tranche, parce qu'a l'URL pres rien ne distingue le lecteur d'autre chose.
Sur Mobile Suit Gundam, ep. 1 :

    statuts : 200x266, 429x42
    origines des 200 : bundle x211, hls.min.js x51
    200 : 266 requetes, 247 cibles DISTINCTES

**247 cibles distinctes en dix secondes.** Un tampon de lecture ne fait pas ca —
hls.js, lui, en demande 51, sequentiellement. Le reste vient de `HoverPreview`,
qui precalcule les vignettes de la barre de progression en balayant TOUTE la
timeline avec **six decodeurs paralleles**, chacun sa propre instance hls.js.
Six rafales plus le lecteur : le CDN repond 429. Et comme les instances
d'apercu heritaient de `fragLoadingMaxRetry: 4`, chaque refus repartait quatre
fois — huit refus devenaient quarante-deux requetes.

Trois corrections, du plus grossier au plus important :

- **six decodeurs -> trois.** Le gain venait du recouvrement des latences de
  seek, pas du nombre ; la rafale, elle, suit le nombre.
- **`fragLoadingMaxRetry: 1`** sur les instances d'apercu. Une vignette ratee
  est une vignette de moins, pas une coupure. Le lecteur garde sa patience.
- **Au troisieme refus reseau, la marche de fond s'arrete** (`REFUS_MAX`). Un
  CDN qui repond 429 dit qu'on lui demande trop ; insister prend la bande
  passante de la lecture. Les vignettes deja prises restent affichables et le
  survol continue d'en produire a la demande — c'est le mode `lazy` qui existait
  deja pour les CDN fragiles. On perd la densite, jamais la fonction.

Verifie sur dev, meme banc, apres deploiement : **42 refus -> 6**, et les six
arrivent tard, avec une seule reprise chacun. Le compte de decodeurs se lit
aussi a l'oeil : `document.querySelectorAll('video').length` passe de 7 a 4.

**La lecon.** Un 429 sur une URL de segment se lit spontanement comme « le
lecteur demande trop ». La pile d'appel disait autre chose. Tant qu'on ne
mesure pas QUI emet, on optimise le mauvais composant — et les deux reglages de
`HLS_CONFIG` qu'on aurait pu passer une heure a retoucher n'y etaient pour rien.

**Au passage**, l'avertissement `preloaded but not used` sur la banniere : au
premier rendu la liste d'episodes n'est pas encore la, `posterUrl` retombe donc
sur `info.bannerImage` et on prechargeait celle-ci en haute priorite. La liste
arrivait une fraction de seconde plus tard, le poster devenait l'image de
l'episode, et la banniere telechargee ne servait a rien. Le `<link rel=preload>`
lit desormais `posterPreload`, qui n'accepte que l'image propre a l'episode.

## 2026-08-29 — La premiere frame blanche, et le voile qui manquait

**Le symptome** : sur un episode qui ouvre par un fondu au BLANC, le lecteur
affichait une page blanche pendant une seconde avant que la vignette ne la
couvre.

Deux defauts distincts, et le second etait le vrai.

**1. La mesure ne connaissait que le noir.** `frameLuma` rendait une moyenne, et
la regle etait `moyenne > 12`. Un fondu au blanc passait donc pour une vraie
image. Le blanc demande une precaution que le noir n'exige pas : un plan tres
lumineux (neige, ciel d'ete) monte facilement a 200 de moyenne, alors qu'un vrai
plan de nuit descend rarement sous 12 — le seuil seul suffit d'un cote et pas de
l'autre. On exige donc **en plus que l'image soit PLATE** (amplitude max-min
<= 10 sur les 144 echantillons du 16x9) : un fondu n'a aucun relief, un ciel en a
toujours un peu. `frameLuma` devient `frameStats` (moyenne + amplitude) et le
verdict passe par `frameLooksReal`.

**2. Rien ne couvrait la video PENDANT la mesure.** C'est ce qui produisait la
seconde de blanc, et le defaut existait deja pour le noir — ou il ne se voyait
pas, un noir sur un noir. Un voile noir (`as-veil`) couvre donc la video tant que
la question n'est pas tranchee, ce qui a demande un **quatrieme etat** :

    undefined -> on ne sait pas ENCORE   -> voile pose
    false     -> image vide              -> voile pose, SOUS la vignette
    true      -> vraie image             -> voile leve
    null      -> mesure impossible       -> voile leve

`undefined` et `null` etaient confondus jusque-la, et la distinction porte tout :
une sonde muette doit rendre la video, pas noircir le lecteur.

Deux details qui ne sont pas des details :

- le voile **reste** sous la vignette sur un verdict `false`. Le lever a cet
  instant rouvrirait la frame blanche pendant les 250 ms du fondu d'arrivee de la
  vignette — le meme bug, en plus court.
- il est NOIR et pas la vignette. Passer par la vignette puis revenir a la video
  sur un verdict `true` serait le clignotement que tout ce bloc evite depuis le
  debut. Du noir vers l'un ou l'autre, il n'y a rien qu'on voie partir.

`as:firstframe` monte en `v2` : les fichiers deja mesures sont memorises « vrai »
dans le localStorage des visiteurs, et ce verdict ne s'invalide ni par un TTL ni
par un deploiement.

### Le poster court contre la video, donc il doit etre leger

Une fois le voile pose, l'attente devient VISIBLE : ce qu'on regarde n'est plus
la frame mais le noir, jusqu'a ce que la vignette soit peinte. Deux mesures :

- `imgHd` passait par `/original/` — 1920 px pour un lecteur qui en fait ~1300.
  Mesure sur Cyberpunk ep1 : original 202 ko, **w1280 145 ko**, pour aucun pixel
  perdu. (`episode:v9`, les listes en cache portaient l'ancienne URL 30 jours.)
- le `<img>` du poster n'est plus monte quand on SAIT qu'il ne servira pas
  (verdict `true` ou `null`) : le demonter annule le telechargement en cours. Il
  reste monte pendant toute la mesure — c'est la qu'il se telecharge, sous le
  voile — et le `preload` en `<Head>` de la page, lui, reste inconditionnel :
  c'est lui qui lance la course des que l'adresse est connue, bien avant que le
  lecteur existe.

## 2026-08-29 — Les episodes pas encore sortis, et la molette rendue au navigateur

### Ce qui n'existe pas ne se liste pas

Une saison en cours listait ses douze episodes annonces : les quatre derniers
donnaient des tuiles noires, sans titre, avec une duree empruntee a la serie, et
un lien qui ne menait a rien. `info.nextAiringEpisode.episode` dit lequel est le
prochain a sortir — lui et tous ceux d'apres quittent la liste, l'en-tete annonce
« Episodes 1-8 » et non plus 1-12, et la date se dit une seule fois en pied de
panneau : cloche, rebours et date absolue, a la maniere de miruro. Le pied etant
`shrink-0` dans la meme colonne flex, la liste raccourcit d'autant.

Le bouton « episode suivant » s'eteint par le meme geste, en un seul point :
`next` devient `undefined` des que le numero vise n'est pas encore diffuse. Le
bouton du lecteur, l'ecran de fin (SkipOverlay), l'enchainement automatique et le
`nextId` ecrit dans l'historique testent tous ce champ — ils tombent ensemble.

Le rebours vit dans son propre composant : il se rafraichit a la minute, et
re-rendre `<EpisodeLists>` a ce rythme reconstruirait les 1174 lignes de One
Piece. Il dit les minutes jusqu'au bout (« 4j 18h 21min ») : « 4j 18h » laissait
croire que le rebours et l'heure annoncee ne parlaient pas de la meme chose.

### La molette : trois tentatives pour revenir au point de depart

Demande initiale : arriver au bout de la liste doit passer la molette a la page,
et une liste qui repasse sous un curseur immobile ne doit pas la reprendre.

Trois mecanismes ecrits, mesures, puis **tous retires**. Ce qui a ete appris vaut
d'etre garde, parce qu'il est facile de le reapprendre a ses depens :

- Chrome **VERROUILLE** un geste de molette sur le conteneur qu'il a commence a
  faire defiler. Rendre la liste `overflow: hidden` en butee n'y change rien :
  mesure au banc CDP (`Input.synthesizeScrollGesture`), la page restait a
  `scrollY = 0` pendant les 10 s restantes du geste. Le defilement s'arretait net.
- Chrome ne rend les crans suivants « asynchrones » — non annulables, hors de
  portee du script — **que si le premier ne l'a pas ete**. Mesure : annulation
  tardive, 147/148 crans non annulables ; annulation des le premier cran, 0/152.
  D'ou le verdict d'un commit anterieur (« `preventDefault` ne pouvait pas
  tenir ») qui n'etait vrai que pour une annulation tardive.
- Chrome rejoue un `mousemove` **fantome** apres chaque defilement, aux MEMES
  coordonnees, pour reevaluer le survol. Distinguer « la souris est venue sur la
  liste » de « la liste est passee sous la souris » demande un repere pose a
  l'`mouseenter`, jamais efface.

Et la conclusion, arrivee par la fiche anime : la tuile de tags de la page d'info
n'a **aucun code**, juste un `overflow-y: auto`, et son comportement est
exactement celui qui etait demande. Le verrouillage de geste EST la regle
voulue. Les trois arbitrages n'ont fait que lui nuire — ascenseur qui
disparaissait avec l'overflow, lissage natif perdu, butee qui arretait tout.

**La lecon** : avant d'ecrire un arbitrage de defilement, verifier ce que le
navigateur fait deja tout seul, et sur un GESTE CONTINU. Un cran isole
(`Input.dispatchMouseEvent`) ouvre et ferme son propre geste : le verrouillage
n'y joue jamais, et tout semble marcher.

## 2026-08-18 — Le chip manquant survit au correctif : c'est l'instantane qui parle

Suite du correctif des pistes de doublage. L'API rendait bien Ansembed VF sur
One Piece, et le chip restait absent A L'ECRAN. Deux couches, pas une :
l'instantane de disponibilite (`avail:*`, 6 h) listait encore l'hote dans
`absent`, et un hote marque absent n'est re-sonde qu'avec **20 %** de chance par
visite — donc il pouvait rester masque bien plus longtemps que six heures.
`CACHE_VERSION` passe en `v4`, ce que le commentaire du fichier prescrit
justement pour ce cas.

**Lecon de methode** : verifier `/api/v2/source` ne prouve PAS que le chip
apparait. Entre les deux il y a l'instantane, le cache negatif Redis (600 s, dont
la cle ignore les parametres anti-cache de l'URL) et le cache edge. Un correctif
de resolution se verifie a l'ecran, ou pas du tout.

### Voir-Anime VF Vidmoly : mesure, l'hypothese ne tient pas

Soupcon d'un manque generalise du Vidmoly VF. **45 titres tires au hasard dans
player_map : 45 verdicts corrects.** 43 resolvent ; les 2 restants (One Piece,
Meikyuu Black Company) portent bien une balise vidmoly sur voir-anime mais leur
upload repond **404**, donc masquer le chip est le bon comportement. Le premier
audit les comptait perdus parce qu'il testait la PRESENCE de la balise et pas la
VIVACITE de l'upload — l'app, elle, teste la vivacite.

Au passage : One Piece numerote ses episodes sur **4 chiffres** chez voir-anime
(`one-piece-0001-vf`), la ou tout le monde en met 2. Le resolveur le gere deja
(`inspect` rend 1093 episodes correctement) ; c'est un piege pour qui sonde a la
main, pas un bug.

**Piste non exploitee** : une page d'episode voir-anime propose HUIT lecteurs
(myTV, MOON, SB, VOE, Stape, FHD1, YU), mais seule l'URL de myTV est dans le HTML
initial — les autres se chargent en JS. On ne voit donc jamais que myTV, et quand
son upload est mort le chip disparait alors que le site, lui, sait jouer
l'episode. Note aussi que « LECTEUR VOE » existe encore, ce qui contredit la
suppression du 04/07/2026 (« voir-anime ne porte plus aucun lien VOE »).

### Sibnet : 403 sur l'egresse Cloudflare, tout le site

Constate le 18/08 : `video.sibnet.ru/shell.php` rend 200 depuis une ligne
domestique et **403 via proxy.aniscroll.com** (`{"error":"Upstream error",
"upstream":403}`). Resultat, 503 « embed unreachable or decoy » sur tous les
titres testes (One Piece, AoT, Jujutsu Kaisen). Le chip reste VISIBLE — c'est un
`retry`, pas un `absent` — donc l'utilisateur clique et tombe sur une erreur.

NON CORRIGE. Le repli prevu passe par la page de visionnage en direct depuis
Vercel, et cette egresse ne se teste pas depuis un poste de dev : il faut
`vercel logs --json`. A traiter, c'est l'hote VF le plus present.

## 2026-08-17 — Un upload mort cachait la piste de doublage vivante

Signale par le user, capture a l'appui : le lecteur Ansembed marche sur
anime-sama pour One Piece VF, et notre chip est absent.

**Le diagnostic n'est pas celui qu'on croit.** Premiere hypothese : le panneau
`vf2` (la VF Netflix, ou pointait sa capture) n'etait pas explore. Faux —
`animeSamaLangDirs` couvre vf/vf1/vf2/vf3 depuis longtemps, et ansembed **est**
present dans `vf` aussi. Mesure :

| panneau | slug ansembed | etat |
|---|---|---|
| `saison1/vf` | `embed-1j1tjy3qqbs7` | **404, mort** |
| `saison1/vf2` | `embed-na2vrsevfe89` | **200, vivant** |

On s'arretait au premier repertoire de langue qui REPONDAIT, on y ramassait
l'upload mort, `isVidmolyEmbedAlive` le rejetait, et le chip disparaissait —
sans jamais regarder `vf2`. Les **trois** boucles de langue du fichier avaient
ce defaut : chemin rapide `player_map`, saison ciblee, iteration cumulative
(c'est cette derniere qu'emprunte One Piece, dont la ligne player_map porte
`season_dir=null`).

**Deux niveaux, et il fallait les deux.** Que l'hote soit absent du panneau se
voit tout de suite et se corrige gratuitement — les panneaux sont deja
telecharges : c'est `pickLangDirForHost`, qui retient le repertoire portant
vraiment l'hote au lieu du premier qui repond, en gardant le premier panneau vu
comme repli (sans quoi on confondrait « panneau introuvable », donc mapping
casse, et « panneau sain, hote absent », donc absence honnete). Qu'un upload
soit mort ne se voit qu'a la verification de vivacite, bien plus loin :
l'appelant relance alors la resolution en excluant le repertoire deja tente.
Rien n'est paye dans le cas courant, au pire quatre tours.

**Ampleur, mesuree et non supposee** — 350 titres VF tires au hasard dans
`player_map` : 3 ont des pistes VF multiples, **1 seul** perdait un lecteur
(One Piece). Le defaut est reel mais isole. Le detecteur a ete valide contre le
cas connu avant d'etre cru : il voit One Piece (`vf` mort -> `vf2` vivant) et
laisse passer Vinland Saga, ou la piste vivante (`vf1`) vient en premier.

**VOSTFR reste sans variantes numerotees**, cette fois chiffre : sur 12 titres,
`vostfr1`/`vostfr2` n'existent nulle part, la ou `vf1`/`vf2` apparaissent 2 fois
sur 12. Le commentaire d'origine disait vrai, il ne le prouvait pas.

Verifie sur dev.aniscroll.com : ansembed rend desormais `embed-na2vrsevfe89`
pour One Piece VF ep1. Balayage de 8 titres x 5 lecteurs, aucune regression.

**Sans rapport, constate au passage** : `sendvid.com` renvoie 502 jusque sur sa
racine — l'hebergeur est down, tous ses chips sont absents partout. Rien a
corriger chez nous, mais ne pas relire ce silence comme un bug de resolution.

## 2026-08-17 — Classer les lecteurs sur ce qu'on mesure, pas sur ce qu'on suppose

Demande du user, partie d'une observation : uqload sert ses vignettes de survol
bien plus densement que les autres, ce qui trahit un acces aleatoire rapide —
alors que `lib/servers.js` le classe **dernier** (`speed: 5`). Le rang `speed`
y est ecrit a la main, deduit de l'architecture de livraison ; il est donc faux
au moins une fois, et le commentaire de `UniversalPlayer` le disait deja
(« a static rank lies »).

**Le nouveau module** : `lib/watch/serverPerf.ts`. Quatre criteres mesures
pendant la lecture, accumules en localStorage, rendus sous forme d'un rang
utilisable partout ou `speed` l'etait :

| | | |
|---|---|---|
| `t` | demarrage | ms du commit du src au premier `canPlay` |
| `s` | stabilite | secondes stallees par 60 s de lecture |
| `k` | seek | ms d'un seek RESEAU (cible hors de `video.buffered`) |
| `q` | qualite | `videoHeight` max reellement servi |

**Le vrai probleme de conception** n'est pas de mesurer, c'est que sibnet et
sendvid sont `noCors` et ne peuvent pas tout produire. Deux regles le
resolvent : on **n'impute jamais** une valeur manquante, et on **renormalise**
sur les seuls criteres presents, ponderes par leur confiance. Un hote qui ne
fournit que `t`+`s`+`q` est note sur 0,80 de la masse de poids, ramenee a 100 :
il reste sur le meme axe que les autres, il converge seulement plus lentement.
Sans ca, tout classement multi-criteres punit mecaniquement les hotes les moins
instrumentables — exactement les plus fragiles.

**Deux instruments ecartes, et pourquoi.** HoverPreview semblait le candidat
evident pour le seek (c'est lui qui a produit l'observation de depart) : ses six
decodeurs paralleles se **concurrencent**, donc le ms/seek est gonfle
precisement sur les hotes qui en recoivent six, et le composant n'est pas monte
du tout pour les flux noCors. La video principale est non-contendue et
universelle. La latence `/api/v2/source` est ecartee aussi : indissociable de
son etage de cache (Redis 300 s, cache negatif 600 s, edge `s-maxage=300`, et un
suiveur du single-flight enregistre le temps de scrape du **meneur**). Le chiffre
qu'on veut — « du clic au premier pixel, imputable a l'hote » — c'est le TTFF,
qui demarre apres.

**Garde-fous.** Le rang statique reste le prior et garde toujours 25 % du mot
(`CONF_CAP`), donc deux echantillons chanceux ne couronnent personne. Store vide
=> confiance 0 => rang `(speed-1)*20`, strictement monotone en `speed` : le tri
etant stable, c'est la **meme permutation** qu'avant, verifiee sur les trois
langues et six ordres de preference. Un echantillon par critere et par session
`(lecteur, anime, episode)`, sinon un episode de 24 min empilerait dix lectures
du meme stall. Aucune requete ajoutee — la page de lecture est deja le premier
consommateur de quota Upstash du site.

**Le piege sur lequel on est tombe** : la confiance replie d'abord la quantite
de preuve et la fraicheur en un seul facteur (`n` decroissant / MIN_N). Avec
`MIN_N = 1` pour la qualite, il fallait que `n` descende **sous 1** pour que la
demi-vie morde — soit quatre demi-vies depuis n = 20. Un seul critere suffisait
donc a maintenir en vie un verdict de deux mois. Les deux notions sont
desormais separees.

**Autorite volontairement limitee** : le score decide de l'ordre des chips et du
lecteur par defaut, jamais d'une bascule en cours de lecture, et une bascule
automatique ne persiste toujours pas. Le pin manuel reste seul maitre.

Deux nettoyages au passage. `shouldShow` vivait en deux exemplaires (selecteur +
raccourci « lecteur suivant ») et avait **deja diverge** — le selecteur testait
`failedServers.get?.()` en plus de `.has?.()` — alors que le raccourci est cense
parcourir exactement les chips affiches : extrait dans
`lib/watch/serverVisibility.ts`. Et « Restaurer les reglages par defaut »
retirait bien la cle, mais le module garde un miroir **en memoire** qui l'aurait
reecrite au flush suivant ; il faut le lui dire explicitement.

Le poincon du selecteur repond maintenant a trois niveaux de certitude (direct,
appris, statique), l'epaisseur de l'anneau disant lequel parle. L'overlay
« stats for nerds » affiche TTFF, taux de coupure et score+confiance. Le rang
appris ne se lit qu'apres le montage : reordonner pendant le rendu change
l'ordre du DOM entre serveur et client, ce qui est une erreur d'hydratation.

**Phase 2 (non construite)** : un prior regional par pays remplacerait
`staticScore` dans la fusion, sans toucher a la collecte, au stockage ni aux
points de consommation. Le signal geo le moins cher est `request.cf.country`
dans le Worker — mais le pipeline Worker->Turso est mort depuis le 11/07, et
c'est le vrai prealable. La Phase 1 n'en depend pas, c'est pourquoi elle passe
en premier.

Verifs : `tsc --noEmit` OK, `next lint` OK, `next build` OK, et 26 assertions
sur le modele (parite a store vide, mesurabilite partielle, un-echantillon,
peremption a 60 j, purge a 90 j, mediane/EWMA, onglet cache). **Non teste en
navigateur — a valider sur dev.aniscroll.com.**

## 2026-08-17 — La langue avant le lecteur : un classement 1-2-3 pose une fois

Nouvelle fonctionnalite, demandee par le user. Jusqu'ici le lecteur par defaut
etait un ID de serveur (`preferred_server`) : precis, mais que personne ne
choisit avant d'avoir clique dans le selecteur, et qui ne dit rien de ce qui
compte vraiment pour un francophone — **la langue**. On ajoute donc un cran
au-dessus : un classement des trois familles de `lang` que `lib/servers.js`
porte deja (`vf`, `vo`, `multi`).

**La popup** (`components/watch/primary/LangPreferenceModal.tsx`) s'ouvre une
seule fois, au premier episode ouvert, quand `getLangOrder()` rend `null`. Trois
cartes (doublage VF, sous-titres FR, lecteur multi-langue) sous des numeros
**fixes** 1-2-3 : ce sont les cartes qui glissent, pas les numeros
(`Reorder` de framer-motion, `axis="x"`). Des fleches `‹ ›` doublent le
glisser-deposer — le drag horizontal sur mobile est le genre de chose qui marche
« presque ».

**Pas de sortie sans reponse** : ni fond cliquable ni croix, seulement un bouton
qui valide l'ordre affiche (defaut VF > VOSTFR > multi). Une popup qu'on peut
esquiver revient a chaque episode ou ne revient jamais ; les deux sont pires
qu'un choix par defaut assume.

**La resolution** (`lib/prefs/langPref.ts`, `pickServerForLangs`) : premiere
langue du classement qui a un candidat non-echoue (et confirme, quand les sondes
ont parle), puis meilleur rang **dans** cette langue. Trois points de branchement
dans la page de lecture, aucun nouveau :
- au montage, le pari initial vise le meilleur serveur de la langue n°1 (au lieu
  de megaplay) — sauf si un `preferred_server` explicite est pose, qui reste
  prioritaire parce que plus precis ;
- le filet de securite (serveur actif en echec) choisit desormais parmi les
  **confirmes** selon le classement, avant de retomber sur l'ordre statique ;
- le repli de `markFailed` suit le classement une fois la langue d'origine
  epuisee. Sans ca, perdre le dernier lecteur VF renvoyait sur megaplay (tete de
  liste) meme pour quelqu'un qui avait classe le VOSTFR juste apres.

**Choix du lecteur dans la langue** : le premier, c'est-a-dire le rang `speed`
statique de `lib/servers.js`. `pickServerForLangs` prend une option `rank` pour
que « le plus rapide reellement mesure » (le `liveSpeed` du watchPageProvider,
deja affiche en poincon dans le selecteur) ne demande qu'une fonction a passer,
pas une reecriture.

**Garde-fou** : classement absent = comportement historique **inchange**
(megaplay, `PREFERRED_FALLBACK_ORDER`). On ne suppose pas un ordre par defaut
pour qui n'a pas repondu — c'est ce qui evite qu'un deploiement bascule tout le
monde en VF du jour au lendemain.

Re-ouvrable dans Reglages > Lecteur, et `lang_pref_order` est ajoute aux cles que
« Restaurer les reglages par defaut » efface (ce qui re-affiche la popup).

Verifs : `tsc --noEmit` OK, `next lint` OK, `next build` OK. Non teste en
navigateur — a valider sur dev.aniscroll.com.

### Iteration 2 — `Reorder` de framer-motion jete, et l'habillage repris

Retour user sur la premiere version : « on ne peut pas swipe les cartes
correctement, c'est bugue », plus l'interface qui ne ressemblait pas au reste du
site.

**Le glisser-deposer.** `Reorder` (framer-motion) mesure des elements qu'il
reordonne lui-meme dans le DOM. Avec trois cartes `flex-1` de largeur egale,
chaque permutation change la mesure sous ses pieds : les cartes sautaient au
lieu de suivre le doigt. Reecrit a la main, en s'inspirant du gestionnaire de
listes de l'ancienne AniScroll (`startRowDrag` dans `scroll-helpers.js` :
Pointer Events + `setPointerCapture` + placeholder), mais en plus simple parce
que les trois emplacements sont fixes et de largeur egale :

- **l'ordre du DOM ne bouge jamais** (vf, vo, multi) ;
- chaque carte est posee sur son emplacement par un `translateX` de
  `(emplacement - position DOM) x pas` ;
- la carte tiree ajoute le deplacement du pointeur et perd sa transition ; les
  autres gardent la leur, donc elles glissent toutes seules.

Rien n'est mesure pendant le geste, donc rien ne peut sauter. **Le piege**, en
revanche : quand l'ordre change en cours de glissement, la position de repos de
la carte tiree change aussi — sans decaler l'origine du geste (`startX`) d'un
pas, elle sautait d'un cran sous le doigt. C'est exactement le meme genre de
compensation que le `ghostOffset` du ShortcutEditor.

`touch-action: none` sur les cartes (sinon le navigateur prend le geste
horizontal pour un scroll), et la rangee reste invisible tant que la largeur
d'un emplacement n'est pas mesuree — avant ca les translations valent 0 et un
classement enregistre non-standard s'afficherait une frame a l'envers.

**L'habillage.** Repris sur la grammaire du site : `bg-as-card` + `rounded-card`
+ `shadow-poster`, pastille d'accent en tete, titres Outfit / textes Karla,
carte n°1 en `ring-action` avec le halo (le meme code couleur que le chip du
serveur actif dans le selecteur), numeros 2-3 en gris. Les badges drapeau ont
saute : `🇫🇷` se rend en « FR » sur Windows, ce qui donnait une vignette ratee —
remplaces par des etiquettes VF / VOSTFR / Multi dans le style typographique deja
utilise par le selecteur de serveurs. Sous chaque numero, un mot (« d'abord » /
« sinon » / « en dernier ») dit ce que le classement veut dire, ce que le seul
chiffre ne faisait pas.

Icones passees en **Material Symbols** (`viewBox="0 -960 960 960"`,
`fill="currentColor"`) : micro pour le doublage (fourni par le user), sous-titres,
globe. Trace recuperes sur `fonts.gstatic.com` plutot qu'ecrits de memoire — un
`path` invente rend une bouillie. Ca supprime au passage la dependance
`react-icons` de ce composant.

Titre renomme « Votre ordre de preference de langue » (le mot « preference » etait
demande explicitement).

## 2026-08-17 (suite) — « On n'a pas la VF sibnet alors qu'elle existe »

Signalement user, capture a l'appui : sur anime-sama, Ghost in the Shell (2026)
en VF, LECTEUR 3 = sibnet, ca joue. Sur dev, le chip « Anime-Sama Sibnet » est
absent de la rangee VF (present en VO).

**Ce n'etait ni la resolution de panel, ni un leurre, ni un blocage d'egress** —
les trois hypotheses evidentes, toutes fausses, toutes ecartees par la mesure :

- `/api/v2/source/inspect` rend le MEME panel sur dev et sur prod :
  `saison1hs`, « Ghost in the Shell (2026) », 6 episodes. Resolution correcte.
- `episodes.js` du panel VF contient bien sibnet en `eps3`
  (`shell.php?videoid=6236560`). L'utilisateur a raison, la VF existe.
- Fausse piste a noter, elle a coute du temps : le flux rendu par prod pointe sur
  `…/58/88/18/5888181.mp4` alors qu'on a demande le videoid `6236560`. Ca
  ressemble a un leurre anti-bot. Ca n'en est pas un : l'id du fichier CDN
  interne n'a AUCUN rapport avec le videoid de l'embed — c'est ecrit noir sur
  blanc dans le commentaire de `looksGood`, qui valide le `player.src` de la
  page (`/v/<hash>/6236560.mp4`, lui, correspond) et pas l'URL finale.

**La vraie cause, mesuree.** Meme requete des deux cotes :

| | ep1 | ep2 | ep3 |
| --- | --- | --- | --- |
| dev (avec l'enveloppe de 5 s) | **503 a 5,28 s** | **503 a 5,19 s** | OK |
| prod (sans enveloppe) | OK a 4,81 s | OK | OK |

Les autres titres passent sur dev en 2,2-2,9 s. Autrement dit shell.php repond en
~2 a ~5 s depuis Vercel selon la video, et l'enveloppe de 5 s introduite la nuit
derniere pour tuer les 504 tombait **pile dessus** : la jambe qui allait aboutir
etait coupee quelques centaines de ms trop tot. Un « presque » converti en
absence — le chip disparait, et l'episode d'a cote passe, ce qui donne un bug
qui a l'air aleatoire.

**Correctif : la somme ne bouge pas, la decoupe si.** 5+5 devient 7,5+2,5. La
jambe de derniere chance (page de visionnage) n'a jamais eu besoin de 5 s :
mesuree a ~0,2-0,3 s a chaque fois, c'est une page servie normalement, pas un
tarpit. On lui en prend 2,5 pour les donner a la premiere. Total inchange, donc
zero risque de 504 supplementaire — ce qui etait tout l'objet de l'enveloppe.

**Trouve en chemin, corrige aussi** : les hops d'apres la cascade (resolution du
302, sonde du shard, repli sur un autre shard) avaient chacun leur plafond
propre — 5+4+4 s — sans aucun rapport avec ce que la cascade venait de depenser.
Pire cas theorique 10+13 = 23 s sur une route plafonnee a 15 : le 504 rentrait
par la fenetre. Ils partagent desormais une echeance de bout en bout
(`SIBNET_TOTAL_MS`, 13 s).

**Non verifie** : le correctif n'est pas deploye (webhooks GitHub en panne cote
Vercel). A re-mesurer sur dev une fois en ligne — les episodes 1 et 2 de
l'aniId 177699 en VF doivent repondre 200, et le chip reapparaitre. Attention au
cache Redis PARTAGE entre prod et dev pendant le test : appeler dev AVANT prod,
ou busting par un parametre inutilise.

### Suite — « pareil en prod », et un tableau qui melange les hotes

Deuxieme passe apres retour user (le chip manque aussi en prod, ou le correctif
n'est de toute facon pas deploye). Deux resultats, dont un qui n'a rien a voir
avec le symptome de depart.

**1. L'API repond, quand elle est chaude.** Rejoue la requete EXACTE du
navigateur (elle porte `title` et `malId`, qui font partie de la cle de cache
edge — les tests « nus » n'interrogent donc pas la meme entree) : prod rend un
flux sibnet en 200 pour l'ep1. Ce que le navigateur a vu, ce sont deux 503
consecutifs (la sonde retente une fois, 3 s apres) sur une resolution FROIDE.
Une fois l'entree Redis chaude, le chip revient. Le correctif d'enveloppe
ci-dessus vise exactement cette fenetre froide — et `main` ne l'a pas encore.

**2. Une fausse piste qui a failli devenir un correctif faux.** Avec `title` +
`malId`, `server=animesama-sibnet` rendait un embed ANSEMBED. Conclusion facile
et fausse : « les parametres du client cassent la resolution d'hote ». La vraie
raison est ailleurs — j'avais teste les eps 4 et 6 dans ce cas, et les eps
1/2/3/5 dans l'autre. Le panel :

    eps3 = [sibnet, sibnet, sibnet, ANSEMBED, sibnet, ANSEMBED]

**anime-sama bouche les trous d'un lecteur avec un autre hote.** Le parametre
n'y etait pour rien, c'est l'EPISODE qui change l'hote.

**Le vrai bug qui en decoule** : `findPreferredArray` choisissait un tableau sur
son PREMIER element, puis l'appelant indexait dedans en supposant tout le
tableau homogene. Demander l'ep4 sur `animesama-sibnet` rendait donc une URL
ansembed : le chip « Sibnet » servait le flux d'ansembed, qui a deja son propre
chip. Deux chips pour un seul flux — et un diagnostic illisible le jour ou l'un
des deux tombe. Remplacee par `pickPreferredEpisodeUrl`, qui balaie TOUS les
tableaux a la bonne position et n'accepte qu'une URL appartenant vraiment a
l'hote ; aucune correspondance = absence honnete. `findPreferredArray` n'avait
plus d'appelant, supprimee.

Note de methode : le cache Redis est PARTAGE entre prod et dev, et la cle edge
inclut `title`/`malId`. Deux facons de se mentir a soi-meme en mesurant, les
deux rencontrees dans la meme heure.

### Suite 3 — le memo « shell.php refuse » ne s'eteignait JAMAIS

Le chip tient maintenant a l'ecran (suite 2), mais le lecteur ne resout toujours
pas sur dev. Nouvelle mesure, et cette fois le mode d'echec a change : **0,25 s**
au lieu de 5 s. Trop vite pour avoir tente quoi que ce soit — donc les jambes
sont SAUTEES, pas expirees.

Six requetes paralleles sur dev (donc plusieurs instances lambda), meme titre :
certaines rendent un flux, d'autres echouent en 0,25 s. Ce n'est pas l'hote qui
est capricieux, **c'est l'historique de chaque instance**.

`sibnetShellBlocked` etait un `let … = false` passe a `true` et **jamais remis**.
Avec `SIBNET_SKIP_AFTER_REFUSALS = 1`, UN seul 403 condamnait shell.php pour
toute la duree de vie de l'instance — des heures sur une fonction tiede. Il ne
reste alors que la jambe de derniere chance, et la ou elle ne passe pas non plus,
sibnet est mort sur cette instance, definitivement.

Prod, plus frequentee donc plus renouvelee, n'exhibait pas le symptome : de quoi
croire longtemps a une difference d'egress entre les deux environnements. Ca
n'en etait pas une — `vercel.json` pointe `cdg1` des deux cotes, verifie.

Un blocage d'egress est un ETAT, pas une verite (le devlog du 08/08 raconte deja
un sibnet qui remarche). Le memo se comporte donc maintenant comme le throttle
429 juste a cote : reaction immediate — un refus suffit, le seuil ne bouge pas —
et **oubli au bout de 10 minutes**. Un succes direct efface le compteur : c'est
la preuve que l'egress n'est pas ferme.

Verifie au passage, et c'est le correctif de la suite precedente qui marche :
l'episode 4 rend desormais `{absent:true}` au lieu d'une URL ansembed deguisee en
sibnet.

### Suite 2 — « il s'affiche puis disparait » : un 503 effacait une certitude

Le detail qui manquait, donne par le user a la troisieme passe : le chip sibnet
**apparait, puis s'en va**. Ce n'est donc pas « il ne se confirme jamais »,
c'est « il se confirme, puis quelque chose l'efface ». Deux ecrivains
seulement : `markConfirmed` peint, `markFailed` cache.

Deroule : l'instantane de disponibilite contient desormais `animesama-sibnet`
(verifie) → le chip est peint des le premier rendu. Puis une sonde tombe sur une
resolution FROIDE (sibnet met ~2 a 5 s depuis Vercel), rend 503, et
`markFailed` retire le chip. **On effacait une connaissance avec une
non-connaissance** : un 503 dit « je n'ai pas pu savoir », pas « ce lecteur
n'existe pas ».

Correctif : seule une absence PROUVEE (le 204/404 de la route, `Source not
found`) peut retirer un chip **deja confirme**. 5xx, reseau, timeout, erreur de
lecture : le chip reste. Au pire l'utilisateur clique dessus et la resolution
repart — souvent chaude, donc immediate — ce qui est infiniment moins deroutant
qu'un lecteur qui s'evapore sous le curseur. Le repli automatique n'est pas
touche : si c'est le serveur ACTIF qui echoue, on bascule quand meme.

A noter, le meme symptome avait deja ete traite en amont, sous une autre cause
(un premier 204 pris pour une absence definitive — cf. le commentaire « what
made the sibnet chip appear then vanish » dans la sonde). Le chemin par
`markFailed` restait ouvert. Les deux garde-fous sont complementaires : l'un
empeche de conclure trop vite, l'autre de defaire une conclusion acquise.

---

### Iteration 5 — le prechauffage visait le mauvais lecteur (regression de l'iteration 1)

« Essaie d'accelerer le loading des lecteurs ». Le gros du temps ne se gagnait
pas dans du code plus rapide : il se gagnait en **prechauffant le bon hote**.

La page info prechauffe la source de l'episode de reprise pendant que
l'utilisateur lit la fiche (`resolveSource` + `warmStream`), et la page de
lecture lit ce resultat au lieu de redemander. Sauf que la cible etait ecrite en
dur : `megaplay` + `preferred_server`. C'etait juste tant que la page de lecture
demarrait sur megaplay — **l'ordre de preference des lecteurs a casse cette
hypothese sans que rien ne le signale**. Depuis, elle demarre sur le lecteur
retenu pour la serie, ou sur le plus rapide de la langue n°1. On payait donc un
scrape lourd (le plus cher de nos endpoints) pour deux hotes dont aucun n'etait
celui qui allait s'ouvrir, et l'utilisateur attendait quand meme une extraction
a froid. Le clic ne mettant plus a jour `preferred_server` (iteration 4), le
second prechauffage etait souvent vide de sens en plus.

**Correction en trois points.**

1. La page info resout desormais sa cible **avec les memes fonctions** que la
   page de lecture (exception de la serie -> serveur epingle -> ordre des
   langues -> megaplay), et prechauffe ce seul hote — un scrape lourd au lieu de
   deux, et le bon.
2. Elle affine avec `/api/v2/availability` (GET mis en cache CDN 10 min, deja
   utilise par la page de lecture) : parmi les hotes qui ont REELLEMENT repondu
   pour cet episode, elle prend le meilleur de la langue n°1. Sans ca, quelqu'un
   qui classe la VF en tete ferait prechauffer un hote VF sur une serie qui n'en
   a pas — le pire des deux mondes.
3. **Le piege de cet affinage** : les deux pages auraient alors pu choisir deux
   hotes DIFFERENTS de la meme langue, et le prechauffage aurait ete perdu une
   seconde fois. La page de lecture ne peut pas refaire le meme calcul — ce
   serait un aller-retour reseau DEVANT son premier chargement. D'ou un relais en
   memoire dans `sourcePrefetch` (`setPlannedServer`/`getPlannedServer`, meme
   duree de vie que les sources prechauffees) : la page info dit sur quoi elle a
   mise, la page de lecture suit. Arrivee directe (lien partage), pas de relais :
   choix a l'aveugle, comme avant.

Les donnees de skip suivent la meme cible (elles sont stockees PAR HOTE, une
entree chauffee sur le mauvais hote ne sert a rien), en attendant la promesse de
resolution plutot qu'en pariant sur l'ordre des deux passes.

**Non mesure** : le gain se lit sur dev.aniscroll.com, en comparant le temps
jusqu'a la premiere frame depuis la page info (chemin chaud) et depuis un lien
direct (chemin froid, inchange).

### Iteration 4 — exception par anime, interrupteur, et un clic qui n'empoisonne plus tout

Trois demandes user : un toast a l'enregistrement, un lecteur choisi en cours
d'episode qui **reste** pour cet anime, et un interrupteur general dans les
Reglages.

**L'exception par serie** (`lib/prefs/animeServerPref.ts`, cle
`aniscroll:animeServer`) : un clic dans le selecteur retient le lecteur pour CET
anime. Elle emprunte le meme chemin que la preference epinglee
(`preferredServerRef`), donc zero logique nouvelle : appliquee d'emblee, et si
l'anime ne l'offre pas pour cet episode, le filet de securite existant retombe
sur un serveur confirme en suivant l'ordre des langues. L'entree n'est PAS
supprimee dans ce cas — un hote peut manquer un episode et revenir au suivant.
Elagage a 200 series (l'ordre des cles JSON fait office d'anciennete).

**Consequence assumee : le clic n'ecrit plus `preferred_server`.** C'est un
changement de comportement, mais l'ancien devenait toxique avec l'ordre des
langues : un seul clic sur une serie qui n'a que du VOSTFR epinglait ce serveur
pour tout le catalogue et rendait le classement inerte partout ailleurs. Le
serveur epingle des Reglages redevient ce qu'il pretend etre — un choix
explicite, que seule la page Reglages modifie.

**L'effet de montage est passe de `[]` a `[aniId]`** : il lit desormais une
preference qui depend de la serie, donc une navigation SPA vers un AUTRE anime
doit la relire. Changer d'episode ne rejoue rien (aniId ne bouge pas).

**L'interrupteur** (`lang_pref_enabled`) n'efface pas le classement, il le met
en sommeil : `getEffectiveLangOrder()` rend `null` quand il est eteint, donc la
page reprend telle quelle sa logique historique, et rallumer retrouve l'ordre.
La popup ne s'ouvre plus si la fonctionnalite est eteinte.

**Toasts** : « Preferences enregistrees » a la validation (dans le composant,
pas chez ses deux appelants — la confirmation appartient a l'action), et
« Lecteur memorise pour cet anime » au changement manuel, sans quoi la
memorisation serait totalement invisible.

### Iteration 3 — le bleu inexplique : `ring-action/40` ne fait RIEN

Retour user : « on a du bleu je ne sais pas pourquoi ». C'est un piege Tailwind
qui merite d'etre retenu, parce qu'il est silencieux et qu'il touche quatre
autres fichiers du site.

`action` vaut `var(--brand-primary, #E94560)`. **Tailwind v3 ne sait pas injecter
d'alpha dans une couleur qui est une `var()`** : il lui faut les canaux
`<r> <g> <b>` pour composer `rgb(… / <alpha>)`. Resultat, `ring-action/40`,
`bg-action/25`, `ring-action/50`... ne generent **aucune regle** — verifie dans
le CSS bati : zero occurrence de `action\/<n>` dans tout le bundle. La classe est
inerte. Et pour un `ring`, inerte ne veut pas dire neutre : `ring-1` pose la
bague, `--tw-ring-color` garde son **defaut Tailwind** — `rgba(59,130,246,.5)`,
bleu-500. D'ou des anneaux bleus au milieu d'une charte rose, sans que rien dans
le code ne mentionne du bleu.

Pour un `bg-`, l'echec est muet a l'inverse : pas de fond du tout. C'est le cas
de `bg-action/25` sur le chip du serveur ACTIF dans `serverSelector.js` — il n'a
jamais eu son fond teinte, seule sa bague (`ring-action`, sans alpha, donc
valide) le distingue.

**Regle** : sur `action`, seul l'accent PLEIN est utilisable (`bg-action`,
`ring-action`, `text-action`). Toute teinte translucide s'ecrit en rgba litteral
— ce que faisait deja le selecteur de serveurs avec
`shadow-[0_0_12px_rgba(255,127,87,0.35)]`. Regroupe ici dans une constante
`ACCENT` (chaines completes, sinon le JIT ne les voit pas). Contrepartie assumee,
la meme que dans le reste du code : ces teintes-la ne suivent plus le theme.

**Restent a corriger ailleurs** (meme bug, non touche ici) :
`ReportModal.tsx:610`, `SyncDirectionModal.tsx:71` (bague bleue au survol),
`404.tsx:39`, `_error.tsx:26`.

Autres retours de la meme passe : halo rose au survol de **chaque** carte (la
bague EST une box-shadow, il suffit de la transitionner), textes raccourcis,
pastille d'icone supprimee a cote du titre, et les mots sous les numeros
(« d'abord / sinon / en dernier ») remplaces par des **fleches entre les
numeros** — la chaine de repli se lit alors sans legende.

---

## 2026-08-17 (nuit) — Sibnet tuait la fonction, et une preference morte se rejouait a vie

Audit du reste du selecteur, apres les deux bugs de l'entree ci-dessous. Deux
trouvailles de plus, et trois choses laissees ouvertes.

**Sibnet rend un 504, systematiquement.** Mesure sur dev, 11 hotes x 3 titres
(aniId 21, 16498, 154587) : `animesama-sibnet` et `animesama-sibnet-vo` rendent
un `FUNCTION_INVOCATION_TIMEOUT` sur **6 cellules / 6**, pendant que les six
autres hotes repondent proprement. Ce n'est pas un titre difficile, c'est l'hote.

Cause : les trois jambes de `fetchSibnetEmbed` (shell.php -> worker -> page de
visionnage) sont sequentielles et plafonnees a 5 s chacune. Total 15 s —
**exactement le `maxDuration` de `/api/v2/source`**. La plateforme tuait donc la
route avant qu'elle puisse formuler la moindre reponse. Le memo
`sibnetShellBlocked` ne coupe la jambe worker que sur un 403 EXPLICITE : quand la
jambe directe **expire** (pas de reponse du tout), le memo reste faux et les
trois jambes sont payees plein tarif. C'est le cas mesure.

Un 504 est le pire resultat possible : il consomme l'invocation entiere, il
n'est pas cachable, et il n'apprend rien au client — `requestSource` le classe
`retry`, donc la sonde recommence et re-paie 15 s. Les deux chips sibnet
monopolisaient ainsi la moitie du pool de 4 pendant ~33 s : c'est une bonne
partie du « les lecteurs mettent une eternite a apparaitre ».

**Le piege du correctif** : un budget de paroi global aurait ete faux. La jambe
qui MARCHE sur un egress bloque est la **troisieme** (cf. l'entree du 08/08), et
les deux premieres consomment le budget avant elle — on aurait echange un 504
contre une regression silencieuse du seul chemin qui aboutit. Donc 5 s pour
shell.php + worker **ensemble**, et 5 s **reserves** a la page de visionnage.

Verifie sur dev apres deploiement : `504 / 15 s` -> `503 / 10-11 s` avec un corps
d'erreur structure, sur 4 cellules / 4.

**Preference de lecteur jamais validee.** `preferred_server` etait relu de
`localStorage` sans etre confronte a `lib/servers.js`. Or les ids bougent
beaucoup ici — au moins huit retires ou renommes (`animesama-vidmoly` ->
`ansembed`, `voiranime-voe`, `vidnest`, `4animo`, `miruro-jet`, les
`hianime-*`...). Un id mort donnait une cascade **permanente** : `getServer()`
retombe sur `SERVERS[0]`, donc le type reste `"api"` et la requete part quand
meme ; `/api/v2/source?server=<id mort>` echoue ; `shouldShow` ne trouve aucun
chip a marquer actif ; le repli finit par ramener megaplay. Et comme **seul un
CLIC reecrit `localStorage`**, l'id mort restait en place : le meme aller-retour
perdu et le meme flash « Source unavailable » se rejouaient a **chaque
chargement**, indefiniment. La page info payait le meme prix, en prechauffant la
preference en **priorite haute** — un scrape lourd gaspille a chaque visite.
`getServerPref()` ecarte et purge desormais un id inconnu.

### Laisse ouvert, volontairement

- **Sibnet est injoignable depuis Vercel**, 503 « embed unreachable or decoy »
  sur les trois jambes et sur toutes les cellules testees. Le correctif ci-dessus
  ne repare que la MANIERE d'echouer (proprement, en 10 s, cachable), pas
  l'acces. C'est vraisemblablement la suite de l'histoire de shards du 08/08. A
  noter : sibnet occupe encore **2 des 3 entrees** de
  `PREFERRED_FALLBACK_ORDER` — le repli privilegie donc un hote mort.
- **`degradedServers` est du plomb mort.** L'etat est calcule, passe a travers
  cinq niveaux de props jusqu'a `LangGroup`... et jamais lu. Le commentaire de
  l'etat affirme pourtant « the selector renders these red ». Un visiteur sur un
  hote degrade (repli iframe, sans notre habillage Vidstack) n'a aucun signal.
- **L'effet « appliquer la preference une fois confirmee »** (`[...info].js`,
  juste sous l'effet de montage) est **injoignable dans tous les cas** : l'effet
  de montage pose `appliedPrefRef.current = true` des qu'une preference existe,
  et l'autre branche sort sur `!pref`. Son commentaire decrit un comportement
  qui n'a plus lieu — exactement le genre de chose qui egare la prochaine
  session de debug.

**La lecon** : le budget d'une cascade de replis doit etre compare au
`maxDuration` de la fonction qui l'heberge. Ici la somme des replis EGALAIT la
limite, donc le chemin « tout echoue » — le plus frequent sur un hote en panne —
etait le seul a ne jamais pouvoir repondre.

## 2026-08-17 (soir) — Les chips s'effacent tous, et Megaplay ne revient jamais

Deux bugs sans rapport l'un avec l'autre, tous deux dans le selecteur de
serveurs, tous deux des **decalages de cle** entre deux effets qui doivent
pourtant vivre au meme rythme.

**Bug 1 — tous les chips disparaissent sauf l'actif.** La remise a zero de
`confirmedServers` / `failedServers` / `degradedServers` vivait en tete de
l'effet « liste d'episodes », dont les deps sont
`[sessions?.user?.name, epiNumber, dub, info?.id]`. Le nom arrive en asynchrone
(`useSession()` rend `undefined` puis l'objet session) et next-auth refetch au
focus de la fenetre : la remise a zero se rejouait donc **sur un episode
parfaitement stable**. L'effet de sondage, lui, n'est cle que sur
`[info?.id, epiNumber, dub]` et ne se rejouait pas — son `cachedConfirmed` en
memoire retenait deja tous les serveurs, donc chaque `probe()` sortait a la
premiere ligne et **rien ne se repeignait jamais**.

Ce qui rend le symptome total plutot que partiel : depuis la retraite des
lecteurs iframe, **les 11 serveurs de `lib/servers.js` sont tous `type: "api"`**.
La ligne `if (server.type === "iframe") return true;` de `shouldShow` est donc
morte, et chaque chip depend uniquement de `confirmedServers.has(id)`. Un Set
vide efface le selecteur entier ; seul l'actif survit, par la premiere ligne de
`shouldShow`. L'aleatoire (« parfois ») etait la course entre l'hydratation de
la session et la fin du pool de sondes.

**Bug 2 — Megaplay absent alors que la video existe.** Le fan-out retire le
serveur actif du pool, au motif que `fetchStreamSource` le resout deja et
allume son chip. Mais il lisait l'`activeServer` **fige dans la closure** de
l'effet — c'est-a-dire toujours `"megaplay"`, le placeholder SSR, puisque
l'effet part au montage, avant que la preference sauvegardee soit lue. Pour
quiconque a une preference **autre que megaplay**, megaplay etait donc saute
par le pool *et* jamais demande par le chemin actif (qui, lui, va chercher la
preference). Son chip ne pouvait structurellement pas apparaitre. Corrige en
lisant un `activeServerRef` au moment du splice — apres les `await`, donc une
fois la preference posee.

**Verifie que le backend n'y est pour rien** :
`/api/v2/source?server=megaplay&aniId=21&episode=1&sub=sub` rend un
`master.m3u8` valide sur dev. Le meme appel confirme au passage que
`voiranime-vidmoly` repond `{"absent":true,"hard":true}` et
`animesama-sibnet-vo` un 503 « embed unreachable or decoy » sur ce titre.

**La lecon** : deux effets qui pilotent le meme etat doivent porter la **meme
cle**. Ici l'un se remettait a zero sur un evenement que l'autre ignorait, et
la reparation (re-sonder) etait justement ce que l'autre refusait de faire.
Meme famille que le bug de l'observateur de boutons juste en dessous : dans les
deux cas, un effet garde une valeur figee pendant qu'un autre avance.

**Non verifie en navigateur au moment d'ecrire** : `tsc` passe, le
raisonnement est verifie contre le code et le backend, mais le comportement
doit etre constate sur dev.aniscroll.com.

## 2026-08-17 — Changer de lecteur faisait disparaitre nos boutons

**Symptome** : en quittant Uqload pour un autre lecteur, il manque des boutons
dans la barre. La roue crantee et le PiP restent — ce sont ceux de Vidstack —
mais le plein ecran, l'episode suivant et le groupe telechargement/sous-titres/
cast disparaissent jusqu'a un rechargement complet de la page.

**Cause** : ce sont exactement les boutons que nous **portalons** dans la barre
de Vidstack, via quatre `div` hotes qu'un `MutationObserver` va replacer a
chaque fois que Vidstack reconstruit son sous-arbre. L'observateur etait cree
dans un `useEffect` dont les dependances etaient `[isSmallLayout]` seul, et sa
callback etait `() => sync(playerEl)` — `playerEl` etant le noeud **capture au
moment du setup**.

Or un changement de serveur vide `streamData`, donc le rendu tombe dans le
retour anticipe « loading » / « Source unavailable » plus bas dans le fichier,
et **`<MediaPlayer>` est demonte**. Le flux suivant en remonte un neuf. L'effet,
lui, ne se rejouait pas : l'observateur restait accroche a l'element mort. Pire
qu'un simple no-op — l'observateur du `document.body` (`subtree: true`)
continuait de tiquer, `sync` s'executait sur un orphelin, tous les
`querySelector` rendaient des noeuds deconnectes, et chaque hote etait donc
**activement detache** avec son drapeau remis a `false`.

**Pourquoi Uqload le declenche a tous les coups** : classe dernier (`speed: 5`),
jeton lie a l'IP et a usage unique, une extraction lente et qui echoue souvent.
Le retour anticipe a donc toujours le temps de rendre. Le bug n'est pas propre a
Uqload — n'importe quel changement de serveur peut le produire — mais c'est avec
lui qu'il est systematique.

**Correction** : ajouter `playerElState` aux dependances de l'effet (l'etat qui
suit deja la racine du player, rafraichi sur `[streamData]`), et relire la
racine vivante dans la callback plutot que de syncer le noeud capture.

**La lecon** : `playerElState` existait deja et **tous** les autres effets qui
touchent la racine du player en dependaient (le miroir `data-fullscreen`, le
double-clic, les raccourcis). Le localisateur etait la seule exception. Quand un
fichier a une convention aussi nette, l'endroit qui s'en ecarte est le suspect a
regarder en premier.

**Non verifie en navigateur au moment d'ecrire** : `tsc` passe, mais le
comportement doit etre constate sur dev.aniscroll.com (localhost ne reproduit
pas les conditions de resolution des lecteurs).

## 2026-08-08 (soir) — Sibnet remarche : deux blocages, et une conclusion fausse en route

Suite du diagnostic du lot `top50` ci-dessous. Sibnet ne rendait que 5 cellules
sur 439 alors qu'anime-sama le propose sur 89 % des saisons. Corrige (commit
2c5e027, `lib/extractors.js`) — et **la production n'a jamais ete concernee**.

**⚠️ Ma conclusion intermediaire etait fausse, et Luc l'a corrigee.** J'avais
ecrit que Vercel et Cloudflare etaient bloques comme la ligne de Luc, sur la foi
d'un `{"absent":true}` renvoye par dev pour SnK ep5. C'etait un episode sans
upload sibnet, pas un blocage : l'ep11 rend un flux normal depuis Vercel. La
lecon est petite et couteuse — **ne jamais declarer un hote mort sur un
environnement a partir d'un seul episode**, la ou l'absence est un resultat
attendu la moitie du temps. Seules la ligne residentielle de Luc et Cloudflare
sont filtrees ; un VPN ouest-europeen passe, donc c'est un filtre d'IP/plage
FAI, pas un geo-blocage.

**Blocage 1 — l'endpoint d'embed.** `shell.php?videoid=` repond 403, sur *tous*
les videoid, y compris un identifiant inexistant : c'est l'endpoint qui est
ferme, pas les videos. La page de visionnage `/video<ID>`, elle, repond 200 et
porte le meme `player.src`. On la lit en dernier recours. `looksGood` valide
toujours le videoid, donc la porte de secours ne laisse pas passer de leurre.

**Blocage 2 — le shard CDN, et c'est le vrai enseignement.** Le 302 route chaque
client vers un shard, et certains shards refusent certains reseaux : depuis la
ligne de Luc toute redirection tombe sur `dv97`, qui refuse ; Vercel est route
vers `cvs111-2`, qui sert. **La signature n'est pas liee au hostname** — mesure
sur deux fichiers et deux machines, une requete `st`/`e`/`stor` identique a
servi un 206 depuis `cvs111-2` et un 400 depuis `dv97`. Un shard qui dit non
vaut donc la peine d'etre rejoue ailleurs, tel quel.

**Le piege qui a fait echouer le premier correctif.** Le repli ne se declenchait
jamais. Raison : **un shard qui refuse ne refuse pas vite, il PEND**. Avec
`redirect: "follow"`, la requete mourait sur le timeout d'abort *sans objet
reponse*, donc on n'apprenait jamais quel shard reessayer. D'ou la resolution du
302 en deux temps (`redirect: "manual"`), qui lit le `Location` avant de
s'engager. Deuxieme piege du meme correctif : le Referer du hop doit etre la
page **reellement lue** — envoyer un Referer `shell.php` pour une page qu'on n'a
jamais obtenue fait repondre 403 au lieu de rediriger.

Verifie depuis la machine bloquee : 3/3 episodes resolus ET lus (206, 64 Ko), et
`bridge/resolve_sibnet.mjs` rend `ok:true` sur SnK 1-3.

**Effet attendu sur le detecteur** : sibnet redevient un second temoin sur ~89 %
des saisons, et **53 % des cellules retenues (76/144) le sont faute d'un
deuxieme hote**. C'est le levier principal, pas un gain marginal.

**Corollaire livre au passage** (commit 5dd0306) : un extracteur qui n'a jamais
atteint la page ne sait rien de l'episode, et ne doit donc pas publier une
absence que le client met en cache 6 h. `extractSibnet` marque desormais
`transient: true` dans ce cas, et le resolveur leve une `TransientSourceError`
-> 503 -> la puce lit `retry`. Une absence de preuve n'est pas une preuve
d'absence.

---


## 2026-08-06 — Le cache de sondes n'etait pas indexe par EPISODE

Suite du precedent. Le repli marche (ep2 VF bascule bien sur Anime-Sama Sibnet,
en VF), mais Luc : « il y est toujours, quand je passe de l'ep 1 [ou il existe] a
l'ep 2 ». Le chip Voir-Anime restait VERT sur un episode dont l'upload est mort.

### La cle oubliait l'episode
```js
// avant
const probeCacheKey = `aniscroll.probes.${info.id}.${dub ? "dub" : "sub"}`;
```
Cache sessionStorage, TTL 90 s, sur la premisse ecrite en commentaire : « d'un
episode a l'autre la disponibilite change a peine ». Vrai de la presence au
catalogue, **faux des uploads**, qui meurent un episode a la fois. Les
confirmations de l'ep 1 etaient donc rehydratees sur l'ep 2 — chip vert pour une
source inexistante, et surtout entree dans `cachedConfirmed`, ce qui fait SAUTER
la sonde qui l'aurait detectee. Tous les autres stocks de disponibilite de la
page sont indexes par episode (snapshot Redis `avail:v1:<id>:<ep>:<sub>`, cache
negatif, cache de source) : celui-la etait le seul a ne pas l'etre.

Le pre-affichage inter-episodes n'est pas perdu : le snapshot inter-visiteurs,
lui aussi par episode, allume deja les chips au premier rendu.

### Asymetrie restante (non corrigee, assumee)
Un `ok` du snapshot est TRUSTED et jamais re-sonde pendant 6 h (c'est le gain CPU
assume de juillet), alors qu'un `absent` est re-sonde sur ~20 % des visites. Un
hote mort entre-temps reste donc vert jusqu'a ce que quelqu'un le SELECTIONNE —
la, le chemin clic le rabat (et, depuis `hard`, publie l'absence pour tous).
Symetriser couterait exactement le trafic Upstash que ce gain protege : a
arbitrer avec Luc, pas a decider seul.

## 2026-08-06 — Un upload mort ne doit pas revenir a chaque rechargement

Luc, ep 2 VF de Clevatess S2 (aniId 198946) : « le lecteur vf est mort et a
chaque fois que je reload il reapparait ». Mesure sur voir-anime :

```
clevatess-2-vf  ep1  voembed.net/embed-giegiymmyrta   HEAD 200  m3u8=true
clevatess-2-vf  ep2  voembed.net/embed-3mx1x85hof1b   HEAD 404  <-- upload supprime
clevatess-2-vf  ep3  voembed.net/embed-d92n983p22by   HEAD 200  m3u8=true
```

L'API repond donc `absent` a juste titre. **Le bug est ce que le lecteur en
fait.** Deux comportements, tous deux volontaires, tous deux faux ici :

1. Le chemin « clic » retente 3 fois (800/1600/3200 ms) avant de conclure, parce
   qu'un hote peut servir un leurre anti-bot a froid. Sur un 404 prouve c'est
   5,6 s de roue qui tourne pour rien — la « mort » du lecteur.
2. Il refuse ensuite de PUBLIER l'absence (un leurre et un vrai vide se
   ressemblent, et se tromper masque un hote sain 6 h). Donc le chip n'est jamais
   masque : il revient a chaque rechargement, mort a chaque fois.

### Le manque : une absence prouvee n'avait pas de nom
`isVidmolyEmbedAlive` ne renvoie `false` que sur un 404 explicite (une erreur
reseau renvoie `true`, on ne punit jamais un chip pour notre propre hoquet). On
SAIT donc que l'upload est supprime — mais l'info se perdait dans un `null`
indistinguable d'un « pas trouve ». Ajout de `HardAbsenceError`, symetrique de
`TransientSourceError` : le contrat a maintenant trois etats au lieu de deux.

| Verdict | Sens | Effet |
|---|---|---|
| `TransientSourceError` | l'amont a hoquete | 503, on retente, rien n'est enterre |
| `null` | pas trouve (ambigu) | 404, cache 10 min, publie par la sonde de fond seulement |
| `HardAbsenceError` | **prouve** (404 de l'hote) | 404 + `{absent, hard}` : pas de retry, chip masque |

Le drapeau traverse tout le chemin, cache compris (`HARD_NOT_FOUND_SENTINEL`) —
sinon il n'aurait survecu qu'a une requete sur 10 minutes.

### Au passage : le repli changeait de langue
`PREFERRED_FALLBACK_ORDER` listait 9 serveurs dont **6 n'existent plus** dans
lib/servers.js (hianime-*, animesama-oneupload, voiranime-streamtape*).
`isCandidate` les filtrait en silence, la liste valait donc
`[megaplay, animesama-sibnet, animesama-sibnet-vo]`. Et comme le test acceptait
`lang === "multi"` au meme rang, perdre un chip VF basculait l'episode sur
Megaplay — donc en VOSTFR. Repli en deux temps : meme langue STRICTE d'abord
(liste indicative puis lib/servers.js, deja triee par vitesse), le reste apres.

### Leçons / pièges
- **« Le lecteur est mort » et « le chip revient » etaient le meme bug**, vu par
  ses deux bouts : le retry qui fait attendre, le non-publie qui fait revenir.
- **Un garde-fou anti-leurre applique sans nuance devient une panne** : les 3
  retries et le refus de publier sont justes pour une absence ambigue, absurdes
  pour un 404 prouve. Il manquait la distinction, pas la prudence.
- **Risque assume** : si vidmoly se mettait a 404 des slugs valides depuis les IP
  Vercel, on publierait desormais une absence de 6 h depuis le chemin clic. La
  sonde de fond publiait deja sur ce meme signal — le profil de risque ne change
  pas, seul le chemin s'aligne.
- **Verifier l'amont avant d'accuser le code** : ici les trois episodes voisins
  prouvaient en une commande que le probleme etait l'upload, pas la resolution.

## 2026-08-06 — Le chip Voir-Anime disparait au rechargement (absence fabriquee)

Luc : deux captures de Clevatess S2 (aniId 198946) sur dev, meme page. Avant
rechargement le chip « Voir-Anime Vidmoly » est la, en vert ; apres, la ligne VF
n'a plus que les trois anime-sama. Ma premiere hypothese (le snapshot 6h masque
au premier rendu) etait dans le mauvais sens : ici le chip est present PUIS perdu.

### La cause : `getVoiranimeIframe` renvoyait `null` pour TOUT
Le contrat du routeur ([pages/api/v2/source/index.js](pages/api/v2/source/index.js)) :
`null` = « cet hote n'a genuinement pas cet episode » → 404 + cache negatif 10 min
+ publication dans le snapshot de disponibilite **6 h** ; `TransientSourceError` =
« l'amont a hoquete » → 503, le client retente, rien n'est enterre.

anime-sama respecte ce contrat (son `catch` rethrow en transitoire, sa page detail
non-200 leve). **voir-anime ne l'a jamais respecte** : `catch (e) { return null }`,
page episode non-200 → `null`, `thisChapterSources` absent → `null`, recherche de
slug non concluante → `null`. Donc un seul 429 du Worker, un challenge Cloudflare
ou un timeout se diffusait comme une absence definitive — pour TOUS les visiteurs,
pendant 6 h. C'est mot pour mot le bug « megaplay disparait apres un rechargement »
deja documente dans ce fichier, sur un autre fournisseur.

Mesure : a froid l'appel met **2065 ms** (worker + page detail + page episode +
sonde HEAD), contre ~100 ms en cache. La marge avant timeout est mince — d'ou le
caractere intermittent, et d'ou le fait que ca s'est vu maintenant : la migration
voembed a rallonge le chemin (une famille de domaines de plus a essayer).

### Correctif : classer les echecs au lieu de tous les aplatir
- page episode 5xx/429/403 → transitoire ; un vrai 404/410 reste une absence.
- `thisChapterSources` absent ou illisible sur un 200 → transitoire (c'est une
  interstitielle anti-bot, pas une page sans lecteur).
- page detail 5xx/429/timeout + fallback AJAX vide → transitoire (`detailInconclusive`).
- recherche de slug non concluante → transitoire. Le flag `sawInconclusive`
  existait deja et protegeait le cache memoire, mais le VERDICT sortait quand
  meme en `null` — la moitie du garde-fou manquait.
- `catch` final → rethrow en `TransientSourceError`, comme anime-sama.

Seul reste `null` : la page a bien ete lue et l'hote n'y est pas (le cas
vidmoly/voembed d'hier), ou l'upload est mort (HEAD 404).

### Leçons / pièges
- **Une capture « avant/apres » donne le SENS de la panne** : chip present puis
  absent = une absence ecrite pendant la session ; absent puis present = un cache
  d'affichage perime. J'avais decrit le second, Luc observait le premier.
- **Un contrat null/throw ne vaut que si chaque fournisseur l'honore.** Le meme
  bug a ete corrige sur megaplay, puis re-introduit ailleurs par simple omission —
  rien dans le code ne l'imposait a voir-anime. Le commentaire de `sendRetryable`
  decrit pourtant exactement le piege.
- **Ne pas conclure depuis une seule sonde qui passe** : au moment du diagnostic
  l'API repondait 200 sur les 3 tours. C'est le CHEMIN de code, pas la mesure
  instantanee, qui prouve le bug.

## 2026-08-06 — voir-anime migre « LECTEUR myTV » : vidmoly.biz -> voembed.net

Luc signale que certains lecteurs vidmoly de voir-anime ont change. Mesure sur
les pages live : le panneau **LECTEUR myTV** sert desormais `voembed.net` sur les
titres recents, `vidmoly.biz` sur le back-catalogue.

- 25 episodes lies depuis la home : **25/25 sur voembed.net**, 0 vidmoly.
- 25 slugs `player_map` verifies tires au hasard (VF) : **24/25 encore sur
  vidmoly.biz**, 1 deja migre (`sousou-no-frieren-2-vf`).

Notre filtre d'hote ne connaissait que `vidmoly.(to|biz|net)` : sur un titre
migre aucun panneau ne matchait, donc **le chip Voir-Anime disparaissait
entierement** (pas « casse » : absent, comme le split Re:Zero de la veille).

### C'est un white-label vidmoly, pas un nouvel hote
La page embed voembed est une page vidmoly : `<meta description>` « VidMoly »,
favicon `vidmoly.me`, assets `cdn.staticmoly.me`, meme `…/hls2/…/master.m3u8`.
Le slug resout AUSSI sur `vidmoly.biz/.net` et `ansembed.net` (verifie) — donc
espace de noms partage, contrairement a ansembed. Ajoute a la famille
(`VIDMOLY_DOMAINS` / `VIDMOLY_HOST_RE`) plutot que traite comme un hote a part :
meme backend, meme encode, donc **meme hote de fingerprint OP/ED `vidmoly-va`**,
aucun ajout dans `lib/hostRegistry.js` ni dans `lib/servers.js` (le chip
« Voir-Anime Vidmoly » est inchange, il resout juste a nouveau).

Touche : [lib/extractors.js](lib/extractors.js), [lib/clientVidmoly.js](lib/clientVidmoly.js),
[pages/api/v2/source/index.js](pages/api/v2/source/index.js) (hotes du panneau,
sonde d'aliveness, `EXTRACTABLE_HOSTS`),
[components/watch/primary/UniversalPlayer.tsx](components/watch/primary/UniversalPlayer.tsx)
(`referrerPolicy` no-referrer, qui ne couvrait ni ansembed ni voembed),
[tools/opening-detector/bridge/resolve.mjs](tools/opening-detector/bridge/resolve.mjs).

### Leçons / pièges
- **La sonde d'aliveness ne doit pas reecrire le domaine** d'un white-label :
  `embedUrl.replace(/vidmoly\.(to|biz|net)/, "vidmoly.biz")` sur une URL voembed
  ne matche rien, mais le reflexe inverse (forcer .biz) 404erait sur un slug qui
  n'y est pas. On sonde l'hote d'origine, comme pour ansembed.
- **Verifie de bout en bout** (page episode -> panneau -> HEAD -> m3u8 -> GET du
  master) sur 3 titres migres : master 200 `#EXTM3U`. Un slug vidmoly.biz mort
  (Naruto ep1) reste correctement masque : HEAD 404 == GET 404.
- **Ne pas generaliser depuis la home** : elle ne montre que les sorties recentes.
  C'est le croisement home (100 % voembed) x `player_map` (96 % vidmoly) qui
  donne la vraie image — une migration en cours, les deux hotes doivent matcher.
- Les autres panneaux voir-anime (MOON = miroirs VOE, Stape, FHD1 = mail.ru, YU,
  SB = streamhide) restent non branches : signales a Luc, pas demandes.

## 2026-08-06 — Episode SPLIT par le lecteur : Re:Zero ep1 VF (01a + 01b -> 49 min)

L'inverse du multi-parties de la veille. Hier : un fichier = plusieurs episodes
(`oped/multipart.py`). Aujourd'hui : plusieurs fichiers = UN episode. voir-anime
decoupe la premiere VF de Re:Zero en `…-01a-vf/` (25:07) et `…-01b-vf/` (24:07),
la VOSTFR non. Luc : « c'est une exception, ce sera le seul ».

### Le chip n'etait pas casse, il etait ABSENT
`buildVoiranimeEpRegex` ancre sur `-<chiffres>` juste avant le slash final, donc
`01a` ne matche jamais. Mesure sur la page live : episodes trouves = **2..25**.
L'episode 1 VF n'a jamais resolu, sur aucun lecteur. Cette invisibilite est aussi
la garantie qu'on garde : aucun autre titre ne peut ramasser une page `-a`/`-b`
par accident, seuls les appelants qui ont consulte la table opt-in les cherchent.

### Table d'exceptions, pas de regle generique (`lib/multipartEpisodes.js`)
Accepter `01a`/`01b` partout recollerait des episodes legitimement separes
ailleurs (specials, recaps, cours splittes). Recoller deux episodes sans rapport
est bien pire que d'en rater un : ca corrompt la timeline, la reprise et chaque
timing OP/ED qui en derive. Une entree = un opt-in a la main.

### Fusion au niveau PLAYLIST, pas dans le lecteur (`lib/hlsMerge.js`)
Le choix structurant. On concatene les playlists HLS (`#EXT-X-DISCONTINUITY`
entre les deux) et on sert un blob: unique. En dessous de `<MediaPlayer>` il n'y
a **rien a savoir** : scrubber, seek, progression, overlay skip voient un fichier
VOD ordinaire de 49 min. L'alternative (enchainement + timeline virtuelle)
obligeait a patcher barre, seek, HoverPreview, VideoStats, progress.ts, download.
L'ABR survit : les variantes sont appariees rang par rang (1080p avec 1080p) et
un master synthetique les liste toutes.

### Le piege : ffmpeg et hls.js ne lisent PAS la meme discontinuite
La playlist fusionnee marche pour le navigateur mais **pas** pour le detecteur.
Le demuxer HLS de ffmpeg ne rebase pas les timestamps de la partie B — mesure sur
les vrais flux :

    playlist fusionnee + EXT-X-DISCONTINUITY   -ss 1600 / 2000 / 2900 -> 0 octet
    .ffconcat + `duration` par entree          -ss 1600 / 2000 / 2900 -> fenetre pleine

Donc deux representations du meme episode : m3u8 fusionne pour le navigateur,
`.ffconcat` pour le bridge. Les directives `duration` sont porteuses deux fois :
sans elles la duree totale est `N/A` et `-sseof` (l'ancrage de la fenetre ED)
ne rend **rien du tout**, silencieusement.

### Deux options ffmpeg qui tuent selon la forme de l'entree
- `-headers` appartient au protocole http. Sur une entree LOCALE ffmpeg la
  resout contre le protocole file, ne trouve rien et abandonne avant d'ouvrir
  le fichier (« Option headers not found »). megaplay contournait deja ca en
  mettant `referer = None` a la main ; c'est generalise (`_input_headers`).
  Verifie au passage : les segments Vidmoly n'ont pas besoin du Referer, le
  token est lie a l'IP.
- Les flags HLS (`-allowed_extensions` …) sont fatals pour le demuxer concat
  (« Option allowed_extensions not found »). D'ou `_hls_flags` en soit/soit,
  partage par audio.py, video_fingerprint.py et detect_anime.py — les trois
  dupliquaient le meme bloc.

### Mesures de bout en bout
- parties trouvees et ordonnees sur la page live : 01a puis 01b
- bridge : `2 parts -> 2954s (1507 + 1447)` = 49:14, la duree de la VOSTFR
- ffprobe a travers le .ffconcat : 2954.106 s ; `multipart.py` en deduit **2 parties**
- fenetres decodees : OP 240 s, partie B 30 s, ED `-sseof -180` 180 s (pleines)
- variantes preservees : 1080p + 480p

Non verifie ici : la lecture navigateur (memoire `no-local-player-testing` — il
faut un vrai flux, donc dev.aniscroll.com). C'est hls.js qui doit avaler la
discontinuite, ce pour quoi la balise existe, mais ca reste a constater.

## 2026-07-30 (suite 2) — Bouton "épisode suivant" dans la barre + on RESTE en plein écran au changement d'épisode

Deux demandes liées. Le bouton est trivial ; garder le plein écran l'était moins.

**Bouton next (icône `skip_next` classique) dans la barre de contrôle.** Même technique que Download/Subs/Cast : un **host DOM stable** (`data-slot="moopa-nav-controls-host"`, `display:contents`) dans lequel React portale le bouton, que le MutationObserver **repositionne** juste après le bouton play. Piège évité : le host des boutons custom se place dans le **dernier** `.vds-controls-group` — ce qui marche en layout large mais PAS en `data-size="sm"`, où le dernier groupe est la **barre de progression** (l'ordre mobile est : [cc/menus/mute] · [play centré] · [temps+fullscreen] · [slider]). Le nouveau host cible donc le groupe **par contenu** (celui qui contient `.vds-play-button`), valable sur les deux layouts. En mobile ce groupe est `pointer-events:none` (seul le play réactive) et le play y est rond/40px/`translateY(25%)` → CSS dédiée pour que le bouton next soit cliquable et assorti.

**Rester en plein écran (le vrai sujet).** Le player est **keyé** par `{server}-{aniId}-{episode}-{sub|dub}` → changer d'épisode **démonte** `.vds-player`, et l'API Fullscreen lâche le plein écran dès que son élément quitte le DOM. L'ancien code assumait la sortie (SkipOverlay faisait un `exitFullscreen()` explicite avant `router.push`, sinon la page suivante chargeait *sous* une frame figée et le bouton semblait mort).

Fix = **handoff en 2 temps** autour de la navigation (`lib/player/episodeTransition.ts`) :
1. `beginEpisodeTransition()` (dans le geste, **avant** `router.push`, et **await** pour ne pas courir contre le démontage) donne le plein écran à un **host de niveau `_app`** (`components/shared/episodeTransitionOverlay.tsx`) qui survit à toute navigation. Il peint du noir + **la barre rose du site** (le `<NextNProgress>` de la page est invisible quand un autre élément possède l'écran) → l'utilisateur voit que ça charge.
2. `claimEpisodeTransition(el)` : le **nouveau** player récupère le plein écran dès que son élément existe (le plus tôt possible = geste encore récent → activation transitoire probablement encore valide).

**Pourquoi rendre le plein écran à `.vds-player` et pas garder un ancêtre plein écran** (ce qui aurait évité le 2ᵉ `requestFullscreen`) : Vidstack dérive son état de `isFullscreen(player.el)` = `fullscreenElement === el || el.matches(':fullscreen')`, et `:fullscreen` ne matche **QUE** l'élément demandé (pas ses descendants — la remontée du spec est inter-**documents**/iframes, pas inter-éléments). Un ancêtre plein écran laisserait donc Vidstack en état "fenêtré" → mauvaise icône, `[data-fullscreen]` absent (ratio 16:9 gardé → bandes noires) et surtout **menus portalisés vers `<body>`** donc invisibles en plein écran mobile. Vérifié aussi dans le dist Vidstack : son `FullscreenController.exit()` (appelé au dispose du player) **court-circuite** si son élément n'est pas l'élément plein écran → le démontage de l'ancien player ne casse pas notre handoff. 

### Le vrai verdict (2ᵉ test user) : **le handoff par re-demande est IMPOSSIBLE** → refonte, le plein écran passe sur `<html>`

Trace `?fsdebug` du user, sans ambiguïté :
```
begin: host owns the screen          ← étape 1 OK
claim → Failed to execute 'requestFullscreen' on 'Element':
        API can only be initiated by a user gesture.
```
Donc **Chrome exige une activation utilisateur pour re-demander le plein écran**, même document déjà en plein écran (mon hypothèse "déjà fullscreen ⇒ autorisé" était fausse). Et de toute façon l'activation transitoire (~5 s) est expirée quand la source du nouvel épisode finit de se résoudre.

**Nuance découverte en testant le mécanisme dans un vrai Chrome** (script Playwright + Chrome système, `scratchpad/fs-mechanism.html`) : une re-demande **sans geste est accordée si la cible est un DESCENDANT** de l'élément plein écran courant (plein écran imbriqué), et refusée sinon. Mon host vivait dans `_app`, donc **frère** du player, pas ancêtre → refus. C'est exactement ce que la console montrait.

**Refonte (design final).** L'élément plein écran doit être **stable depuis le début** : c'est `document.documentElement`, qu'aucune navigation ne démonte → **plus jamais de re-demande**. Le "player en plein écran" devient du **CSS** (`aniscroll-player-fs` : `position:fixed; inset:0; z-index:9999`) — c'est-à-dire le pseudo-fullscreen déjà éprouvé pour iOS, **généralisé à toutes les plateformes**, avec le vrai plein écran racine par-dessus pour faire disparaître la chrome du navigateur. Mesuré en vrai Chrome : démonter/remonter l'enfant **ne perd pas** `document.fullscreenElement` (= HTML). Nouveau module `lib/player/playerFullscreen.ts` (état hors React pour survivre au remount + `usePlayerFullscreen`), `episodeTransition.ts` réduit à l'overlay de chargement (plus aucun appel Fullscreen).

**Pourquoi la racine et pas un wrapper ancêtre du player** (les deux résolvent la persistance) : quand Vidstack ne se croit pas en plein écran, il **portalise ses menus vers `<body>`** sur layout mobile (`<Portal disabled="fullscreen">` — le portal n'est désactivé QUE s'il se croit fullscreen). Avec un wrapper ancêtre, `<body>` est **hors** du sous-arbre plein écran → menus invisibles en plein écran mobile. Avec `<html>` comme élément plein écran, tout le document est dedans → les menus s'affichent (leur `z-index:9999999` passe au-dessus de notre wrapper à 9999). C'est ce détail qui a tranché entre les deux.

**Le prix à payer, assumé et compensé** : l'état `fullscreen` de Vidstack reste faux. Donc (1) on **cache son bouton plein écran** (son icône/label viennent de son état → il afficherait "Entrer en plein écran" *en* plein écran) et on portale **le nôtre** juste après, ancré sur le bouton natif resté dans le DOM ; (2) on **pose `data-fullscreen` à la main** sur la racine du player → toutes les règles `[data-fullscreen]` existantes (thème Vidstack **et** nos globals : rayon, ratio, taille des boutons, échelle des sous-titres) continuent de marcher (Vidstack n'écrit cet attribut que sur changement de son état, qui n'arrive plus → il ne nous le reprend pas) ; (3) le geste **double-clic** `toggle:fullscreen` de Vidstack est **intercepté** en capture (il entrerait dans SON plein écran, que le changement d'épisode retuerait). `keyDisabled` fait que son raccourci `f` n'existe pas, donc pas d'autre porte d'entrée. Bonus : le pseudo-fullscreen iOS n'est plus un cas spécial, et le verrou d'orientation/scroll est étendu à tout appareil tactile.

**Dernier bug (3ᵉ test user) : "le 1er next marche, le 2ᵉ sort du plein écran".** Le relâchement du mode était branché sur le **démontage de UniversalPlayer** (gardé par "sauf si une transition est en cours"). Or le player est remonté **bien plus souvent** que "l'utilisateur est parti" : sa clé est `{serveur}-{aniId}-{épisode}-{dub}`, donc il remonte aussi sur un **repli de serveur** (l'épisode testé avait un flux en 403) et pendant un battement quand le **numéro d'épisode du router arrive avant les données du stream**. Ces remounts arrivent *après* le claim (donc `pending=false`) → le garde-fou les laissait relâcher l'écran. **Fix : c'est la PAGE watch qui relâche** (`useEffect(() => () => setPlayerFullscreen(false), [])`) — elle reste montée sur toute la route (tous les changements d'épisode) et ne se démonte qu'en partant vraiment. Plus aucun remount, dans aucun ordre, ne peut tuer le plein écran. **Leçon : ne pas confondre "le composant se démonte" et "l'utilisateur s'en va"** — sur une page dont un enfant est keyé, le démontage de l'enfant est un signal de *reconstruction*, pas de sortie.

**Validation (vrai Chrome, sur le preview déployé, pas en local)** : Playwright + Chrome système, clic réel sur notre bouton plein écran puis 3 `next` d'affilée → `document.fullscreenElement === HTML`, classe CSS et `data-fullscreen` présents, label "Quitter le plein écran", épisodes 1→2→3→4, zéro erreur console. Script : `scratchpad/live-test2.mjs` (le local ne résout pas les sources : inutile d'y tester le player).

**Leçon (la vraie) : ne jamais bâtir une feature sur un `requestFullscreen` qu'on ne peut pas garantir.** L'API n'est utilisable qu'au moment du geste ; tout ce qui doit survivre à une navigation doit être plein écran **avant** de naviguer, sur un élément que rien ne démonte.

**Bug intermédiaire — "sorti du plein écran de force" (1ère correction, gardée pour la leçon).** Cause : **changer d'élément plein écran n'est pas atomique**. Quand on demande le plein écran pour le host alors que `.vds-player` l'a, le navigateur **sort d'abord** (`fullscreenchange` avec `fullscreenElement === null`) **puis entre** sur le host (2ᵉ `fullscreenchange`). Ma détection d'Échap prenait le null intermédiaire pour un abandon utilisateur → `cancel()` → host repassé en `display:none` **alors qu'il devenait l'élément plein écran** → puis le garde-fou "host obsolète" voyait `fullscreenElement === host` avec `pending=false` → `exitFs()` → **sortie forcée**. Trois correctifs : (1) flag `swapping` posé autour de NOS `requestFullscreen` — on ignore tout `fullscreenchange` pendant un swap qu'on a initié, le verdict vient de la promesse ; (2) toute décision sur un `fullscreenchange` est **re-vérifiée après 300 ms** (`SETTLE_MS`) au lieu d'être prise sur le premier signal ; (3) le host n'est plus `display:none` mais `opacity:0 + pointer-events:none` — un élément non rendu peut recevoir le plein écran et s'afficher en noir sans la barre. Ajouté `?fsdebug` dans l'URL → trace chaque étape en console (begin/claim/refus/cancel) : un bug de plein écran est irreproductible sans savoir **quelle** étape le navigateur a refusée. **Leçon : ne jamais traiter un `fullscreenchange` isolé comme un fait — c'est un flux d'états transitoires.**

**Taille du bouton (retour user : "un poil trop petit").** Nos boutons custom codaient en dur `h-10 w-10` + icône `h-7 w-7` (28 px), alors que Vidstack dimensionne les siens via `.vds-button` = `--media-button-size` (40 px, **42 px en plein écran**) et l'icône via `.vds-icon` = **80 %** (32 px). D'où des glyphes visiblement plus petits que play/mute/fullscreen à côté. Fix : retirer les tailles fixes et ajouter la classe `vds-icon` aux `<svg>` → les 4 boutons custom (Download/Subs/Cast/Next) suivent exactement la métrique native, y compris le passage 40→42 px en plein écran. **Leçon : dans la chrome Vidstack, s'appuyer sur ses variables/classes plutôt que sur des tailles Tailwind figées** (ses règles sont en `:where()`, donc n'importe quel utilitaire Tailwind les écrase silencieusement).

**Garde-fous** : Échap pendant la transition (fullscreenchange → `fullscreenElement` null) → on annule et la page charge en fenêtré ; **watchdog 25 s** si personne ne réclame l'écran (source morte) → on sort du plein écran au lieu de bloquer sur un host noir ; si le 2ᵉ `requestFullscreen` est refusé (navigateur exigeant un nouveau geste) → on sort proprement = comportement d'avant, jamais de piège. iOS n'a pas de vrai plein écran (pseudo-FS CSS dans un state React que le remount perdait) → le flag est **mirroré hors de l'arbre** (`setPseudoFullscreenActive`) et restauré par le player suivant, nettoyé quand on quitte vraiment la page.

Tous les chemins de changement d'épisode du player passent maintenant par `navigateToEpisode()` : bouton de la barre, CTA "Next Episode" de SkipOverlay, **auto next episode**, raccourcis clavier next/prev. **Non couvert** (choix) : le changement d'épisode piloté par un pair en Watch-2gether (`router.push` dans la page watch) et le changement de **serveur**, qui démonte aussi le player.

**Bug trouvé en passant (bloquait tout `next build`)** : `lib/db/opedHostSkips.ts` avait `op_*/ed_*` dans un commentaire `/** */` — le `*/` **ferme le commentaire** → `Parsing error: ';' expected` à l'ESLint de build. Corrigé. Leçon : jamais de `*/` littéral dans un bloc de commentaire (et `next build` local échouait donc AVANT cette session — le lint de build est un gate réel).

**Note outillage** : `npx tsc --noEmit` sur tout le projet **OOM** (>8 Go, `allowJs` + `tools/` + `worker/` + toutes les pages dans un seul programme). Pour valider une modif : tsconfig scopé aux fichiers touchés (+ leurs imports) dans le scratchpad → 0 erreur ici ; `next lint --file …` marche normalement.

## 2026-07-06 (suite 21) — toasts player : pile collapse sonner (max 3) + barre fine teintée + croix

Retours user : la barre était trop épaisse / mal placée / trop blanche « flashy », et en fullscreen les toasts s'empilaient à l'infini au lieu de se collapser comme sonner (max ~3 visibles derrière, + une croix).

- **Pile collapse (fullscreen)** : on ne rend que les **3 plus récents** (`slice(-3).reverse()`). Le plus récent est devant (bas-droite), pleine opacité ; les 2 derrière sont `translateY(-14px*depth) scale(1 - 0.05*depth)`, opacité 0.6, `transformOrigin: bottom right` — le look « collapsed » de sonner. Chaque toast a un **bouton ✕** (top-right) pour le fermer. Conteneur `height:0` comme ancre absolue.
- **Barre de temps** : réduite **3px → 2px**, et **teintée `color-mix(in srgb, currentColor 45%, transparent)`** au lieu de blanc — `currentColor` = le texte rouge du toast → la barre matche la carte au lieu d'un trait blanc criard. Appliqué à la réplique in-player ET aux toasts sonner (`[data-sonner-toast]::after`, `currentColor` = couleur de texte richColors par type).

## 2026-07-06 (suite 20) — toasts player : barre de compte à rebours + vraie pile en fullscreen

Retours user : (1) ajouter sous chaque notif une petite barre blanche indiquant le temps restant ; (2) en fullscreen les notifs doivent **s'empiler** comme en fenêtré (avant : 2 slots fixes subNotice/chatWarning → une nouvelle notif identique écrasait la précédente).

- **Pile réelle in-player** : remplacé les états `subNotice`/`chatWarning` par une **file** `playerToasts: {id,msg,dur}[]` (id auto-incrémenté). `pushPlayerToast(msg,dur)` ajoute + programme le retrait ; `dismissPlayerToast(id)` filtre. `showPlayerNotice(msg,dur)` route : fenêtré → `toast.error` (sonner), fullscreen/pseudo-FS iOS → `pushPlayerToast`. `showSubNotice` = wrapper 3500 ms ; chat = 2600 ms. Timers nettoyés à l'unmount.
- **Barre de compte à rebours** : keyframe `toastCountdown` (scaleX 1→0). Réplique in-player : `<span>` absolu en bas, `animation: toastCountdown {dur}ms linear forwards` (conteneur `overflow:hidden` + `position:relative`). Toasts sonner fenêtrés : `[data-sonner-toast]::after` (sonner 1.0.3 n'a pas de barre native) animé sur 4 s (durée par défaut), coins bas via `border-bottom-*-radius: inherit` (pas d'`overflow:hidden` pour ne pas rogner le closeButton). Masqué sur `[data-removed=true]`.

## 2026-07-06 (suite 19) — notices subs/chat : vrai toast sonner en fenêtré, réplique in-player en fullscreen

Retour user (suite de la suite 17) : il veut le **vrai toast sonner** du site (carte rouge richColors, bas-droite) en mode fenêtré, et **la même chose répliquée dans le player** en plein écran (où un toast sur `<body>` est masqué).

- `inFullscreenNow()` : helper qui teste `fullscreenElement || webkitFullscreenElement || iosPseudoFsRef.current` (le pseudo-fullscreen iOS CSS masque aussi les toasts `<body>`). `iosPseudoFsRef` = mirror de l'état `iosPseudoFs` (synced via effect).
- `showSubNotice` et le handler `partyChat` (pas de party) : **fenêtré → `toast.error(msg)`** (sonner, exactement le style du site) ; **fullscreen → `setSubNotice`/`setChatWarning`** qui alimentent la réplique in-player.
- Réplique in-player restylée aux **couleurs exactes de sonner 1.0.3 richColors "error" (dark)** : bg `hsl(358,76%,10%)`, bordure `hsl(357,89%,16%)`, texte `hsl(358,100%,81%)`, + icône cercle-exclamation rouge, gras 600 — identique au toast fenêtré. Toujours portalée dans `playerElState`, bas-droite (`right:16, bottom:88`), empile subs+chat.
- `toast.error` (rouge) et non `warning` (ambre) pour coller au SS fourni par le user.

## 2026-07-06 (suite 18) — Ctrl+R rotait la vidéo au lieu de recharger

Bug : `comboFromEvent` ne garde que le `event.code` physique (ex. `keyr`) et **ignore les modificateurs**. Donc `Ctrl+R` matchait le binding `rotate` (r) et `preventDefault()` tuait le reload navigateur. Idem pour tout chord OS (Cmd+L, Ctrl+T…).

Fix dans le dispatcher clavier (`UniversalPlayer`, `onKey`) : on **bail avant le lookup si `ctrlKey || metaKey` est actif**, sauf si la touche pressée EST elle-même un modificateur (`code` commence par `control`/`meta`) — pour ne pas casser un binding standalone sur Ctrl/Meta. L'éditeur ne peut de toute façon pas binder de combo Ctrl/Meta, donc un tel chord est toujours celui du navigateur.

## 2026-07-06 (suite 17) — notices player (subs incrustés / chat) au format toast du site (bas-droite, fullscreen-safe)

Retour user : les bannières in-player « sous-titres incrustés » (bas-centre) et « rejoins une party » (haut-centre) marchaient mais ne ressemblaient pas aux toasts sonner du reste du site (petite carte en bas-droite). On veut le même look **tout en restant visible en plein écran**.

- Un vrai `toast()` sonner rend dans `document.body` → invisible quand `.vds-player` est l'élément fullscreen. Donc on ne peut pas juste réutiliser sonner.
- Solution : une **pile de toasts in-player** unique, portalée dans `playerElState` (createPortal), stylée comme la carte sombre de sonner (rounded 12, `rgba(10,10,10,0.94)`, bordure blanche 12 %, blur, ombre), positionnée **bas-droite** (`right:16, bottom:88` pour passer au-dessus de la barre de contrôle). `pointer-events:none` sur le conteneur, `auto` sur chaque carte (clic = dismiss).
- `subNotice` et `chatWarning` (états existants) sont routés dans cette même pile et **empilés** (gap 8). Supprimé les deux anciens blocs (bas-centre + haut-centre). Timers d'auto-dismiss inchangés (3,5 s / 2,6 s).

## 2026-07-06 (suite 16) — countdown négatif + trads manquantes (schedule) + keys tooltip + onglet Découvrir

Retours user :
- **Compte à rebours "à ne pas manquer" affichait des valeurs négatives** (`-1 j / -3 h / -34 min / -53 s`) : quand l'heure de diffusion cible est déjà passée, `countDown` devient négatif et `Math.floor` propage le signe sur chaque unité. Corrigé dans `useCountdownSeconds` : `Math.max(0, rawCountDown)` en tête de `getReturnValues` → on affiche 0/0/0/0 jusqu'à ce que `update()` charge le prochain épisode.
- **"Don't miss out!" / "Coming Up Next!" en dur** dans `components/home/schedule.js` (jamais traduits). Extraits en `home.dontMissOut` / `home.comingUpNext` (en + fr : « À ne pas manquer ! » / « Prochainement »).
- **Tooltip de l'éditeur de raccourcis : noms de touches en dur en français** (`capGlyph` retournait « Espace », « Entrée », « Flèche gauche »…). Passe par `shortcuts.keys.*` (en+fr), `capGlyph(code, t)`. Les labels imprimés SUR les caps AZERTY (ù, *, ;) restent tels quels.
- **Onglet FR "Découverte" → "Découvrir"** (`nav.discover`).

## 2026-07-06 (suite 15) — layout raccourcis corrigé + icône chat + ghosts Entrée/Espace + chat non-fullscreen

Retours user (2e passe sur les raccourcis) :
- **Layout corrigé (v4→v5)** : `$`=frameFwd, `^`=frameBack, `p`=prevEp, `o`=PiP, `s`=stats, `d`=cast, `f`=fullscreen, `c`=subs, `v`=screenshot, `b`=lien, `n`=nextEp, `;`=rateDown, `:`=rateUp. `keym`/`keyg`/`keyi` deviennent libres. Bump storage sinon les maps v4 sauvegardées écrasent les nouveaux défauts.
- **Icône chat** = SVG Material "chat" fourni par le user (bulle + lignes de texte), remap `translate(0,24) scale(0.025)`.
- **Ghost de drag** : retiré le cap de largeur à 240px (l'Espace prend enfin sa vraie largeur ; Chrome snapshot les images larges tant que le ghost est opaque + on-screen). Enter = moitié haute de la case (rectangle large 1.5u × 1 rangée), pas le bounding box 2 rangées.
- **Chat non-fullscreen ne force plus le plein écran** : le handler `partyChat` dispatch juste `aniscroll:openPartyChat`. En fullscreen → `FullscreenChat` (gate `active`) ouvre + focus ; fenêtré → `WatchPartyPanel` (gate `!document.fullscreenElement`) focus son composer. Exactement un des deux réagit.
- **Message d'erreur "pas dans une party" visible en fullscreen** : `toast.error` rend dans `document.body` → invisible quand le player est l'élément fullscreen. Remplacé par une bannière éphémère (`chatWarning`) rendue DANS le player (z-60, auto-dismiss 2.6 s).

## 2026-07-06 (suite 14) — ghost Entrée trop petit + megaplay sous les menus + doublon seek ±5s

Retours user :
- **Ghost de drag de la touche Entrée trop petit** : `onDragStart` mesurait `e.currentTarget` (le cap intérieur) qui porte `transform: scale(0.9)` au survol — or une touche est TOUJOURS survolée au moment où on la saisit → rect 10 % trop petit. Corrigé : on mesure le **parent** (la case de grille, jamais scalée) et on retire l'inset `GAP_PX`. Pour l'ISO Enter (forme en L, `h:2`) le ghost prend la **moitié haute** (tuile 1 rangée large) plutôt que le bounding box 2 rangées — marqué via `data-enter="1"`.
- **Gros bouton play (megaplay) par-dessus les menus** : `CenterPlayButton` (z-index 15) couvrait chapitres/settings/sous-titres Vidstack. Il n'apparaît qu'avant le 1er play (`everStarted`), donc visible si position reprise mais jamais lancée. Corrigé : on lui passe `menuOpen={vdsMenuOpen}` (état déjà suivi via `data-open`) → `return null` quand un menu est ouvert, réapparaît à la fermeture.
- **Doublon raccourci seek ±5s** : `seekBackwardLong`/`seekForwardLong` (j/l) faisaient exactement le même ±5s que `seekBackward`/`seekForward` (flèches). Supprimé les deux actions "Long" (type union, catalog, defaults, switch, icônes, i18n en/fr).
- **cycleServer (z) suit l'ordre d'affichage** : le handler dans [...info].js itérait sur l'ordre brut de `lib/servers` filtré par confirmed only. Réécrit pour reproduire EXACTEMENT l'ordre du sélecteur : `[...multi, ...vo, ...vf]` (chaque groupe fastest-first via `getServersByLang`) filtré par la même règle `shouldShow` (actif toujours visible, failed masqué, iframe toujours visible, sinon confirmed). Dépend maintenant aussi de `failedServers`.
- **Nouveau layout de raccourcis par défaut** (SS user = source de vérité) : gros reshuffle de `DEFAULT_KEYBINDINGS`. Rangée haute : cycleServer=e, rotate=r, PiP=i, prevEp=o, frameBack=p, frameFwd=^. Home : partyChat=t, stats=d, cast=f, fullscreen=g, ambient=l, mute=m(semicolon), OP=ù(quote), ED=*(backslash) — **skipIntro/Outro quittent PgUp/PgDn**. Rangée basse : subs=x, screenshot=c, copyLink=v, nextEp=b, rateDown=,(keym), rateUp=;(comma), rateReset=!(slash). Volume reste sur flèches (confirmé user). **Bump storage v3→v4** sinon les maps sauvegardées (anciennes positions) écrasaient les nouveaux défauts au merge.
- **Nouveau raccourci "parler dans le chat" sur `t`** (`partyChat`) : action ajoutée (type/catalog/défaut/icône bulle/i18n en+fr). Handler : si pas de `party` → toast `party.chatNeedsParty` ; sinon entre en plein écran (le chat est fullscreen-only) puis dispatch `aniscroll:openPartyChat`. `FullscreenChat` écoute l'event (gate `active`), ouvre le panneau + focus le composer. Pas de re-trigger : le composer est `contentEditable`, le guard clavier ignore déjà `isContentEditable`.

## 2026-07-06 (suite 13) — w2g create 500 (zadd NX cassé dans le shim REST) + icônes ambient/reset + drag espace

Retours user (SS console : `/api/v2/watch2gether/create` → 500) :
- **Impossible de créer une room** : `createRoom` → `addMember` fait `redis.zadd(orderKey, "NX", ts, userId)` (syntaxe ioredis : flag NX en tête). Le shim REST (`lib/redisRest.ts`) faisait `const [score, member] = args` → `score = Number("NX") = NaN`, `member = ts`. Upstash REST **rejette un score NaN par un 500** → tout le create tombe. **Bug transverse** : cassait TOUS les `zadd` avec flag NX (ordre membres w2g, `touchPresence`, cache saison…). Corrigé : `zadd` du shim **épluche les flags de tête** (NX/XX/GT/LT/CH) en objet d'options Upstash avant de lire la paire score/member. `zrange` gère aussi `WITHSCORES` (passe `{withScores:true}`, sortie aplatie comme ioredis). Vérifié contre la signature `@upstash/redis@1.38` (`zadd(key, opts, {score,member})`).
- **Icône raccourci "Ambient lights"** = même glyphe que le toggle Settings > Ambient (Material `lightbulb_outline`), pour la cohérence.
- **Icône `rateReset`** = SVG fourni par le user : cadran Material "speed" complet avec **aiguille en haut-droite** (vitesse neutre), remap `translate(0,24) scale(0.025)`.
- **Drag de la barre espace enfin réparé** : le ghost de `setDragImage` était créé à la **taille réelle** de la touche (~500px pour l'espace) ET **hors écran** (`-9999px`) → Chrome **annule le drag** dans ce cas. Ghost repassé en **tuile fixe 44px** rendue **à l'écran** (`top:0;left:0;z-index:-1`) → toutes les touches (espace inclus) se glissent.
- `tsc`/`lint` ok.

---

## 2026-07-06 (suite 12) — Raccourcis : action ambient, cap vitesse x2, ghost de drag opaque, icônes

Retours user :
- **Nouvelle action `toggleAmbient`** (activer/couper les ambient lights) : handler `setAmbientCtx(!ctxAmbient)`, catalogue (groupe view), default sur cap "p"/`keyp` (libre depuis le retrait de seekToEnd), i18n fr/en, icône ampoule+rayons. Catalogue = 37.
- **Vitesse plafonnée à x2** : `rateUp` `Math.min(2,…)` + clamp interne de `onRateChange` (4→2). (Note perf : à x2 le `<video>` décode/joue nativement 2× plus vite ; pas de « skip de frames » applicatif possible/pertinent — c'est le décodeur qui suit ou non. Rien à optimiser côté JS.)
- **Debug raccourci retiré** (le vrai fix était le garde `!event.request`, cf. suite 11).
- **rateReset** : aiguille **verticale centrée** (neutre) + arc demi-cercle symétrique + badge reset (au lieu du cadran Material asymétrique).
- **Ghost de drag = tuile opaque** construite (fond `#20242c` + icône) au lieu du clone de la touche : le clone était quasi-transparent (fill sur enfants absolus) → le navigateur en faisait un halo ovale flou. Rectangle net désormais, à la vraie taille de la touche.
- `tsc`/`lint`/JSON ok.

---

## 2026-07-06 (suite 11) — Raccourcis : FIX vitesse (garde !event.request), pavé num, icônes, hint

Retours user :
- **Vitesse ne faisait rien — CAUSE trouvée** : `onRateChange(next)` **retourne tôt si `!event?.request`** (ligne ~1562, pour ignorer les auto-resets de Vidstack). Les raccourcis l'appelaient **sans event** → no-op. FIX : les handlers `rateDown/rateUp/rateReset` posent `video.playbackRate` **directement** (effet immédiat) PUIS `onRateChange(r, { request: true })` (persistance + sync Vidstack).
- **Pavé numérique** : les touches émettent `event.code = "NumpadN"`, pas `DigitN` → aucun match. `comboFromEvent` **replie `numpadN` → `digitN`** (Num Lock requis pour émettre NumpadN).
- **Debug raccourcis** : log `[shortcut] {code, combo, action, hasVideo, rate}` derrière `localStorage.scDebug === "1"`.
- **Escape ferme** : listener déjà en place (suite 9), inchangé — capture sur window + stopPropagation.
- **rateReset** : remplace la roue-« soleil » du SVG par le **speedometer** (cadran de rateUp/Down) + badge flèche-reset en haut-droite.
- **frameBackward** : flèche décalée +1px à droite.
- **Hint du haut** : 2e phrase retirée (dragHint fr/en = juste « Glissez-déposez une icône sur la touche voulue. »).
- `tsc`/`lint`/JSON ok.

---

## 2026-07-06 (suite 10) — Raccourcis : tooltip en mots, cap "m" clair, retrait seekToEnd, icône reset-speed

Retours user :
- **Tooltip au survol = NOM de la touche en toutes lettres** (avant : symboles `↵ ⌫ ⇧`). `capGlyph` renvoie maintenant "Entrée", "Espace", "Échap", "Retour arrière", "Flèche gauche/droite/haut/bas", "Verr. Maj", "Maj gauche/droite", "AltGr", "Menu", etc.
- **Cap "m" trop foncé** : son code physique est `semicolon` (pas `key*`), donc `isMain` le classait "non-principal". Ajouté `semicolon` à `MAIN_PUNCT` → clair comme les autres lettres.
- **Retrait de l'action `seekToEnd`** ("Aller à la fin") : supprimée du type, catalogue, defaults (libère le cap "p"/`keyp`), handler, icône, i18n fr/en. Catalogue = 36 actions.
- **Icône `rateReset`** = SVG Material "speed + gear" fourni (compteur avec engrenage de réglage), remap `translate(0,24) scale(0.025)`.
- `tsc`/`lint`/JSON ok.

---

## 2026-07-06 (suite 9) — Raccourcis : FIX codes AZERTY rangée du bas, Escape ferme, icônes échangées

Retours user :
- **Vitesse (et `,`) ne marchaient toujours pas** — CAUSE : les `event.code` de la **rangée du bas** étaient faux. `event.code` nomme la position **physique QWERTY** ; sur AZERTY les caps `, ; : !` sont aux positions physiques **KeyM / Comma / Period / Slash**, pas `comma/period/slash/intlbackslash`. Corrigé : cap ","→`keym`, ";"→`comma`, ":"→`period`, "!"→`slash`. Defaults ajustés (rotate→`keym`, rateDown→`comma`, rateUp→`period`, rateReset→`slash`). Storage bump **v3**. (Les autres rangées étaient déjà correctes.)
- **Escape ferme l'éditeur** : `useEffect` keydown (capture) → `onClose()` sur `Escape`.
- **seek ±5 : icône = juste texte « −5 » / « +5 »** (plus de flèche circulaire).
- **Échange épisode ↔ frame** : les icônes cadre-photo + flèche vont sur `frameBackward/frameForward` (image préc./suiv.) ; `prevEpisode/nextEpisode` reprennent les chevrons |◄ / ►|.
- **Flèche du cadre frameBackward** décalée à droite (plus de superposition avec le bord).
- **Mute** : ✕ encore décalée à droite.
- `tsc`/`lint` ok.

---

## 2026-07-06 (suite 8) — Raccourcis : FIX matching (event.code), rotate remplace mirror, seek ±5, nouvelles icônes

Retours user, dont un **bug fonctionnel majeur** :
- **« la plupart des boutons ne marchent pas » (chiffres rangée du haut, rateDown, …)** — CAUSE RACINE : le matching se faisait sur `event.key`. Sur **AZERTY**, la rangée des chiffres et une bonne part de la ponctuation (`; : ! ^ $ * ù`) n'émettent leur caractère qu'**avec Shift** ; une frappe simple donne `&é"'(-è_ç…`, donc le combo stocké (`"1"`, `";"`) ne matchait jamais. FIX : tout le système passe à **`event.code`** (position physique, indépendante du layout et de Shift). `comboFromEvent` = `e.code.toLowerCase()`. Les caps de l'éditeur portent maintenant leur `event.code` (`digit1`, `keyq`=cap "a", `semicolon`=cap "m", …) + un `label` d'affichage AZERTY. Defaults réécrits en codes. **Bump storage key → `aniscroll:keybindings:v2`** pour jeter les anciennes valeurs key-based.
- **`mirror` → `rotate` (rotation 90°)** : action, catalogue, handler (cycle 0/90/180/270 via `transform: rotate()`), i18n (fr/en), icône (SVG Material "rotate 90°" fourni). Plus d'action `mirror`.
- **seek ±10 → ±5** : `seekBackwardLong`/`seekForwardLong` passent à 5s ; icônes = flèche circulaire replay/forward avec un **« 5 »** au centre.
- **prevEpisode/nextEpisode** : nouvelle icône = cadre photo Material + montagnes, **flèche gauche (prev) / droite (next)**.
- **mute** : ✕ décalée plus à droite, détachée du haut-parleur.
- **rateUp** = miroir horizontal du cadran, badge `+` en haut-droite (inchangé depuis suite 7).
- Drag = clone de la vraie touche (suite 7) : devrait régler l'aperçu bizarre de l'espace ; à confirmer en interaction réelle.
- `tsc`/`lint`/JSON ok ; 37/37 defaults sur le board, aucun doublon.

---

## 2026-07-06 (suite 7) — Éditeur raccourcis : clavier ×1.5, icônes +, drag = vraie forme de touche, rateUp miroir

Retours user (SS) :
- **Clavier ×1.5 (pas 1.8)** : `max-w` `min(1400px,94vw)` → `min(1200px,92vw)`.
- **Icônes bien plus grandes** : `width/height` 17→26px.
- **Aperçu de drag = vraie forme/taille de la touche** : `onDragStart` clone maintenant `e.currentTarget` (l'élément touche réel) à sa `getBoundingClientRect()` et le passe à `setDragImage` — donc glisser la barre espace donne un ghost large, l'Enter ISO sa forme en L, etc. (avant : carré fixe 44px figé à l'ancienne taille). Retrait de l'`id="sc-icon-*"` et du ghost synthétique devenus inutiles.
- **rateUp = miroir horizontal (axe Y) de rateDown** : le cadran est mirroré (`translate(23,22.5) scale(-0.02,0.02)`) → aiguille sort à gauche ; le badge **+ reste en haut-droite** (non mirroré). rateDown inchangé (ouverture à droite + −).
- `tsc`/`lint` ok.

---

## 2026-07-06 (suite 6) — Éditeur raccourcis : gap uniforme px, clavier ×1.8, ghost de drag, Enter highlight opaque, icône vitesse pleine

Retours user (SS) :
- **Rendu bizarre au drag de l'espace** (aperçu étiré à la taille de la touche large) : `onDragStart` crée un **ghost custom** de taille fixe (44px) qui copie l'icône (via `id="sc-icon-<action>"` posé sur le `<svg>` de la touche) et le passe à `setDragImage`, puis le retire au tick suivant. Aperçu de drag identique quelle que soit la largeur de touche.
- **Rose du Enter bizarre au survol-drop** : le highlight `isDrop` passait par un rgba **0.35** → les 2 rects superposés de l'Enter ISO doublaient l'alpha (patch plus foncé au croisement). Passé en **couleur opaque** `#6f2338` → forme en L uniforme.
- **Espacement ×3 + gap uniforme** : le padding `%` n'était pas uniforme (grille 16×5 non carrée → colonnes très espacées, rangées serrées). Remplacé par un **inset px fixe** (`GAP_PX=6`) → gap identique sur les 4 côtés.
- **Clavier ×1.8** : `max-w` fixe → `min(1400px, 94vw)`.
- **Icône vitesse refaite** (aiguille non centrée / ouverture à gauche) : retour au **path Material "speed" complet** (cadran + aiguille centrée intégrée), scale 0.02, l'aiguille sort par l'**ouverture à droite** ; même cadran pour down/up, seul le badge −/+ change (coin haut-droite). Vérifié en zoom.
- `tsc`/`lint` ok.

---

## 2026-07-06 (suite 5) — Éditeur raccourcis : espacement +, clavier +, badge vitesse en haut-droite

Retours user (SS) :
- **Espacement encore trop petit** : `GAP` inset 0.9→1.4.
- **Clavier un peu plus grand** : `max-w` 720→820px.
- **Badge −/+ des icônes vitesse illisible (superposé au cadran)** : cadran réduit (`scale(0.021)`) et décalé en bas-gauche (`translate(-1.5,25.5)`) pour libérer le coin haut-droite ; le badge y est placé, agrandi et arrondi (− = rect rx1, + = croix épaisse). Aiguille resserrée en conséquence. Vérifié en zoom : cadran + aiguille + badge distincts dès 18px.
- `tsc`/`lint` ok.

---

## 2026-07-06 (suite 4) — Éditeur raccourcis : plus d'espacement, `- = ^ $ ù *` en clair, icônes vitesse "speedometer"

Retours user (2 SS) :
- **Touches encore trop serrées/collées** : `GAP` inset 0.45→0.9 (espacement franc entre touches, comme le 2e SS de réf).
- **`- = ^ $ ù *` ajoutés au groupe clair** : `isMain` = `[a-z0-9]` **plus** `MAIN_PUNCT` (Set `, ; : ! - = ^ $ ù *`) — passage regex→Set pour ne pas avoir à échapper `- $ ^ *`. Reste foncé : tab, entrée, espace, nav, modificateurs, capslock.
- **Icônes rateDown/rateUp refaites** d'après le SVG Material "speed" fourni : cadran (dial) commun + aiguille orientée (bas-gauche = ralentir, bas-droite = accélérer) + badge −/+. Le path Material est en viewBox `0 -960 960 960` → remis dans `0 0 24 24` via `<g transform="translate(0,24) scale(0.025)">` (piège : PAS de flip `-0.025`, sinon le cadran disparaît hors-cadre). Aiguille + badge dessinés directement en 24×24.
- `tsc`/`lint` ok ; vérif réplique (clavier + zoom des 2 icônes vitesse).

---

## 2026-07-06 (suite 3) — Éditeur raccourcis : clavier plus compact, teinte foncée constante, `,;:!` en clair

Retours user (screenshot) :
- **Clavier trop gros / touches collées** : `max-w` 860→720px et `GAP` inset 0.2→0.45 (touches à nouveau distinctes, board plus compact — sur le SS il débordait à ~1120px).
- **Teinte foncée indépendante de l'action** : le fond ne dépend plus de `action` — `isMain` (alphanumérique) → `#20242c`, tout le reste → `#181b21`, **avec ou sans action**. Une touche nav vide reste plus sombre qu'une touche lettre vide. La distinction assigné/vide se fait par la présence de l'icône, plus par la couleur.
- **`, ; : !` reclassés "main"** (couleur claire comme lettres/chiffres) : regex `isAlnum`→`isMain` = `[a-z0-9,;:!]`. (`^ $ ù *` restent dans le groupe foncé.)
- `tsc`/`lint` ok ; vérif réplique + screenshot.

---

## 2026-07-06 (suite 2) — Éditeur raccourcis : touches jointives, non-alphanum plus sombres, icônes OP/ED partagées

Retours user (screenshot) :
- **Espacement resserré** : `GAP` inset 0.55→0.2 (touches quasi jointives, comme la réf).
- **Touches non-lettres/chiffres plus sombres** : nouveau test `isAlnum` (`[a-z0-9ùç^$]`) — les touches alphanumériques gardent `#20242c` (assigné) / `#131519` (vide un peu foncé), tout le reste (nav, modificateurs, ponctuation, espace, entrée…) prend `#181b21` quand assigné, même vide sinon — lisible comme un vrai clavier où la zone de frappe se distingue du reste.
- **skipIntro/skipOutro réutilisent l'icône du menu Settings > Automation** (badge cadre arrondi + monogramme "OP"/"ED", `SettingsToggleRow` dans `UniversalPlayer.tsx`) au lieu d'un chevron générique — même glyphe aux deux endroits où l'action apparaît.
- `tsc`/`lint` propres ; vérif visuelle via réplique + screenshot headless.

---

## 2026-07-06 (suite) — Éditeur raccourcis : tout assignable, Enter ISO, fond flou, header minimal

Retours user (5 points) :
- **Toutes les touches assignables** (plus de touches « mortes » plus foncées) : les modificateurs ont maintenant un code = `event.code` minuscule (`shiftleft`, `shiftright`, `controlleft`, `metaleft`, `altleft`, `altright`, `capslock`, `contextmenu`) — ça distingue les 2 Shift (même `event.key`). `comboFromEvent` retourne désormais le code seul pour un modificateur pressé (sans se préfixer lui-même) ; le handler inline d'UniversalPlayer (qui ignorait les modificateurs et dupliquait la normalisation) est remplacé par `comboFromEvent` — source unique.
- **Enter en vraie forme ISO** : deux rects arrondis superposés (moitié haute pleine largeur 1.5u, moitié basse 1.25u alignée droite) — tous les coins convexes restent arrondis (un `clip-path` aurait donné des coins vifs). Capslock rétabli à 1.75u, ghost 1.25u. Icône centrée sur la moitié haute.
- **Toutes les actions assignées par défaut, aucune désassignation possible** : `skipIntro`=pageup, `skipOutro`=pagedown (37/37 liées, plus de `null`). Tray supprimée. `getKeybindings()` **purge les valeurs null/vides** du localStorage (anciennes versions permettaient l'unbind) pour que le défaut reprenne la main.
- **Header minimal juste au-dessus du clavier** : texte raccourcis à gauche, Réinitialiser + croix à droite. Hint bas + `keyboardHint` (locales) supprimés. Tooltip pill = absolute au-dessus du board (plus de rangée réservée).
- **Fond = flou** (`backdrop-filter: blur(20px)` + noir 45 %), plus de sheet noire ; **clavier réduit** (max-w 1040→860, icônes 19→17px, bezel p-3/r-18, touches r-8).
- `tsc`/`lint`/JSON ok ; réplique + screenshot headless conformes.

---

## 2026-07-06 — Éditeur raccourcis : clavier AZERTY 75 % (nav en ligne), fix icône espace

Retours SS (2e screenshot) : ordre de touches exact demandé, style laptop 75 %. Le commit `507b782` (fait entre deux sessions) avait déjà l'AZERTY mais avec un **pavé nav détaché** à droite (trou au milieu) — pas conforme à l'ordre donné. Corrections :
- **Layout 75 %** : les touches nav sont **en ligne** en bout de rangée — `delete` (fin R1), `home` (après Enter, R2), `pageup` (fin R3), `↑`+`pagedown` (fin R4), `←↓→` (fin R5). Plus de cluster `NAV` séparé ; chaque rangée totalise exactement **16 unités**.
- **Enter ISO sur 2 rangées** (w1.5, h2) ; capslock réduit à 1.5u pour que la moitié basse du Enter ne chevauche pas `*`. Nouvelle notion `ghost` dans `Key` = cellule sous le Enter, **non rendue** (sinon elle se dessinerait par-dessus).
- **Fix bug icône espace au drag** : icône SVG en taille fixe (19px) centrée en absolu — ne s'étire plus avec la touche large (déjà dans `507b782`, confirmé avec le nouveau layout).
- Coordonnées toujours **calculées** (walk gauche→droite par rangée) — zéro x manuel, zéro collision.
- Vérif : réplique HTML générée depuis les sources + screenshot Edge headless (rangées alignées, Enter tall OK, espace OK). `tsc`/`lint` propres ; les 35 defaults pointent tous vers des touches présentes.
- Piège local (nouvelle machine, chemin OneDrive) : Edge headless ne résout pas les chemins courts `LUC~1.DEL` en URL `file:///` — utiliser le chemin long complet.

---

## 2026-07-05 (suite 4) — Éditeur raccourcis : polish visuel SS + retrait 2 actions

Retours SS : le clavier ne collait toujours pas. Corrections :
- **Fond noir pur, zéro bordure** partout (bezel `#0b0c0f` arrondi 22px sur `#000`, touches `#20242c`/`#15171c` **sans bordure**). Couleurs alignées sur le SS.
- **Toutes les touches** animent au hover (rétract `scale(0.9)`), y compris les vides (avant : seules les assignées).
- **Plus de désassignation** : suppression du double-clic-pour-libérer et de la tray « drop to unbind ». Déposer une action sur une touche occupée **échange** les deux (aucune action perdue). Les actions hors board vivent dans une tray fine ; les y déposer évince le résident vers la tray.
- **Retrait de `cycleAspect` (ratio d'image) et `toggleTheater` (mode cinéma)** (demande user). L'event `aniscroll:toggleTheater` n'est plus émis.
- **Icônes refaites** (jugées moches/cassées) : `rateDown/Up` (triangle + badge −/+), `seekBackwardLong/Long` (double-chevron replay/forward-10, distinct des ±5s), `mirror` (2 triangles autour d'un axe), `skipIntro/Outro` nettoyés.
- Vérif visuelle : réplique HTML statique générée depuis les sources (ROWS/defaults/icons) + screenshot headless Edge (le dev server Next ne build pas en local — `@upstash/redis`/`ably` absents, cf. entrées précédentes ; ne PAS `npm install` ces paquets, ça prune des deps hors-lockfile). Rendu conforme au SS.
- Catalogue = **39 actions**. `tsc`/`lint`/JSON propres, defaults sans collision.

---

## 2026-07-05 (suite 3) — Éditeur raccourcis refait « keyboard-only » (design SS) + 4 actions

Retour user : le two-pane (liste à gauche + clavier) ne correspondait pas au SS. Il veut **QUE le clavier**, centré, sans encadré ni liste latérale ; **hover d'une touche = tooltip « Touche : Action »** + la touche **rétrécit** (anim `scale(0.9)`) ; **defaults = exactement ceux du SS** (mêmes icônes sur mêmes touches).

### Refonte [ShortcutEditor.tsx](components/watch/primary/ShortcutEditor.tsx)
- Plein écran, **clavier seul centré** (plus de carte/bordure autour, plus de colonne d'actions à gauche). Barre du haut = titre + Réinitialiser + fermer.
- **Tooltip flottant** au survol (pill noire au-dessus du clavier), **key retract** au hover.
- Drag & drop **touche → touche** pour déplacer une icône ; **double-clic** = libérer. Les actions **non placées** vivent dans une **tray fine sous le clavier** (se cache quand tout est placé ; déposer une icône dedans = retirer). C'est le seul « réservoir » pour rebinder une action absente du board, tout en gardant la vue principale = clavier pur.
- Defaults **calqués sur le SS** (icône par touche : ↺ en fin de row1, theater/subs/PiP/jump/link/loop en row2, brightness/flip/cast/fullscreen/frame-step en row3, screenshot/aspect/prev/next/mute/vol en row4, play sur Espace + rewind/vol/ffwd autour). `skipIntro/skipOutro` **non bindés par défaut** (le SS n'en a pas), draggables depuis la tray.

### 4 actions de plus (demande user)
- **Aller à % (1–9)** : 9 actions `seekPct10…90` → saute à N×10 % de la durée (façon YouTube). Number-row 1–9 par défaut. Icône = barre de progression + digit.
- **Miroir horizontal** (`mirror`) : toggle `transform: scaleX(-1)` sur le `<video>` (indépendant de `cycleAspect` qui, lui, joue sur `objectFit`).
- (rappel itération précédente : `cycleServer`, `copyTimestamp`.) Catalogue = **41 actions**.
- Vérifs : `tsc` propre (hors préexistants), `next lint` 0 warning, JSON valides, pas de collision de touche dans les defaults (script de check).

---

## 2026-07-05 (suite 2) — Raccourcis : éditeur drag&drop, fix décalage menu, 2 actions de plus

Itération sur la feature raccourcis (retours SS du user).

### Éditeur repensé en drag & drop ([ShortcutEditor.tsx](components/watch/primary/ShortcutEditor.tsx))
- Nouveau modèle (demande user, inspiré d'une réf de clavier) : **glisser une action** de la liste **sur une touche** pour l'assigner (avant : clic-action puis appuie-touche). Déposer sur la liste = désassigner ; **double-clic** sur une touche = libérer ; on peut aussi soulever l'icône d'une touche pour la déplacer.
- **Clavier épuré** : plus AUCUNE lettre imprimée sur les touches. Une touche assignée affiche l'icône de son action, sinon vide. Le **nom de la touche s'affiche seulement au survol** (tooltip). Style aligné sur la réf (bezel quasi-noir, touches plates).
- Defaults redistribués sur le clavier à la manière de la réf (icônes éparpillées) dans [keybindings.ts](lib/prefs/keybindings.ts).

### Fix décalage « Lumières d'ambiance » (et toutes les lignes injectées)
- Les rows `.as-menu-row` avaient `padding: 0 12px` alors que Vidstack natif utilise `--media-menu-item-padding: 10px` (vérifié dans `node_modules/@vidstack/.../menus.css` L315) → icône+label poussés ~2px trop à droite vs Speed/Qualité. Corrigé : `padding: var(--media-menu-item-padding, 10px)` dans [globals.css](styles/globals.css).

### Retrait du toggle « Statistiques vidéo » du menu (demande user)
- Plus de ligne stats dans le menu du lecteur ; l'overlay stats s'ouvre uniquement via son **raccourci clavier** (`toggleStats`). La ligne « Configurer les raccourcis » reste.

### 2 actions ajoutées (+ propositions)
- **`cycleServer`** (changer de lecteur) : le player n'a pas la liste des serveurs → il émet un CustomEvent `aniscroll:cycleServer` ; la watch page ([watch/[...info].js](pages/en/anime/watch/[...info].js)) écoute et avance vers le **prochain serveur confirmé** (fallback = liste complète), wrap-around, toast `player.switchedTo`. Même pattern que `toggleTheater`.
- **`copyTimestamp`** (copier le lien horodaté) : copie l'URL courante avec `?t=<sec>` + toast « à 12:34 ». Le player **honore `?t=` au chargement** (prioritaire sur le resume sauvegardé, consommé une fois puis retiré de l'URL via `replaceState`).
- Catalogue = **30 actions** désormais. i18n fr/en (`shortcuts.actions.cycleServer/copyTimestamp`, `stats.timestampCopied/Failed`, `player.switchedTo`).
- Vérifs : `tsc` propre (hors `ably`/`@upstash/redis` préexistants), `next lint` 0 warning, JSON valides.

---

## 2026-07-05 (suite) — Raccourcis clavier configurables + clavier visuel + stats vidéo

Demande user (screenshot d'un clavier physique avec icônes sur les touches) : assigner des touches aux actions du lecteur, même design que le SS, réglable dans le lecteur ET les settings globaux.

### Système de raccourcis (data-driven)
- [lib/prefs/keybindings.ts](lib/prefs/keybindings.ts) : catalogue de **28 actions** (`ShortcutAction`), map `action -> combo` en localStorage (`aniscroll:keybindings`), même pattern que `playerPrefs.ts` (CustomEvent + hook `useKeybindings`). Combos normalisés (`"shift+s"`, `"arrowright"`), helpers `comboFromEvent`/`comboLabel`/`comboToAction`. Defaults sensés (k=play, ←/→=±5s, ↑/↓=volume, m=mute, f=fullscreen, n/p=ep suiv/préc, s/d=skip intro/outro, etc.).
- **Handler central** dans [UniversalPlayer.tsx](components/watch/primary/UniversalPlayer.tsx) : un seul `keydown` en **capture phase** (gagne sur les hotkeys natifs Vidstack → `preventDefault`+`stopPropagation` quand on possède la touche). Ignore les champs de saisie + le blocage watch-party. Dispatcher `runAction(action)` → op impérative sur le `<video>`/player/hls.
- **Piège hooks** : le dispatcher a besoin de helpers définis tard (`subtitleTracks`, `selectSubtitleTrack`, `togglePip`…) donc `runAction` vit après les early-returns iframe. Mais `useRef`/`useEffect` ne peuvent PAS être après un early return (rules-of-hooks). Fix : ref `runActionRef` + `useEffect` déclarés **en haut** (avant tout return), le dispatcher est **publié** dans la ref plus bas (simple assignation, pas un hook). Sur le chemin iframe l'assignation ne s'exécute jamais → ref null → handler no-op (correct : pas de `<video>` à piloter).

### Clavier visuel (overlay) — [ShortcutEditor.tsx](components/watch/primary/ShortcutEditor.tsx)
- Reproduit le SS : bezel quasi-noir, touches sombres, **icône de l'action peinte sur la touche assignée**, tooltip flottant « S : Skip Intro ». Layout QWERTY en data (`ROWS`), touches mortes (Shift/Ctrl) non assignables.
- Modèle d'édition retenu (question au user) : **clic action → appuie une touche**. Liste d'actions groupée à gauche ; cliquer une action « écoute » puis capture la 1re touche (window keydown capture, ignore les modificateurs seuls, Esc annule). Une touche = une seule action (retire le combo des autres actions). Chip du combo + bouton clear + reset global.
- Chargé en **`next/dynamic` ssr:false** (overlay lourd, rare) depuis le lecteur ET les settings. Icônes SVG dans [shortcutIcons.tsx](components/watch/primary/shortcutIcons.tsx).

### Stats vidéo — [VideoStats.tsx](components/watch/primary/VideoStats.tsx)
- Panneau « stats for nerds » : lit le `<video>` + l'instance hls.js (résolution, FPS, bitrate, bande passante estimée, buffer, frames perdues, serveur). Poll ~2 Hz via rAF (pas de `useMediaState` → ne re-rend pas le player). Sibling overlay (survit au fullscreen).
- **Screenshot → presse-papiers** : `captureScreenshot()` dessine la frame sur un canvas → `ClipboardItem` (fallback download si pas de support clipboard-image ; toast d'erreur si canvas tainted = source noCors).

### Entrées + divers
- Bouton « Configurer les raccourcis » dans le menu Settings du lecteur **et** dans Settings globaux (section Lecteur) → même overlay. + ligne toggle « Stats vidéo » dans le menu lecteur.
- Ajout **`prevEpisodeHref`** (le lecteur n'avait que `nextEpisodeHref`) — dérivé de `episodeNavigation.prev` dans [watch/[...info].js](pages/en/anime/watch/[...info].js), passé aux 2 usages `UniversalPlayer` (HLS + iframe).
- Actions directes-only (seek/volume/screenshot/skip) = no-op gracieux sur embeds iframe (megaplay) : pas de `<video>` accessible.
- i18n fr+en (`shortcuts.*`, `stats.*`). Vérifs : `tsc` propre sur les fichiers touchés (seules erreurs = `ably`/`@upstash/redis` manquants, préexistantes), `next lint` 0 warning, JSON valides.

### Graphify (méta)
- Le user avait installé **Graphify** (graphe de connaissance du repo, `graphify query "..."`) pour réduire la conso de tokens. Je ne l'utilisais pas car le hook PreToolUse ne se déclenche que sur `Bash` grep/find, pas sur mes tools `Grep`/`Glob`. → **Mémoire durable ajoutée** ([[graphify]] dans MEMORY.md) : consulter `graphify query` en premier pour localiser du code. CLI v0.8.27, output `graphify-out/` (gitignored).

---

## 2026-07-03 (suite) — Megaplay routé via Worker + synchro AniList ON par défaut avec choix de sens

Deux chantiers indépendants dans la même session.

### Fix : « Megaplay manque souvent alors que la vidéo existe »
- **Cause racine** : `extractMegaplay` ([lib/extractors.js](lib/extractors.js)) fetchait `megaplay.buzz` **en direct**. Or megaplay est **derrière Cloudflare** (vérifié : `Server: cloudflare`, `CF-RAY`), qui 403/challenge les **IP datacenter AWS de Vercel**. → marche en local (IP résidentielle) mais échoue souvent en prod → le chip disparaît. **Exactement la même classe de bug qu'anime-sama**, déjà réglée en passant par le Worker CF.
- **Fix** : helper `fetchMegaplay()` qui route la page embed **et** `getSources` via `fetchViaWorker` (requête depuis le réseau Cloudflare → passe), avec **fallback fetch direct** si le Worker est absent/injoignable (dev local). Le Worker met déjà le bon Referer `megaplay.buzz` ([worker/src/index.js](worker/src/index.js) `detectReferer`) et repasse le JSON verbatim — pas besoin de `X-Requested-With` ni de Referer par-requête (vérifié en live à travers le Worker).
- **Commentaires périmés corrigés** : (1) la route `/stream/ani/<aniListId>` n'est **pas** morte (répond en <0,5 s, vrai fallback — testé Frieren ani/154587) ; (2) la page ne **410 plus** sans Referer (renvoie 200). Le « file not found » de megaplay est un **200 avec `<title>Error - MegaPlay</title>`** → le check HTML existant le rattrape même à travers le Worker (le Worker ne wrappe pas ce cas en erreur).
- **Rien d'autre en cause** : routage MAL→AniList, regex `data-id`, `episode`/`aniId` par-entrée envoyés par le client = tous corrects. Aucun changement serveur/client nécessaire. **Le Worker doit être déployé** (il l'était déjà) pour que le fix prenne effet en prod.
- Vérifié end-to-end en forçant le chemin Worker : routes MAL + AniList résolvent (1 stream + 9 pistes de sous-titres), épisode inexistant → `file not found`, fallback direct OK.

### Feature : synchro AniList activée par défaut + choix de sens (au lieu du message d'écrasement)
- **Demande** : (1) sync ON par défaut quand l'utilisateur se connecte, (2) remplacer le message « votre liste va être écrasée » par un **choix de sens** — soit AniList écrase le local, soit **le local est poussé vers AniList** (ajoute les anime du site), (3) **toast** de confirmation à la connexion (style « Entrée de liste enregistrée »).
- **Nouveau sens `local → AniList`** : `fullSyncToAniList()` ([lib/list/syncEngine.ts](lib/list/syncEngine.ts)) pousse chaque entrée locale via `SaveMediaListEntry` (ajoute OU met à jour). **Ne supprime jamais** rien côté AniList (les entrées présentes seulement sur AniList sont laissées telles quelles) — c'est bien « ajouter ma liste du site », pas un remplacement. Séquentiel (1 mutation à la fois) pour rester sous la limite AniList (90 req/min), best-effort par entrée, patch du cache client au fil de l'eau.
- **Popup au 1er login** (choix retenu via question) : composant réutilisable [SyncDirectionModal](components/shared/SyncDirectionModal.tsx) à 2 boutons (« Utiliser ma liste AniList » = hard-override / « Utiliser ma liste AniScroll » = push). Piloté par `SyncBootstrap` dans [_app.tsx](pages/_app.tsx), **placé DANS `<SessionProvider>`** (sinon pas de `useSession()` — `MyApp` est au-dessus du provider).
- **Garde anti-nag** : nouveau flag `directionChosen` dans [syncPrefs.ts](lib/prefs/syncPrefs.ts). `enabled` passe à `true` par défaut (inoffensif pour les invités : `getAniListSession` renvoie `null` sans token). **Piège évité** : le resync de fond de `_app` (pull AniList→local, non-destructif mais overriding) est **gaté sur `directionChosen`** — sinon un nouvel utilisateur avec une liste locale la perdrait avant d'avoir pu choisir « pousser vers AniList ». `cancel` compte comme répondu (sync reste ON, aucun reconcile) pour ne pas rouvrir à chaque navigation.
- **Toast** : `toast.success` avec `description` (supporté par sonner 1.0.3) — titre « Synchronisation AniList activée » + sous-ligne. Même style que le screenshot fourni.
- **Settings** : le toggle master ouvre désormais le même `SyncDirectionModal` (au lieu du confirm à sens unique). Clés i18n `confirmTitle/Body/Enable` supprimées, ajout de `pushed/enabledToast/enabledToastDesc/directionTitle/directionBody/dir{From,To}{Title,Desc}` (fr + en).
- Vérifs : `tsc --noEmit` OK, `next lint` OK sur les fichiers touchés, JSON fr/en valides. Flux runtime non piloté (gated derrière l'auth AniList réelle) — logique/types/lint validés.

### Itération 2 — miroir strict, 3ᵉ option, popup = activation, déconnexion (retours user)
- **Bug du statut fantôme** (screenshots user) : le Hero affichait « Re-visionnage » (liste **locale**) alors que l'éditeur affichait « Pas dans la liste » (cache **AniList**). **Cause racine** : `fullSyncFromAniList` (resync de fond non-destructif) **conservait les entrées local-only** (absentes d'AniList) — une entrée `REPEATING` locale périmée survivait et contredisait AniList.
- **Fix « miroir strict »** (choix retenu via question) : quand sync est ON, AniList est **la seule source de vérité**. Les entrées local-only sont désormais **abandonnées** au resync (plus de carry-over lignes 155-158). La progression locale en avance reste défendue via `reconcileEntry` **mais uniquement** pour les anime présents aussi sur AniList (pas de « progression hors-ligne » pour un anime jamais sur AniList). L'entrée fantôme existante est purgée au prochain resync de fond. On **garde** le local comme cache résilient (offline) — il ne peut simplement plus contredire AniList.
- **3ᵉ option « Ne pas synchroniser »** : `SyncDirection` devient `"fromAniList" | "toAniList" | "off"`. Bouton dans le modal + gestion dans `_app` et `settings`.
- **Revirement : la popup EST l'activation** (avant : auto-`enabled:true` + toast dès la connexion, puis popup). Désormais le 1er login **ouvre la popup sans rien activer** ; choisir un sens active la sync (+ toast), « Ne pas synchroniser » la laisse off. → `DEFAULT_SYNC_PREFS.enabled` repasse à **`false`** (avant `true`) : plus aucune sync silencieuse pour un invité/indécis, et « off » devient un choix collant. Le `directionChosen` est ce qui gate le resync de fond (inchangé).
- **Déconnexion → sync OFF** : l'effet de `SyncBootstrap` détecte `!isConnected` et remet `enabled:false` **+ `directionChosen:false`** (reset) → une reconnexion re-pose la question. Écriture gardée (`if p.enabled || p.directionChosen`) pour ne pas spammer un `storage` event à chaque render, et no-op pour un invité pur.
- **Piège** : `SyncBootstrap` vit **dans** `<SessionProvider>` (déjà le cas) et l'effet ne dépend plus de `t` (retiré des deps une fois le toast déplacé hors de l'effet).
- Vérifs : `tsc --noEmit` OK, `next lint` OK, JSON valides.

---

## 2026-07-03 — Player : autoplay fiable (multi-lecteurs) + bouton play one-shot + icônes OP/ED + menu uniformisé

Session de debug guidée par les logs console du user (captures d'écran successives). Le fond `UniversalPlayer.tsx`.

### Autoplay — la bonne stratégie et les vrais pièges
- **Merge distant conflictuel** au départ : `origin/dev` avait déjà `e4f1025`/`138a59e` (autoplay unmuted-first + fallback muted + gros bouton play). Résolu en **gardant la stratégie distante** + y greffant le fix remount (résolution live de `playerEl`, jamais capturé une fois).
- **Ordre CRUCIAL = muted-first, PUIS unmute** (pas l'inverse). Le piège : sans user-activation, Chrome n'émet **pas** de `NotAllowedError` sur un unmuted-first — il **résout `play()` puis PAUSE** l'élément (message console *« Unmuting failed and the element was paused because the user didn't interact… »*). Donc le `catch(NotAllowedError)` ne fire jamais → on croit jouer alors que c'est en pause. → On joue **muté** (toujours accepté, jamais pausé), puis on tente `muted=false`, et si `video.paused` repasse à true (mitigation, **asynchrone** — vérifier après 2 `requestAnimationFrame`), on re-mute + relance + `unmutePending` (unmute au 1er geste).
- **Bug « change de lecteur → pas d'autoplay »** : l'effet marquait `started=true` dès `!video.paused`. Or un `play()` en vol sur un élément `readyState:0` reporte `paused=false` un instant → faux positif → l'`AbortError` (« play() interrupted by a new load », swap de source hls.js sur fallback Sibnet) n'était jamais rejoué. **Fix** : ne latch `started` que si `!paused && readyState>=2` (frame réelle). L'`AbortError` ne latch rien → le poll/events rejouent sur la nouvelle source.
- **Bug « activer l'autoplay en cours ne lance rien »** : la garde `currentTime>1 → return` bloquait une vidéo **en pause** que le user venait d'activer. **Fix** : la garde ne s'applique plus qu'à une vidéo **qui joue déjà** (`currentTime>1 && !video.paused`). Une vidéo en pause au-delà de 1s = demande de lancement légitime.
- **Poll auto-réparant** : un seul `setInterval` (100ms, plafond ~10s) qui, à chaque tick, (re)bind les events `canplay/loadeddata/loadstart` sur le **`<video>` courant** (pas le conteneur Vidstack, recréé au switch) et rappelle `tryPlay`. Guard `inFlight` pour ne pas chevaucher les `play()`. Court-circuit des sources **iframe/embed** (`streamData.iframe` sans clientExtract vidmoly) : pas de `<video>` à piloter, l'autoplay dépend du `allow` de l'iframe (megaplay marche seul).
- **Diagnostic** : `NEXT_PUBLIC_DEBUG_SOURCE=1` dans `.env.local` (gitignored) active `dwarn`. Pour du debug ponctuel j'ai utilisé des `console.log` inconditionnels colorés `[AP]` — **retirés avant push**. Les `dwarn` sont client-side (console navigateur), pas dans le log du dev server.
- **« Ne marche pas pour tous les lecteurs »** : diagnostic par logs = ce n'est PAS l'autoplay. vidmoly → `play() OK` avec son ✅. Certains (mewstream/sibnet) → **flux 403 / hlsError** = le CDN refuse le stream, pas de vidéo à lancer. **Chantier séparé** (extraction de source), hors autoplay.

### Bouton play central — one-shot
- Ne s'affiche QUE si **autoplay OFF** (`if (autoplay) return null`) — avec autoplay ON la vidéo part seule.
- **One-shot** : latch `everStarted` (via `useEffect` sur `!paused`) → une fois la lecture commencée, le gros bouton disparaît **définitivement** ; les pauses suivantes utilisent le petit play/pause en bas à gauche. (Avant : réapparaissait à chaque pause.)

### Icônes OP / ED (menu Automatisation)
- Les lignes « Passer l'intro/outro » partageaient l'icône `fast_forward`. Remplacées par des **badges OP / ED** (concept #3 choisi par le user via artifact de 5 propositions) : `<rect>` arrondi outline + `<text>` monogramme, `currentColor` (passe accent quand actif).
- `SettingsToggleRow` gagne une prop optionnelle **`iconNode`** (SVG multi-éléments) en plus de `iconPath` (single path). `iconNode` prime. **Labels inchangés** (demande explicite du user).

### Menu Settings — uniformisation + fix ambient
- **Lignes injectées trop petites/serrées** vs items natifs (Vitesse/Qualité) : le `style` inline ne reprenait pas la hauteur/padding/font-size natifs. **Fix CSS** : classe `.as-menu-row` (globals.css) pinnant `min-height: var(--media-menu-item-height,40px)`, `padding: 0 12px`, `font-size: var(--media-menu-font-size,15px)`, appliquée à `SettingsToggleRow`/`SettingsActionRow`/`SettingsSubmenuRow`/`SettingsSubmenuHeader`.
- **« Lumières d'ambiance » disparaissait en sous-menu Automatisation** : il n'était rendu que dans la branche `else` (menu principal), et le sous-panneau remplace toute la liste. **Fix** : « Lumières d'ambiance » désormais **épinglé en tête du sous-panneau** aussi (rendu dans la branche `automationOpen` avant le header retour).

---

## 2026-07-02 (suite 3) — Player : gros bouton play central + autoplay

- **Bouton play central** (`CenterPlayButton` dans `UniversalPlayer.tsx`) : visible quand
  `paused && canPlay`, sibling du `<MediaPlayer>` (comme `SkipOverlay`), z-index 15, container
  pointer-events-none / bouton pointer-events-auto. Clic = **démarre AVEC son** (unmute sauf mute
  intentionnel). Style : 56px, fond accent `#E94560` + glow (comme les boutons play de l'app) —
  1re version (80px, cercle noir translucide) jugée hors-style + trop grosse par le user.
- **Autoplay — itérations** :
  - v1 : `muted=true` puis `play()` → toujours OK mais « play et mute » (rejeté).
  - v2 : unmuted-first, **pas de fallback muted** → sur navigateur qui bloque, la vidéo **ne
    démarrait pas du tout** (rejeté : « ne lit pas la vidéo automatiquement »).
  - **v3 (retenu)** : unmuted-first → si `NotAllowedError`, **fallback MUTED** (toujours autorisé,
    la vidéo démarre) → **unmute au 1er geste** utilisateur (pointerdown/keydown/touchstart, capture
    +passive, ne perturbe pas le toggle Vidstack). Mute intentionnel respecté. Latch `started` pour
    ne pas relancer à chaque re-buffer.
- **Pourquoi pas l'attribut HTML `autoplay` ?** (question user) : même politique navigateur (bloqué
  ou muet sans geste/MEI, exactement comme `play()`), et il fire avant que hls.js n'ait attaché la
  source → déclenche la mitigation « Unmuting failed » de Chrome qui laisse le player en pause (déjà
  documenté ligne ~3199 : on ne passe PAS `autoplay` à Vidstack). L'approche JS fait strictement
  mieux (muted-fallback + unmute-au-geste, impossible avec l'attribut seul).

---

## 2026-08-21 — Vignette d'épisode sur ouverture noire (règle définitive)

**Règle** : première frame noire → la vignette TMDB/Simkl couvre la vidéo (et l'ambient
l'échantillonne) ; première frame non noire → elle reste, telle quelle. Rien d'autre.

Trois versions rejetées avant celle-ci, toutes pour la même raison — la mesure répondait avant
d'être fiable, ou pas du tout :
- **balayage jusqu'à 3 s** (`BLACK_SCAN`, supprimé) : cherchait plus loin dans le fichier une image
  « qui ferait l'affaire ». One Piece s'ouvrait donc sur son logo, une image que personne n'a
  demandée. La règle ne parle que de la PREMIÈRE frame.
- **couvrir au pari quand le canvas est teinté** (sibnet, `noCors`) : posait la vignette sur de
  vraies images. Le pari inverse (ne jamais couvrir) laissait un rectangle noir sans ambient.
- **verdict pris à `readyState >= 2`** : décodable ≠ peinte. Lecture noire prématurée → vignette
  posée → vraie frame → vignette retirée. Le défaut le plus visible.

**Ce qui tient** : un noir doit être mesuré DEUX fois à 300 ms d'écart avant de couvrir ; une image
claire tranche du premier coup ; le verdict ne bascule qu'une fois. Sur un flux `noCors`, la
question est posée à une copie du fichier passée par `proxy.aniscroll.com` (qui répond CORS) dans un
`<video>` jamais attaché au document, coupé dès la première image lue, verdict gardé en session sous
le chemin du fichier. Le flux joue toujours en direct — le proxy ne sert qu'à la mesure.

**Mesure de contrôle** (ffmpeg, frame 0, 16×9, luminance Rec.709 — le calcul du player) :

| titre | lecteur | luma | verdict |
|---|---|---|---|
| One Piece ep1 | sibnet (direct / via proxy) | 0.0 / 0.0 | vignette |
| One Piece ep1 | ansembed VF + VO (acao=`*`) | 0.0 | vignette |
| Solo Leveling S2 ep1 | sibnet | 168.6 | frame gardée |
| Solo Leveling S2 ep1 | ansembed VF | 168.1 | frame gardée |
| Solo Leveling S2 ep1 | ansembed VO | 0.0 | vignette |

La copie proxifiée rend exactement la même valeur que le flux direct : c'est ce qui rend la sonde
légitime. sendvid / embed4me / uqload / callistanise ne servent pas ces deux titres.

### Puis : ce qui la rendait lente (même jour)

La règle était juste, la vignette arrivait trop tard. Trois attentes se cumulaient, toutes
évitables :

1. **L'image ne se téléchargeait qu'au montage du lecteur**, donc *après* la résolution du flux.
   Son adresse est pourtant connue dès la liste d'épisodes → `<link rel="preload" as="image"
   fetchpriority="high">` en `<Head>` de la page /watch, plus le `fetchpriority` + `decoding="sync"`
   sur le `<img class="as-poster">` lui-même.
2. **La sonde attendait le lecteur** pour constater ce qu'on savait déjà : un flux `noCors` est
   teinté d'avance. Elle part maintenant dès que l'adresse du flux est connue, sans passer par
   l'élément du lecteur — ses ~2,5 s courent *pendant* le chargement. D'où la séparation en deux
   effets (sonde / lecture directe) : la sonde ne redémarre plus quand `playerElState` apparaît.
3. **Le verdict mourait avec la session.** Une ouverture ne change pas : il est gardé en
   `localStorage` sous le chemin du fichier (la query est signée), un seul enregistrement JSON
   plafonné à 300 entrées. Revoir un épisode pose la vignette instantanément et ne tire plus un
   octet du proxy — ce qui règle aussi la concurrence sonde/lecture sur le même CDN.

---

## 2026-09-21 — Megaplay : rendre notre lecteur aussi sur les films

Suite directe du 20/09. La veille, l'extraction megaplay avait été rétablie en lisant le répertoire
du flux sur le chemin d'une piste de sous-titres (`<base>/subtitles/…` → `<base>/master.m3u8`). Ça
couvrait les séries. Ça ne couvrait pas les films : `getSources` leur rend `"tracks":[]` — vérifié
sur *Your Name* (id 41551) — donc aucun répertoire à dériver, donc repli sur l'encadrement de leur
page. D'où le rapport : « sur certain il reste leur video player ».

**Cinq chemins essayés avant d'ouvrir `enc`**, tous mesurés, tous sans issue :

| piste | résultat |
|---|---|
| `stream/getSourcesNew` (leur client réécrit `getSources` vers lui) | même réponse |
| `data-realid=57910` au lieu de `data-id=41551` | **autre fichier** |
| cookies + `Referer` + `X-Requested-With` d'un vrai navigateur | même réponse |
| md5 de l'id / de l'idMal pour reconstituer le répertoire | aucune correspondance |
| toute URL de CDN présente dans leur page embed | aucune |

Le `data-realid` est le piège à retenir : il **répond**, et c'est précisément ce qui le rend
dangereux. Son `intro`/`outro` (0–60 / 1467–1532) décrivent un épisode de ~25 min là où le fichier
demandé est un film de 1 h 46. S'en servir aurait servi la mauvaise vidéo sans aucun signal d'erreur.

**Ce qui restait, `enc`** — et la phrase écrite la veille à son sujet était fausse. Il ne protège pas
« que le `?token=` » : il porte l'URL entière et rien d'autre.

```
{"file":"https://<cdn>/anime/<hash série>/<hash fichier>/master.m3u8"}
```

Clef et IV sont **écrits en clair** dans leur `lib/newclient.min.js` servi publiquement : AES-256-CBC,
clef `i?LMTAx0Q6,:}50U` complétée de zéros à 32 octets par leur propre `O(a, 32)`, IV
`W0;27ToaUpl_P%'c`, base64url. De l'obfuscation, pas un contrôle d'accès — rien n'est authentifié,
rien n'est payé, et le master répond 200 sans jeton.

Leur bourrage n'est pas du PKCS#7 valide (octets `0x06` en queue d'un bloc plein) : `setAutoPadding(false)`
et coupe sur la dernière accolade, sinon `final()` jette sur un déchiffrement pourtant correct.

**Vérification, trois fichiers :**

| fichier | `enc` | dérivation par `tracks` |
|---|---|---|
| Mushoku ep1 (177685) | nexabloom/611a…/b2da… | **identique** |
| Mushoku ep7 (178630) | nexabloom/611a…/e9b1… | vyrnex/611a…/e9b1… (autre miroir) |
| Your Name (41551) | nexabloom/d3d9…/4406… | *aucune piste* |

**Trois crans, du plus précis au plus dégradé** : `enc`, puis la dérivation par `tracks`, puis
l'encadrement. Les deux premiers sont vérifiés **tour à tour** contre le Worker, parce qu'ils ne
rendent pas toujours le même miroir (ep7 ci-dessus) et qu'on a déjà vu un miroir rendre un 404
transitoire (`tx-02.tyrionx.top`, 20/09). Le jour où la clef changera, le déchiffrement rendra du
binaire, `JSON.parse` jettera, et on retombera sur la dérivation sans rien casser.

**Piège de diagnostic, coûté une fausse piste ce jour-là** : après le déploiement du 20/09, les
épisodes 1 et 7 répondaient encore `{"iframe": …}` alors qu'un épisode jamais demandé rendait bien
`streams`. Ce n'était pas un bug d'extraction mais le cache Redis (`SOURCE_CACHE_TTL_S` = 20 min),
qui survit aux déploiements. Il n'existe aucun paramètre de contournement sur cette route : pour
juger une correction, interroger un épisode **froid** et lire `X-Vercel-Cache: MISS`.

## 03/10/2026 — Ambient lights : prolongement de l'image + réglage du flou

Le halo n'est plus une copie agrandie ×1,3 floutée de 72 px : c'est l'image qui **continue** au-delà
du lecteur (rendu des extensions « Ambient light for YouTube », principe repris, code réécrit).
32 copies opaques emboîtées de ×1 à ×1,4, peintes de la plus grande à la plus petite : chaque anneau
visible montre la bande extérieure de l'image, donc un point du halo prend la couleur du bord le plus
proche dans sa direction. Un masque (deux dégradés en intersection) éteint la lumière vers l'extérieur.

Flou réglable dans Paramètres du lecteur (ligne « Flou », 0-100 px, `ambient_blur` en localStorage),
**8 px par défaut**. `saturate` suit le flou (1 → 1,8 à 94 px) : sur-saturer un halo presque net
casserait la continuité au bord du lecteur. Pourquoi l'ancienne copie unique ne pouvait pas descendre
en flou : au bord du lecteur elle montre l'image à 1/1,3 de sa position → cassure nette.

Même jour, retouches : le curseur quitte le menu du lecteur pour **Paramètres › Lecteur vidéo**
(sous l'économie de données), défaut **20 px** au lieu de 8 — à 8 px on voit les traînées radiales
du bord, c'est le rendu brut du procédé, pas celui de la capture de référence qui est floutée.
Fondu extérieur en courbe (0,45 aux deux tiers de la bande) au lieu d'une rampe linéaire.

Deuxième retouche (« moins pixelisé, pas ce rendu-là ») : lu les réglages par défaut de l'extension
de référence (`settings-config.js`) — `edge` 12 (copies espacées de 12 %), `spread` 17, `blur2` 30
(≈ 60 px écran pour un lecteur de 700 px), saturation 100. Donc **peu de copies, grosses, et
franchement floutées** — pas 32 anneaux fins. Passé à 4 anneaux (pas de 10 %), canvas 480×270
au lieu de 320×180 (le ×5 laissait voir les pixels), défaut **50 px**, saturation 1 → 1,4.

Troisième retouche : débord ramené de ×1,4 à **×1,2** (10 % de chaque côté, 2 anneaux). À ×1,4 la
lumière couvrait toute la NavBar ; l'extension de référence ne déborde que de 17 % au total.

Quatrième point, pas un bug de rendu : capture de Luc nette alors que la sonde
`ambient-probe.mjs` (profil neuf, donc défaut 50 px) montre un halo doux sur la même page. Son
navigateur gardait une valeur d'essai (8 ou 20 px) dans `ambient_blur`. Clé passée à
`ambient_blur:v2` pour que tout le monde reparte du défaut.

Cinquième version, « reprends exactement leur code » : rendu de l'extension porté en Canvas 2D avec
ses défauts (`edge` 12, `spread` 17, `innerStrength` 2, `spreadFadeStart` 15, `spreadFadeCurve` 35,
`blur2` 30). Ce qui faisait vraiment la différence avec mes essais : l'image source réduite à
~128 px (192/256 si flou < 20/10), qui ôte tout détail avant l'agrandissement ; le pas vertical
multiplié par largeur/hauteur (même débord en px sur les 4 côtés, une seule copie visible hors du
lecteur) ; l'ombre en courbe appliquée AVANT le flou ; le flou proportionnel à la hauteur du lecteur
(flou × 1,275 × H / 512). Pas leur WebGL : `texImage2D` refuse un flux cross-origin sans CORS, que
`drawImage` accepte. Réglage passé sur leur échelle 0-100 (`ambient_blur:v3`, 30 par défaut).

Sixième version (référence à flou 0 fournie par Luc) : à 0, leur rendu montre des **traînées
continues** du bord de l'image, pas une seconde copie. Notre portage aux défauts (une seule copie à
×1,12 hors du lecteur) recopiait l'image décalée — sous-titre dupliqué sous le lecteur. Passé à
**128 copies emboîtées** (leur `edge` minimal, débord 18 % de la largeur), construites en 7 dessins
doublés : le tampon redessiné agrandi de f^(2^j) derrière lui-même. Chaque anneau ne montre plus
qu'~1 px du bord → étirement radial continu. Flou par défaut à 0 le temps des essais.

Septième et dernière décision de Luc : retour au portage fidèle de leurs défauts (`88a9decd`,
une copie à ×1,12/×1,21 hors du lecteur), la version à 128 copies abandonnée. Flou **5 par défaut
et minimum** (`AMBIENT_BLUR_MIN` dans watchPageProvider, curseur borné à 5) : à 0, la copie agrandie
se lit comme une seconde image.

Huitième version, demande explicite de Luc (« je veux le même code ») : leur moteur de rendu est
**copié sans modification** dans `lib/vendor/youtube-ambilight/` (MIT, commit `2207e621`) —
`projector-webgl.js`, `projector-2d.js`, `projector-shadow.js`, `canvas-webgl.js`, `generic.js`,
avec `LICENSE`. Seuls `sentry-reporter.js` (console) et `storage.js` (localStorage) sont remplacés.
`components/watch/primary/ambilightEngine.ts` joue leur orchestrateur : `updateSizes`,
`resizeCanvasses` et la boucle de dessin repris à l'identique. WebGL d'abord ; leur projecteur 2D
dès qu'un flux cross-origin sans CORS fait lever `SecurityError` à `texImage2D`. Flou 5 (défaut et
minimum).

Réglages recopiés du panneau de l'extension de Luc (capture du 03/10) : `spread` **100** (défaut 17),
`resolution` **400** (défaut 100), 60 images/s, flou 5, mode avancé désactivé (le reste par défaut).
L'écart restant : nos flux cross-origin sans CORS passent par leur projecteur 2D, YouTube par le
WebGL — l'en-tête CORS sur le proxy n'est pas posé, en attente de l'accord de Luc.

Pourquoi c'était encore leur 2D : pas le flux (Ansembed est servi avec CORS), mais la **vignette**
d'avant-play, chargée exprès sans `crossorigin` (CDN sans CORS). WebGL la refusait au premier
dessin et la façade basculait en 2D pour toute la lecture. Verdict WebGL désormais **par source**
(`webGLFor.video` / `webGLFor.poster`) : la vignette peut passer par le 2D, la vidéo revient au WebGL.

Neuvième point, annulé : le défaut à 30 (`5465a4b8`) est revenu à 5 — l'extension de Luc est bien
à 5 %. Moteur, géométrie, tampon, shader et chemin de dessin relus contre `ambientlight.js` : identiques.
L'écart restant doit venir des réglages avancés de son extension (masqués, mais actifs même mode
avancé coupé) — export de ses réglages demandé.

Dixième point, la cause : export des réglages de l'extension de Luc → **`edge` 2** (défaut 12),
réglage avancé masqué mais actif. Pas de 2 % entre niveaux : 53 anneaux au lieu de 11, chacun ne
montre qu'un liseré du bord → la lumière s'étire en traînées continues (le cimier du chevalier monte
dans l'en-tête), au lieu d'une copie agrandie de l'image. Le reste de l'export (`headerShadowSize`,
`headerImagesOpacity`, `videoShadowSize`, `theme`) ne touche que la page YouTube.

Menu du lecteur : la ligne « Lumières d'ambiance » devient un sous-menu (chevron, comme
Automatisation ; indice « Désactivé » quand elles sont coupées). Dedans : l'interrupteur et un
curseur « Flou » (5-100, même valeur que Paramètres › Lecteur vidéo). Le curseur arrête clics et
touches : le menu Vidstack lit les flèches pour sa navigation et volait celles du curseur.

Retouches du sous-menu (captures de Luc) : le curseur « Flou » tient sur UNE ligne (icône, libellé,
curseur, valeur) — sur deux lignes la rangée dépassait la boîte que Vidstack a mesurée pour le
menu et chevauchait « Vitesse ». La ligne « Lumières d'ambiance » du menu principal porte un
interrupteur avant le chevron (`toggle` de `SettingsSubmenuRow`) : la pastille bascule sur place, le
reste de la ligne ouvre le sous-menu.

Le sous-menu ambient cachait la ligne « Automatisation », alors qu'Automatisation garde « Lumières
d'ambiance » épinglée au-dessus. Les deux lignes d'entrée sont désormais partagées
(`ambientMenuRow`, `automationMenuRow`) : chaque sous-menu garde la ligne de l'autre à sa place, et
on passe de l'un à l'autre directement.

Flou par défaut passé à **20** (`AMBIENT_BLUR_DEFAULT`, demande de Luc), minimum toujours 5. Clé
`ambient_blur:v4` : les valeurs d'essai de la v3 auraient masqué le nouveau défaut.

## 31/10/2026 — Parite anime-sama : les lignes qui servent le panneau d'UN AUTRE anime

**Signale par Luc :** Cyberpunk: Edgerunners 2 (195539) jouait la saison 1 en VF. La ligne VF pointait `cyberpunk-edgerunners/saison1` (la saison 1, 120377) — meme nombre d'episodes (10), le verificateur par comptage passait. La VOSTFR etait juste.

**Deux trous :**
1. **Fiches anime-sama sans lien AniList (20 sur ~1 400) ignorees par la parite** (`cyberpunk-edgerunners-2` en faisait partie). copie.mjs les ancre maintenant par TITRE (`titreOeuvre` + `titreAlter`) : un seul anime AniList portant exactement l'un des titres, ET un format compatible (`dreamland`, serie, tombait sur le film DREAMLAND de 2018 — rejete). Resultat : 1 fiche ancree ; les autres sont occidentales (Arcane, Castlevania, Korra…), absentes d'AniList.
2. **Rien ne voyait une ligne servant le panneau d'un autre anime** quand son propre anime n'a pas d'attente. parite.mjs : « usurpees » = ligne verified/heuristic qui pointe EXACTEMENT (fiche, saison, decalage) le panneau attribue a un autre id. Retiree (`absent`, note `parite:panneau-de-…`, 30 j) si le proprietaire vient d'un alignement complet ou si les deux animes n'ont aucune relation AniList ; sinon signalee seulement (lien de fiche douteux : bungou-stray-dogs -> « Wan! »).

**Applique :** 195539 VF corrigee ; **104 lignes retirees** (Frieren x5, Code Geass x5, Horimiya, One Piece, SNK, Working, White Album, HxEros servant Super Crooks, Heibai Wushuang servant Ookami Shoujo…) ; 5 a examiner (BSD x2, Sailor Moon x2, SAO).

## 31/10/2026 — voir-anime : ancre par EMPREINTE, audit complet des 6 752 pages

**Crainte de Luc :** des pages rattachees au mauvais anime AniList (rattachement par titre).

**Ce que voir-anime expose :** AUCUN identifiant (ni AniList ni MAL ; API WordPress fermee, JSON-LD Yoast sans id, jaquettes chez eux). Mais son bloc de metadonnees est recopie d'AniList : Native / Romaji / English / French, type, statut, studios, nombre d'episodes, debut, fin, genres. Pieges mesures : leurs DATES sont souvent fausses de quelques jours a semaines ; leurs suites sont renommees (« X 2 » pour « X 2nd Season ») ; leur nombre d'episodes est le leur (cours fusionnes : SNK 3 = 22) ; leur type est approximatif.

**tools/voir-anime/empreinte.mjs** (utilise par copie.mjs chaque nuit) : titre exact obligatoire (sinon : meme base + meme saison, ou parenthese d'homonymie AniList « (TV) », ou sous-titre — ces deux-la exigent la date au jour pres ; un titre exact passe toujours avant un approche). Preuves : debut (±1 j : 3, ±45 j : 1), episodes egaux (2), studio (2), fin (1), type (1), natif (1). Contradictions : serie de plus de 3 episodes contre film ; debut a plus de 400 j ; annee seule (AniList) a plus d'un an. Retenu : score ≥ 4, deux preuves differentes hors titre, 3 points d'avance.

**Audit (tools/voir-anime/audit-ancres.mjs, candidats en cache, `--rejouer`) :** 6 328 ancres confirmees, 1 corrigee (Wave!! TV etait sur le film), 1 perdue (OVA Utawarerumono, ambigue, 0 episode vivant), 250 gagnees (Kingdom 2/3/5, 3-gatsu no Lion 2, Vampire Miyu (TV), Mushoku Tensei 3…), 172 sans ancre (series occidentales sans titre romaji, recaps absents d'AniList). Applique.

**Controle independant :** anime-sama porte un vrai lien AniList ; 664 fiches au meme slug : 623 d'accord, 11 desaccords ou la page voir-anime parle d'UNE version (HxH 1999, Berserk 2016, Fruits Basket 2001…) et l'ancre est juste, la fiche anime-sama pointant la franchise.

### 31/10/2026 — voir-anime : controle des lignes sur la page d'un autre anime

`tools/voir-anime/parite.mjs` releve chaque nuit les lignes `voiranime` servies
dont la page est ancree sur un AUTRE id et que l'alignement n'attend pas, et les
retire (`--corriger`, note `parite:page-de-<id>`, 30 j). Exception : page
fusionnee (plus d'episodes que son ancre) portant une suite de sa chaine SEQUEL ;
`manuel` et pages sans ancre non jugees. Verifie : il retrouve exactement les 16
lignes retirees a la main (Blade/Fate UBW, Petit Clover/Black Clover, suites sur
pages saison 1…) et garde les 5 legitimes. Le code de sortie compte ces lignes.

## 2026-11-01 — player_map anime-sama : ~60 liens vers le panneau d'un autre anime

Signale par Luc : le remake de Spice and Wolf (145728) ne servait rien chez
anime-sama — lie a `saison1hs`, inexistant ; le remake est `saison3`. En
cherchant les cas semblables : `parite.mjs` ne voit que les saisons qu'il sait
ALIGNER (2 230 / 3 042), le reste n'etait jamais controle. Methode qui a marche :
croiser le nombre d'episodes AniList avec celui du panneau ET son `libelle`
(as_panneau), ~100 suspects, la plupart legitimes (parties AniList reunies).
Vrais faux, corriges par `tools/player-map/correctifs-2026-11-01.mjs`
(idempotent, la cible n'est ecrite que si le panneau existe dans la langue) :
- mauvaise saison : Kenshin 2023 -> serie 1996, Monogatari Off & Monster ->
  Second Season, Sailor Moon Crystal -> 1992, Gundam 08th/Origin -> Gundam 00,
  Inazuma GO Galaxy/Chrono Stone, Nanatsu no Taizai S2-S4 -> saison 1, Gintama
  (°, Enchousen, Porori, Shirogane), Pokemon XY&Z, Link Click Bridon,
  Slime Diaries, Ginpachi-sensei, BSD Wan! ;
- partie 2 servie depuis l'ep. 1 : Re:Zero S2, SAO WoU, JoJo Stone Ocean et
  Stardust Egypte, Saint Seiya Hades Inferno ;
- passes `absent` (anime-sama ne l'a pas, on servait autre chose) : AIR ->
  Air Gear, Conan Hanzawa, Sword Art Offline, LoGH Neue These, Dragon Warrior,
  Saint Seiya x5, courts K-ON/Euphonium/Amagi/Yuyushiki/Shana/Petit Clover...
`sourceCacheKey` -> v16 (les mauvaises URL sont gardees chaudes en Redis).
Laisses tels quels, a trancher : Danganronpa 3 (deux arcs sur un panneau
entrelace), Haruhi 2006 (ordre de diffusion vs chronologique), Bookworm S3,
Slime S2 partie 2 (25 ep. VOSTFR / 26 VF, decalage incertain).

## 2026-11-01 — La qualite d'abord : fin du depart en 480p

Demande de Luc : « prioriser la qualite, pas de 480p pour charger plus vite ».
La regle « partir bas, monter tout de suite » (20/09) est abandonnee :
- `startEstimate` (lib/watch/hlsBandwidth.ts) renvoie une estimation tres haute :
  hls.js part du niveau max, et le prechauffage (`pickStartVariant`) chauffe la
  meme variante ;
- le `startLevel: 0` de Megaplay et Vidmoly (voir-anime) est retire ;
- `plancherQualite` pose `minAutoBitrate` au manifeste : l'ABR ne descend plus
  sous 720p (niveau max si le maitre n'a pas de 720p).
Prix accepte : premiere image plus lente sur les CDN lents (Megaplay ~1 Mb/s,
segments Vidmoly de ~9 Mo), et risque de rechargements si la connexion ne suit pas.

## 2026-12-10 — Page de lecture instantanee, lecteurs par episode en base, seed anizone

- **Seed anizone** : mort a chaque passage depuis le 08/12 16:38 UTC sur une
  ecriture Turso (`UND_ERR_SOCKET`, toujours ~242 Ko envoyes, phase `suites`).
  L'erreur n'etait pas attrapee : un episode tuait tout le passage, toutes les
  heures. Elle arrete maintenant la serie seule, apres une seconde tentative ;
  brotli en qualite 9 au lieu de 11 ; taille journalisee au-dela de 150 Ko.
- **`ep_hosts` (Turso)** : verdict des lecteurs par (anime, sub|dub, episode,
  serveur), copie durable de `avail:v6`. Ecrit par le POST availability (seulement
  ce qui est nouveau, une ligne inchangee 1 fois/jour), relu par le GET quand
  Redis est vide. Une absence ne masque un chip que si < 7 jours et `ver` =
  CACHE_VERSION. Veille nocturne bornee : tools/veille-lecteurs/veille.mjs
  (nouveaux episodes des titres en cours + verdicts > 3 j, `--max` sondes sur
  dev) ; workflow veille-lecteurs.yml, actif seulement une fois sur main.
- **SSR de la page de lecture** : lit `fentry` (1 MGET) avant Turso/AniList.
  Mesure dev : `total;dur=9` (fonction chaude), 253 a froid (connexion Redis).
- **Clic « Regarder »** : lib/watch/watchProps.ts calcule les props des deux
  cotes ; a l'intention, la fiche les remet au routeur (handWatchToRouter) sous
  l'URL `/_next/data` exacte. Mesure CDP sur dev (AoT) : URL changee en 45 ms,
  aucun `/_next/data`, lecteur dans le DOM a 513 ms (resolution de la source).
- Precharger AVANT la fiche : non (URLs de source valables 20 min, x120 cartes).

## 2026-12-10 (soir) — Video prete au clic, croix de retour

Mesure CDP sur dev (clic « Regarder » depuis la fiche, Chrome sans profil,
ordinateur) : **1re image 490-600 ms apres le clic, en 1080p**, page en ~60 ms,
aucun « Chargement », aucun `/api/v2/source` ni segment 1 apres le clic (AoT
16498, Koori no Jouheki S2 213805). Avant : 1,1-1,4 s.

- **Segment entier precharge** (lib/watch/segmentPreload.ts) : la fiche
  telecharge le 1er segment de la MEILLEURE variante a la position de reprise,
  flux directs seulement (jamais le Worker) ; ordinateur des la fiche, mobile a
  l'intention. `FragAvecMemoire` (fLoader) le sert a hls.js par morceaux
  (512 Ko puis 1 Mo, comme le reseau) ; un clic pendant le telechargement
  attend CELUI-LA (plafond 6 s).
- **Purge du cache de sources** : vivait dans le nettoyage de l'effet de
  prechauffage. Trois defauts mesures : (1) relance de l'effet = source jetee
  et repayee a chaque visite ; (2) au clic l'adresse etait encore celle de la
  fiche → source effacee, la lecture la redemandait ; (3) la fiche se demonte
  et se remonte a l'ajout du slug. Effet a part sur `info.id`, purge differee
  de 2 s, epargnee si une fiche du meme titre est montee.
- **warmChain** : `resolveSource` sans signal. Une relance retombait sur la
  promesse annulee (`inflight`), lisait null et declarait le lecteur MORT
  (ansembed ecarte a tort, 212503).
- **Fournisseur HLS de Vidstack** precharge (`HLSProviderLoader.load` sur un
  `<video>` detache, dans preloadPlayerCode) : ~200 ms de reseau en moins.
- Prechauffe le BON episode (`watchCta` : reprise, dernier sorti, ep 1),
  repreparation a l'intention apres 40 s, saisons et couverture partagees.
- **Croix** (PageCloseButton) sur la page de lecture : `history.back()`, sinon
  la fiche. Ordinateur seulement ; la rangee d'outils du panneau des episodes
  lui reserve sa place (`lg:pr-16`).
- **Reste lent** : un lecteur PROXIFIE (megaplay quand ansembed est absent,
  212503) → 1-2 s, car rien ne se precharge par le Worker (quota).

### 2026-12-11 — Mobile : le lecteur suit le segment en cours de téléchargement
- Mesure `MOBILE=1 clic-video.mjs` (téléphone émulé, 4G 9 Mbit/s, Attack on Titan) : **6,5 s** avant la 1re image. Le segment (9 Mo, 1080p) partait au toucher et `FragAvecMemoire` attendait sa fin (plafond 6 s), puis le retéléchargeait.
- `segmentPreload.ts` garde maintenant les octets au fil de l'eau ; en mode progressif (ansembed, vidmoly, megaplay), le lecteur reçoit ceux déjà arrivés puis les suivants. **0,56 s** après correctif, un seul téléchargement du segment.
- Canvas des emplacements de la croix soumis à Luc (A flèche dans le lecteur, B fil de retour, C coin comme la fiche, D barre du site, E actuel).

### 2026-12-11 — Page de lecture à l'instant, barre retardée, bande-annonce sur place
- La barre du haut (RouteProgress, remplace nextjs-progressbar) n'apparaît qu'après 150 ms : une page préchauffée n'en montre plus.
- `lib/watch/watchInstant.ts` : sur `routeChangeStart` vers une page de lecture, des props sont déposées dans `router.sdc` (info en mémoire, sinon null que la page charge elle-même). Épisode non sorti laissé au serveur ; titre retiré → `/api/v2/media` 410 → `/en/removed`.
- Survol 150 ms / appui sur un lien de lecture : le lecteur déjà retenu est résolu pour cet épisode ; la page rejoint la résolution en vol (`sourceEnVol`).
- Mesures dev (CDP) : « Regarder » URL 38 ms, 1re image 0,64 s, barre jamais, squelette jamais ; épisode 5 de la liste (survol 0,6 s) URL 40 ms, 1re image 1,3-2 s (la résolution de source n'a pas fini pendant le survol).
- Bande-annonce : `TrailerTile` + `TrailerVidstack` (Vidstack, fournisseur YouTube, notre StoryboardLayout). Le clic appelle `play()` (autoplay n'est lu qu'au chargement). Pas de bouton plein écran pour l'instant (le nôtre est porté par UniversalPlayer).

### 2026-12-11 (soir) — anizone préchargé, chips plus tôt
- Pourquoi Luc voyait 2-3 s là où le banc mesurait 0,6 s : son localStorage retient **anizone / anizone-vo** sur la plupart de ses titres (`aniscroll:animeHost`), et `serverPerf.t` donne 0,93 s / 1,77 s entre la pose du src et le 1er `canPlay`, contre 0,40 s pour ansembed. Anizone se lit en HLS natif (CDN verrouillé par CORS) et `warmStream` sortait tout de suite (`if (source.native) return true`) : rien n'était préchargé, ni par la fiche ni par la page.
- Le CDN d'anizone sert tout en `max-age=31536000`, à des adresses fixes sans jeton. Un `fetch(url, { mode: "no-cors", credentials: "include" })` range la réponse opaque dans le cache HTTP, et le `<video>` natif la relit « from disk cache » (banc : 1re image 57 ms). `credentials: "include"` est obligatoire, sinon la clé de cache diffère.
- `prechargeNatif` (lib/watch/nativeHls.ts) : playlist de la plus basse variante ≥ 720p (celle que Chrome prend) et playlist son de la langue du chip ; `00000.ts` des deux seulement si la lecture part du début (playlist opaque, durées de segment variables, clé AES inconnue). Branché sur warmStream (fiche/intention), warmClientExtract (page) et le script du `<head>`, recopié en ES5. Les deux partagent `window.__asNatifPre`, car le premier passage téléchargeait tout deux fois.
- Flux hls.js hors vidmoly : master demandé dès la réponse de la source (`prechargeFluxActif`). Pour un flux proxifié, seuls le master et la meilleure variante (`prechargeManifeste(url, { variantes: 1 })`) sont demandés, soit les requêtes Worker que hls.js aurait faites.
- Intention sur un lien de lecture sans lecteur retenu (accueil, Continuer, profil) : `serveurAnticipe` (lib/watch/earlySource.ts), même règle que le script du `<head>`.
- Chips : un `absent` conclut tout de suite. La relance à 3 s relisait la réponse du cache navigateur (30 s) et tenait une place du pool ; le leurre 204 de sibnet qui la justifiait n'existe plus en GET. Sur ordinateur, les sondes n'attendent plus la 1re image (une connexion HTTP/2, vidéo sur un autre domaine) ; le téléphone et Save-Data la gardent. Le catalogue frembed est relu juste avant chaque sonde frembed.
- Mesure dev, fiche 213805 → « Regarder » avec anizone retenu (`clic-video.mjs`, SEED_LS) : 1re image **0,67 s**, aucun segment après le clic.
- Mesure dev, entrée directe 213805 ép. 1 sur anizone : 1re image **4,00 → 2,59 s**, sondes à 2,1 s. Le document passe de 1,86 à 0,55 s, mais c'est un démarrage à froid contre une instance chaude, pas le code.
- Écartés après lecture : Turso en parallèle de fentry dans le SSR (le rendu mesure 104-247 ms au total, rien à gagner) ; megaplay et Worker non touchés.

### 2026-12-12 — le premier lecteur ouvert est un lecteur connu pour marcher

Capture de Luc, Firefly Wedding (205909) ép. 10 : frembed → Voir-Anime Vidmoly → anizone → Ansembed, trois toasts « n'a pas répondu ». Ordre de langues de Luc : VF, VO, multi. L'instantané de disponibilité (`avail:v6`) donnait les trois lecteurs VF **absents** et Ansembed VO / Vidmoly VO / megaplay présents, mais il ne servait qu'à peindre les chips, après un choix fait sans lui.

- `lib/watch/dispo.ts` : clé et lecture partagées (API, rendu serveur), plus une mémoire côté navigateur (`chargeDispo`, `dispoConnue`, `retiensDispo`).
- Rendu serveur : la clé `avail` rejoint le `mget` de fentry (aucune commande Upstash de plus ; un `get` seul sur le chemin cache mémoire). `_document` pose `window.__asDispo` avant le script du `<head>`.
- Script du `<head>` et `serveurAnticipe` : un lecteur absent n'est jamais anticipé. Dans `earlyPick`, un présent passe devant. `earlyPick` mémorise maintenant l'ordre complet (les `-vo` venaient après le 4e).
- Page :
  - choix d'ouverture : préférence, souvenir et choix par langues filtrés par l'instantané ;
  - `pickNextServer` : d'abord un confirmé, jamais un absent ;
  - au changement d'épisode, un lecteur actif connu absent est remplacé sans être ouvert ;
  - chips confirmés dès le montage.
- Intention sur un lien (`watchInstant`) : charge l'instantané (400 ms max) et le partage avec la page.

Mesure sur dev (même épisode, état de Luc) : Ansembed VO ouvert directement, aucune bascule, une seule résolution de source avant la première image, à 1,56 s.

### 2026-12-12 (midi) — la vidéo se précharge dès l'ouverture de la fiche

Constat de Luc : rien de préchargé sur la fiche, tout partait au clic. Mesuré sur dev (`clic-video.mjs`, nouveau mode `POPUP=1`, AoT 16498 ép. 1, attente 6-8 s) : **0 octet** sur megaplay et sur une reprise anizone, 4 à 7 s d'attente sur ansembed et frembed.

- **Départ** : pop-up 300 ms (au lieu de 2 s + repos). Liste AniList attendue 800 ms au plus, puis épisode déduit de la progression locale (`episodeLocal`).
- **~10 s de vidéo et la piste son à part** (frembed) depuis la reprise, master et playlists gardés (`lisManifeste`). Mémoire plafonnée à 60 Mo.
- **Verdict aux premiers octets** (`prechargeSegmentDebut`) : attendre le segment entier faisait « douter » de frembed et chauffer ansembed en plus (9 Mo perdus).
- **Anizone** : `prechargeVideoNative`, un `<video>` détaché à la position de reprise. Piège : en natif, `buffered` annonce tout l'épisode dès les métadonnées ; se fier à `readyState` + `currentTime`. Meilleure variante seule si `downlink` ≥ 8 Mbit/s (`natifHaut`), retour au master complet après deux calages.
- **Megaplay** : master, variante et un segment par le Worker, pour le lecteur retenu seulement. Clé mémoire = le paramètre `url`.
- **Bug corrigé au passage** : Vidstack garde `currentTime = 0` en file et l'applique à `can-play` si son compteur n'est plus à 0. Segment en mémoire = lecture déjà à la reprise = retour à 0:00,1, reprise perdue. `viseVidstack` remplace la valeur en file ; `getResumeTime` arrondit au centième (comparaison à l'égalité).

| 1re image après le clic | Avant | Après |
|---|--:|--:|
| megaplay | 2,91 s | 0,85 s |
| ansembed | 1,46 s | 0,81 s (reprise 0,59 s) |
| frembed | 0,72 s | 0,70 s (reprise 1,43 s ; 1,94 à 2,50 s avec le bug) |
| anizone, reprise | non mesurable (banc) | 1,33 à 1,51 s |

Un passage par cas. Non mesuré : vitesse d'affichage de la fiche avant/après, compte connecté, repli après calages.

### 2026-12-12 (soir) — la première image dès l'arrivée, et la lumière suit l'écran

Constat de Luc après le préchargement : il reste un chargement, et l'ambiance change d'un coup au lancement. Deux causes : la fiche gardait des fichiers, pas une image ; et `LiveAmbient` projetait la **vignette** tant que la vidéo n'avait pas d'image, derrière un écran noir.

- `lib/watch/premiereImage.ts` : la fiche décode l'image de départ (0:00 ou reprise) dans un `<video>` détaché et la copie dans un canvas. hls.js sur la playlist de la **variante** (ni niveau ni piste son à attendre), segments **copiés** de la mémoire (`FragCopie`, jamais le réseau). Anizone : copie depuis le lecteur invisible existant. 2 images, 10 min, clé `sourceKey` + position.
- `components/watch/primary/PremiereImage.tsx` : le canvas est déplacé (pas recopié) de l'attente de la page au lecteur. Il s'efface quand la vidéo a peint à la bonne position (`requestVideoFrameCallback`). Roue après 1,5 s seulement.
- `LiveAmbient` : projette ce qui est à l'écran (image, vignette si affichée, vidéo), sinon rien ; fondu de 0,3 s à la première couleur. `lit` n'est plus une dépendance de l'effet : chaque changement détruisait le moteur. L'ancien moteur reste affiché jusqu'au premier dessin du nouveau.
- Ouverture noire ou blanche : lecture auto = la vraie image ; lecture manuelle = la vignette, tout de suite (verdict rendu d'avance), préchargée par la fiche. `data-no-fade` sur elle : le fondu d'images du site la faisait clignoter.
- Image non prête (lien direct, clic très rapide) : noir **sans** lumière, puis les deux montent ensemble.

Mesures dev (`clic-video.mjs`, `POPUP=1 FRAMES= GPU=1`, RTX 4060 Ti, AoT ép. 1) : image à l'écran **69 à 81 ms** après le clic sur les quatre lecteurs ; lecture à 0,78-1,00 s en reprise ; pas de roue ; aucun segment téléchargé deux fois.

Piège de banc : sans `GPU=1`, le rendu logiciel de la lumière bloque parfois le navigateur 1,2 s (3 passages sur 16). Jamais vu avec la carte graphique.

### 2026-12-12 (nuit) — anizone figé à la reprise (roue sans fin à 24:09)

Signalé par Luc sur 213805 ép. 11 (compte connecté). **Blocage non reproduit** en plus de 30 démarrages (fiche, lien direct, rechargements, liste, positions variées) : la cause exacte reste inconnue. Deux faiblesses corrigées dans `UniversalPlayer.tsx` (469f91a0) :

- Vidstack rejouait le saut de reprise à `can-play`, vers la position où la vidéo était déjà : un second `seeking` pour rien. Ignoré jusqu'à 1 s après le premier `canplay`.
- Aucun rattrapage quand le HLS natif gèle **après** sa première image. Désormais : en lecture, `readyState < 3` et position immobile 6 s → master neuf (`renouvelleMaster`), même position ; deux fois au plus, puis lecteur suivant.

Vérifié sur dev en laissant un segment sans réponse (CDP Fetch) : gel à 1466,66 s, flux rouvert 6 s après, lecture reprise au même endroit ~9 s après le gel. Gel dès le départ : reprise à 1449 s, ~8 s après la requête retenue.

À 24:09 l'épisode est un générique presque noir : une image noire y est normale, la roue non.

### 2026-12-12 (nuit, suite) — la première image sur tous les chemins

Ce que la capture de 24:09 montrait vraiment (précisé par Luc) : la première image n'est pas toujours instantanée. Elle n'existait que par « Regarder » de la fiche. Mesuré avec `tools/browser-check/chemins-image.mjs` (nouveau, chemin par chemin).

| Chemin | Avant | Après |
|---|---|---|
| Liste d'épisodes, survol 1,5 s | 0,26-0,40 s de noir | image à 35-47 ms |
| Retour sur un épisode quitté | ~0,36 s | 33-40 ms |
| Rechargement, frembed et megaplay | ~0,9 s | 0,18-0,48 s |
| Rechargement, anizone | 0,93 s | 0,70 s |
| Liste, épisode jamais vu, survol 0,4 s | non mesuré | 0,3 s (anizone), 0,6 s (megaplay), 2-2,6 s (frembed) |
| Lien direct | 1,9-2,1 s | 2,3-2,9 s selon le passage, pas de gain prouvé |

Causes et correctifs :
- `prechargeVideoNative` refusait tout sur la page de lecture : permis pour préparer l'image d'un autre épisode (ordinateur). `dejaVideo` empêchait de refaire une image évincée.
- `warmChain` au survol ne lançait pas l'extraction : ansembed passait pour mort. `chaufferPourClic` exigeait le lecteur retenu par la fiche (aucun après un rechargement) : il reçoit le lecteur.
- Image de l'épisode **quitté** gardée (`gardeImageQuittee`), avec sa position exacte : `pagehide` passait par l'écriture espacée de 3 s et ratait souvent le départ.
- Rechargement : JPEG 0,92 dans `sessionStorage` (synchrone, tient dans `pagehide`), reposé par le script du `<head>` dans `[data-image-depart]`, avant React. Anizone : pixels illisibles, donc rien à garder ; ce script décode l'image lui-même, adresse du flux gardée pour l'onglet (`aniscroll:natif`).
- Épisode suivant préparé jusqu'à l'image quand « suivant » apparaît. Une image prête après le montage du lecteur est adoptée.

Le lecteur des bancs n'est pas toujours celui demandé (ansembed → frembed sur AoT) : lire le `id` affiché. ansembed n'a donc **pas** été mesuré ici.

### 2026-12-12 (nuit, fin) — une seule vidéo, de la fiche au lecteur

Idée de Luc : lancer la vidéo cachée et muette sur la fiche. La fiche en préparait déjà une, mais la jetait au clic. C'est maintenant la **même** balise `<video>` (et la même instance hls.js), avec son tampon, qui passe au lecteur. Elle attend **en pause** sur la bonne image.

- `lib/watch/videoGardee.ts` : une seule vidéo gardée, 10 min. `prete` la rend au prochain `document.createElement("video")` (3 s au plus) ; `rejoue` redit à Vidstack les événements manqués.
- `lib/watch/hlsGarde.ts` : instance hls.js cédée par une fausse `library` ; `attachMedia` et `loadSource` neutralisés une fois ; les écouteurs posés ensuite sont rappelés.
- `lib/watch/hlsConfig.ts` : configuration hls.js sortie de `UniversalPlayer`, commune aux deux.
- Ordinateur seulement. `localStorage aniscroll:videoGardee = "0"` rend l'ancien chemin.

**À revoir à chaque mise à jour de Vidstack (1.9.8)** : `isSameSrc(provider.currentSrc)`, l'ordre `new library()` → `on` → `attachMedia` → `loadSource`, et `_onLevelLoaded` (qui ne passe en qualité « auto » que si `currentLevel === -1` ; sinon il vide le tampon).

Un passage par cas sur dev, profil neuf :

| Clic sur « Regarder » | Avant | Après |
|---|---|---|
| anizone, reprise, ~3 s après l'ouverture | 1,18 s de noir | image 0,13 s, lecture 0,2 s |
| anizone, ~6 s | non mesuré | image 0,13-0,15 s, lecture 0,2 s |
| frembed, reprise, ~6 s | image 0,21 s, lecture 1,19 s | image 0,15-0,25 s, lecture 0,29-0,52 s |
| ansembed / megaplay / vidmoly, ~6 s, à 0:00 | non mesuré | image 0,15-0,20 s, lecture 0,29-0,37 s |
| frembed, reprise, ~3 s | 3,7 s de noir | 3,0 s : le segment (11,7 Mo) n'est pas encore arrivé |

Pièges :
- Vidéo déjà prête = notre lancement automatique joue avant que Vidstack écoute : `play`/`playing` sont rejoués. Vu une fois « en pause » alors que la vidéo jouait, cause non établie (peut-être l'ancienne version, servie au premier passage après un déploiement) ; contrôle d'accord pendant 3 s.
- Un lecteur de secours chauffé sur un « doute » prenait la place de la vidéo du lecteur retenu (`retenu`).
- Le survol retéléchargeait des segments déjà pris par la vidéo cachée (`estGardee` / `estPrise`).

Non testé : compte connecté, téléphone (inchangé), Firefox et Safari.

### 2026-12-12 (nuit, fin, suite) — « Regarder » cliqué 1 s après l'ouverture

Luc : « la première image ne charge pas en 0,11 s ». Les mesures précédentes cliquaient 3 à 6 s après ; lui clique à 1 s. Refait avec ses réglages de lecture, en pop-up : la préparation ne partait que 0,9 à 1,8 s après le clic sur l'anime (affichage de la fiche, 300 ms de pop-up, jusqu'à 800 ms d'attente de la liste AniList, 200 ms de délai, puis `/availability` avant `/source`).

- `lib/watch/lanceLecture.ts` : choix du lecteur et préchauffage sortis de la fiche. La pop-up l'appelle **au clic sur l'anime** (`ouvreLecture`, ordinateur seulement) ; la fiche le rejoint, ou le relance si la liste désigne un autre épisode.
- `/source` du lecteur qui a déjà joué l'anime part en même temps que `/availability`.
- `lacheVideoDe(id)` : quitter la fiche A ne détruit plus la vidéo de la fiche B ouverte entre-temps.

| Noir, clic à 1 s (un passage) | Avant | Après |
|---|--:|--:|
| anizone, reprise à 22:09 | 4,54 s | 1,43 s |
| vidmoly | 3,17 s | 1,73 s |
| frembed | 1,34 s | 0,61 s |

Reste : anizone charge d'abord 0:00 (2 segments) avant de sauter à la reprise. Essayés hors du site, sans gain : `#EXT-X-START` (ignoré par Chrome), `#t=`, segments demandés en parallèle.

Piège de mesure : les deux premiers passages après un déploiement servent encore l'ancienne version. Vérifier que `/source` part avant ~0,4 s.

## 16/12/2026 — Bande-annonce de la fiche : plein écran, ×200, halo, titre

- Plein écran : le bouton de Vidstack revient pour `.as-trailer-player` (globals.css le cache pour UniversalPlayer seul).
- L'iframe YouTube de Vidstack est montée ×200 puis réduite (même procédé que TrailerStage) ; `--as-yt-zoom` rogne les bandes noires (trailerBars). Remplace le `height: 1000%` de Vidstack.
- Lumières d'ambiance : `TrailerGlow`, seconde copie muette floutée (60 px) calée sur l'horloge de Vidstack ; vignette floutée avant la lecture. Pas sous Économie de données, au doigt, ni en plein écran. Réglage = même clé `ambient_lights` que la page de lecture (lib/prefs/ambientLights.ts), ligne portée dans le menu des paramètres de Vidstack (1.9 n'a pas de slots).
- Vignette HD : maxresdefault → hq720 → adresse rangée (120 px de large = absente).
- Titre seul en haut à gauche, flou sans bord (masque à deux dégradés croisés) ; visible avec les commandes et en pause ; retiré de la barre du bas.
- Retouches (même jour) : halo sous les blocs voisins (`isolation` sur la fiche, Overview) et éteint par un masque à 80 px (un conteneur le coupait net à droite) ; halo gardé calé en plein écran (démonté, il changeait à la sortie sous une vidéo en pause) ; ⚙ et plein écran à droite (le titre de la barre garde sa place, `visibility: hidden`) ; titre 22 px sans flou ; sans bordure ; bouton play plein, triangle arrondi ; volume partagé avec le lecteur des épisodes (`aniscroll:volume` / `aniscroll:muted`) ; ligne du menu = `SettingsToggleRow` de la page de lecture (sortie dans components/watch/primary/settingsRows.tsx).
- Aperçu au survol de la barre : non fait. Les planches de YouTube (i.ytimg.com/sb/) exigent un jeton signé, lisible seulement dans la page YouTube de la vidéo → il faudrait un appel serveur par bande-annonce.
- Halo refait avec le moteur de la page de lecture (AmbilightEngine, même flou `ambient_blur:v4`) à la demande de Luc : la copie vidéo floutée donnait un halo rectangulaire uniforme. L'iframe étant illisible, le moteur projette la vignette avant la lecture puis les 3 images publiques (mq1-3, CORS) fondues selon la position : la lumière suit l'arc de couleurs, pas chaque plan. Plus de second flux vidéo.
- 17/12 : retour à la copie vidéo (choix de Luc : le moteur ne suivait pas les plans, seulement les 3 images publiques). Halo réduit (flou 36 px, débord 4 %, opacité 0,7), sans masque (il dessinait un rectangle), toujours calé en plein écran.
- 17/12 : lancement instantané — le lecteur démarre à blanc au survol (muet, caché, pause à la 1re image), la vignette reste jusqu'à la preuve que l'horloge avance puis s'efface en fondu 0,5 s (même courbe que `as-apparait` de la page de lecture). Halo : copie montée dès le survol, horloges extrapolées, seuil 0,12 s / 1,2 s, vitesse recopiée.
- 17/12 (suite) : coins par masque SVG sur le cadre (méthode TrailerStage du 28/10), clip-path et rayon du lecteur retirés ; halo importé statiquement (dans le HTML serveur, chargé avec la vignette) et apparu en fondu au `load` (`complete` relu au montage) ; bouton play qui grossit sous la souris seulement, qui disparaît au clic sans roue (vidéo préchargée au survol) et qui est centré sans décalage ajouté ; voile sombre de la vignette retiré.
- 17/12 : volume par défaut des lecteurs lancés par le visiteur (épisodes + bande-annonce) = 0,5 (lib/prefs/playerVolumeDefault.ts) au lieu du 1 de Vidstack ; aperçus 0,15 et profil 0,5 inchangés. Survol de la vignette : plus de `filter` de la fiche, et le halo reste sur la vignette jusqu'au lancement (la copie préchargée figée sur une 1re image noire l'éteignait).
- Aperçu d'image sur la barre : faisable. La page watch publique de YouTube donne `playerStoryboardSpecRenderer.spec` (planches i.ytimg.com/sb/…, 200, cache 6 h, testé 17/12) ; il faut un service serveur pour la lire (page de 1,4 Mo) → en attente de la décision de Luc (Worker ou Vercel).
- 17/12 : préchargement à l'ouverture de la fiche (plus seulement au survol) : au repos (`requestIdleCallback`, 2 s max), quand la tuile est à moins de 600 px de l'écran, jamais au doigt ni en Économie de données. Aucun coût Vercel/Turso (tout vient de YouTube).

## 17/12/2026 — Vignettes de la barre des bandes-annonces : essayees puis retirees

- Route `/w/sb/<id>` sur le Worker (lecture en flux de la page watch YouTube → WebVTT des
  planches `i.ytimg.com/sb/…`) : juste depuis un PC, mais YouTube repond **429** au Worker
  Cloudflare des le 2e appel (verifie dans Chrome sur dev). Luc : pas de vignettes. Code retire
  (revert de 96418c0d), Worker de test redeploye sans la route. Cf. docs/RESSOURCES.md.

## 17/12/2026 — Bande-annonce : clic lent, lumieres apres play/pause rapide

- Mesure dans Chrome sur dev (son interdit sans clic, comme le Chrome de Luc) : prechargee,
  la bande-annonce part 0,3 s apres le clic ; cliquee avant la fin du prechargement, 2,4 s
  (attente du repos jusqu'a 2 s, puis 1,8 s d'initialisation YouTube, a trois lecteurs avec la
  copie des lumieres et la video de fond de la fiche). Repos borne a 300 ms ; la copie des
  lumieres ne se monte qu'une fois le lecteur pret (ou au clic).
- Lumieres decalees apres un play-pause rapide : la copie ne recevait qu'un ordre par seconde
  (STATE_RETRY_MS), elle jouait sous une image figee puis sautait. Lecture/pause suivies au tour
  meme, etat de la copie tenu pour acquis, pas de saut de recalage 0,6 s apres une reprise.
- Suite (« encore tres lent ») : mesure dans la fiche ouverte en pop-up, le prechargement
  n'attendait que l'approche de l'ecran (600 px) puis ~2 s : qui descendait droit a la video
  cliquait avant. Prechargement a l'ouverture de la fiche, ou qu'elle soit, + preconnect YouTube.
- Suite (« 2 s au clic apres rechargement ») : mesure apres rechargement, lecteur pret a ~2,1 s
  (YouTube ~0,9 s d'init + demarrage a blanc) ; un clic avant attend. Plus d'attente du repos
  (montage immediat) et roue de chargement si le lancement depasse 250 ms (jamais vue quand
  le lecteur est prechauffe : 0,3 s).
- Clic avant la fin du prechauffage (mesure apres rechargement, Chrome visible, son interdit
  sans clic) : rendre le son pendant le demarrage muet = pause du navigateur ; pause+lecture d'un
  coup = YouTube ne repart plus. Sequence retenue : laisser le demarrage muet aller a sa 1re
  image, pause, puis lecture avec le son (relanceRef). Clic a 1,0 s -> image a +1,8 s ; a 1,5 s
  -> +1,3 s ; a 3 s -> +0,3 s. Plancher = YouTube (~2,1 s apres l'ouverture). Roue a 400 ms.

## 18/12/2026 — frembed : 0,4 % d'« ok » dans la veille, pas une panne

- ep_hosts : 147 000 verdicts frembed, 99,6 % « absent », ~100 000 ecrits par jour depuis la
  veille v2 (16/12). Verifie : les absents sont VRAIS (titres hors de la liste frembed — Black
  Lagoon 404 chez eux ; Erased n'a que la VOSTFR), la route les rend `hard` sans demander a
  frembed (frembedPeutAvoir, 1 283 fiches). C'etait de l'ecriture pour rien (~3 M/mois sur 10 M).
- Carte des lecteurs : frembed « absent » hors liste (meme regle que la route, vu 0 : un visiteur
  qui l'a vu jouer gagne). Veille : ne sonde plus frembed hors liste.
- Domaine : frembed.rest -> frembed.cv (302, l'ancien Referer prend 403) ; constante mise a jour
  (route, sync-catalog, ponts OP/ED). La route suivait deja la redirection.
- Lot OP/ED : « 60 % de la VF a refaire » = lignes `lecteur_en_pause` du 07 au 12/12 (megaplay 403,
  disjoncteur) ; le lot les reprend depuis le 14/12, VOSTFR d'abord, VF en cours (8 249 trouves le 17/12).

## 18/12/2026 — Adresses anime-sama : leur propre creneau, pause au lieu d'arret

- Bilan avant/apres l'horloger (16/12) : copies et veille a l'heure (anime-sama 13 passages/jour,
  veille 10, anizone 8) ; veille v2 ~20 000 verdicts/jour sur ~1 400 titres (100/jour avant).
- MAIS l'apprentissage des adresses (apprendre.mjs) s'arretait chaque nuit apres ~60 demandes
  (« anime-sama refuse ») : lance juste apres la copie a 20 machines. 49 et 64 adresses les 16 et
  17/12, 43 010 inconnues. Desormais : `sources: adresses` (son propre passage, sans copie, groupe
  de concurrence a part), lance a 12:40 UTC par le Worker aniscroll-veille ; 5 refus de suite =
  pause 10 min puis reprise (3 fois au plus).

## 19/12/2026 — L'etage 5 du banc sur le site : video prete partout, /source en baisse

- Moteur commun au banc et au site (lanceLecture, segmentPreload, videoGardee, nativeHls) ; une seule
  regle d'intention (`watchInstant` : liens et `[data-lecture]`, 80 ms, abandon 1,5 s apres la sortie,
  40 cartes et 10 preparations payantes par page sans clic). Retour arriere :
  `localStorage["aniscroll:chauffe5"]="0"`.
- Dev, vidmoly, Frieren, survol 300 ms, 1re image (3 essais, episodes differents avant et apres, CDN
  tres variable) : accueil 1322/933/843 -> 572/823/581 ms ; liste de la page de lecture
  588/513 -> 704/508/407 ; episode suivant 233/195/214 -> 306/87/97 ; liste de la FICHE
  1692/1125 -> 755/805/1100 une fois anizone retire (1735/1068/1098 au premier push). Controle final,
  ep. 15-16 : accueil 931/883, liste 534/976, suivant 175/249. `/source` par lecture : 1 a 4 -> 0 ou 1.
- Survol de 30 affiches sans clic (local) : 0 `/source`, 9 cartes, 0 video par le Worker.
- « Loader can only be used once » (hls.js) : un segment prepare qui echoue ou qu'on abandonne laissait
  le chargeur marque demarre, le repli reseau levait et l'image ne venait jamais. Remis a zero.
- megaplay : son CDN rend par moments 429 a NOTRE Worker (3 titres sur 6, puis 3 sur 8 ; 200 depuis le PC avec
  les memes adresses). Pas un lecteur mort. Le lecteur attendait les 4 relances d'hls.js, 11 s de noir
  (avant ce chantier aussi) : deux refus avant la 1re image = bascule, 2,6 s en local, 2,0 s sur dev (un essai).
- Fiche : anizone partait en double (3 a 6 Mo), le doute a 1 s tombait pendant le chargement de la
  page. 2,5 s quand la carte annonce le lecteur present ; 1 s au survol.
- Essaye et retire : clip OP/ED prepare au survol (mediane 1051 ms contre 745 au clic sec, 3 echecs
  sur 6 contre 1 sur 6, animethemes supporte mal la double connexion) ; code du lecteur de
  bande-annonce a l'appui et preconnexions sans crossorigin (aucun gain mesure).
- Outils : `clic-video.mjs` (DEPART, MAX, BILAN), `survol-quota.mjs`, `lecture-regles.mjs` (lecteur
  impose, `?t=`, reprise, choix a la main, enchainement : 6/6 en local et sur dev).
- Veille locale finie pour megaplay et frembed ; controle au hasard frembed : 30 « ok » au manifeste
  lisible, 30 « absent » confirmes.

## 19/12/2026 — Departs lents : deux blocages du reseau, un vrai defaut

- Les deux departs a 5,2 s et 7,8 s mesures dans la journee n'etaient pas `/availability` : dans les traces,
  AniList, TMDB et notre site etaient figes au meme instant (reseau du PC, copies locales en cours). Avant
  d'accuser une route, regarder si les AUTRES hotes attendent aussi.
- **Vrai defaut trouve dessous** : depuis l'accueil, le code de la page de lecture n'etait demande qu'au
  clic. Un fichier plus lent que l'attente de Next (3,8 s) fait recharger toute la page, et la video
  preparee est perdue. `Router.prefetch` au repos et a l'intention (`watchInstant`, aucune fonction).
- Dev, 2 tours, 1re image en ms, survol 300 ms, episode 10 (la fiche, elle, prepare l'episode 1) :
  vidmoly a 0 : fiche 893/743, accueil 759 (l'autre essai : Chrome pas demarre) ; a 300 s : fiche
  1731/3350, accueil 760/1939. frembed a 0 : fiche 2378/2500, accueil 4038/2595 ; a 300 s : fiche
  3662/2758, accueil 2697/3525. Pas de rechargement complet.
- frembed : son 1er morceau 1080p pese 9 a 15 Mo ; 300 ms de survol ne suffisent pas, on attend son
  telechargement. Piste : lire le morceau au fil de l'eau au lieu de l'attendre entier.
- « Segment annule puis redemande » : pas reproduit, rien change.
- Bancs `/lab/lecture` et `/lab/fiche-popup` retires (portes sur le site ; tout est dans git).

## 19/12/2026 — La duree de chaque episode, relevee pendant le controle des lecteurs

- `tools/sondes/veille.mts` ecrit dans `episode_runtimes` la duree de chaque « ok » (idee de Luc : le controle
  la lit deja). frembed : 0 requete de plus ; ansembed / voir-anime : HEAD -> GET, meme taux de refus ;
  megaplay : une liste de segments. Verdicts identiques sur 91 sondes, 71 durees sur 71.
- Les copies de nuit notent la duree par LIEN (`lien_duree`) ; `tools/sondes/durees-copies.mjs` relie aux
  episodes par `player_map` verifie. anizone : `seed.mjs`, et `tools/anizone/durees.mjs` pour l'existant.
- Cle de la table refaite `(mal_id, lang, host, episode)` : l'ancienne lisait tous les lecteurs pour une
  saison. Ancienne table gardee : `episode_runtimes_avant_1219`. Meme SQL cote prod.
- Deux pieges : la route compte « present » un embed en 503 (limiteur), donc sans page lue — une relecture
  4 s apres ; le CDN de megaplay rend 429 au-dela de ~2,5 requetes/s — file a part, que les verdicts
  n'attendent pas.
- Pages d'embed : secondes tronquees, rangees a +0,5 s ; seuil d'envoi des visiteurs porte de 0,5 a 1,5 s.
- anizone depuis GitHub : leur CDN repond 403 en direct (10 sur 10), 200 par l'acces du semis (420 sur 420 en
  6 min). `durees.mjs --acces`, derniere etape de `anizone-seed.yml`, huit passages par jour.
- Plan, etat et reste a faire : `docs/DUREES-EPISODES-PLAN.md`.
