# Ce que l'utilisateur voit, et quand : diagnostic du 07/12/2026

Mesuré sur dev.aniscroll.com (commit 1b1dc01a, transitions phases 0-4) avec
[tools/browser-check/parcours-visuel.mjs](../tools/browser-check/parcours-visuel.mjs) :
un vrai Chrome qui se balade comme un visiteur (accueil, clic, carrousel
déroulé, recommandations en chaîne, retour, recherche, planning, populaires,
fiche directe, Regarder), sans laisser la page se reposer. Après chaque geste,
une sonde relève à chaque image ce qui est **dans l'écran** : titre, bannière,
grande image, cartes sans affiche, squelettes, état de la pop-up.

Deux passes : bureau 1600×900, et téléphone (412×860, CPU ×4, 4G 9 Mb/s,
appuis tactiles). Durées en ms depuis le clic.

## Constats, du plus grave au moins grave

### 1. Le clic perdu sous l'aperçu au survol (bureau) : LE problème

Après **200 ms** d'immobilité sur une affiche (`PREVIEW_DEFAULT_DELAY`),
l'aperçu s'ouvre **par-dessus** l'affiche. Sa moitié haute (bannière +
`TrailerStage`, `z-[81]`) n'est pas un lien : un clic là où on visait (le
milieu de l'affiche) **ne fait rien**, et les re-clics non plus.

| Survol avant le clic | Sous la souris | Fiche ouverte ? |
| --- | --- | --- |
| 0-150 ms | l'affiche | oui, bannière à 100-140 ms |
| 300 ms | `TrailerStage`, opacité 0 (bande-annonce en chargement) | **non** |
| 450-600 ms | idem, ou bannière de l'aperçu (`slotRef`) | **non, même après 4 re-clics en 3 s** |
| 1 200 ms (clic tombé sur le bas de l'aperçu) | badge / titre de l'aperçu | oui |

Banc, survol réaliste de 450 ms : **6 clics de carte sur 6 n'ont jamais ouvert
la fiche** (accueil, carrousel, révélée à droite, recommandation, recherche,
populaires). Avec 0-120 ms : 9 sur 9 ouverts.

Pour le visiteur : « je clique et rien ne se passe », puis il finit par
cliquer sur le titre de l'aperçu. C'est très probablement l'essentiel du
« ça rame » ressenti sur ordinateur.

Deux défauts distincts :
- `TrailerStage` prend le pointeur dès qu'il est attaché (`pointerEvents:
  attachment ? "auto" : "none"`), **même invisible** (opacité 0) ;
- même visible, ni la bannière de l'aperçu ni le lecteur ne transmettent le
  clic : seuls le titre et les boutons du bas ouvrent la fiche.

### 2. Téléphone : l'ouverture d'une fiche coûte 0,4 à 1,1 s

| Pas (mobile) | squelette vu | fiche complète | blocage fil principal |
| --- | --: | --: | --: |
| 1er clic après l'arrivée | 404 | 997 | 615 ms (une image de 461 ms) |
| clics suivants (accueil, carrousel) | 246-280 | 610-682 | 44-172 ms |
| recommandations | 142-216 | 370-788 | 14-74 ms |
| populaires | 830 | 1 147 | 103 ms |
| retour arrière | 38 | 408 | 297 ms |

Les données sont déjà là (`src: ready`, data 3-15 ms) : le temps part dans le
**rendu** de la fiche (montage 150-300 ms, première peinture 300-840 ms).
Sur bureau, la même ouverture prend 185-230 ms (montage) et ~290-510 ms
jusqu'à la fiche complète ; le premier clic après l'arrivée y coûte
375-560 ms (code de la fiche pas encore chargé : il part 1,5 s après `load`).

### 3. Téléphone : un défilement lent au doigt ouvre l'aperçu (à confirmer)

En émulation, un défilement à 400 px/s ouvre l'aperçu (appui long : 480 ms
sans bouger de 10 px) ; l'appui suivant ne fait que le refermer (avalé), il
faut taper deux fois. Banc mobile : 5 appuis perdus sur la recherche, 1 sur
les populaires. L'écouteur `scroll` du fournisseur n'annule pas le minuteur
d'appui long : une fois le défilement lancé, Chrome peut cesser d'envoyer des
`touchmove` à la page. **À vérifier sur un vrai téléphone** avant de corriger.

### 4. Le synopsis du héros arrive en anglais, puis bascule

Sur `/fr`, le HTML serveur envoie le synopsis du héros **en anglais** ; les
8 traductions (`/api/v2/translate`, ~50 ms chacune) ne partent qu'à
**1,1 s** (bureau) / **1,55 s** (mobile). Le texte le plus visible de
l'accueil change de langue sous les yeux, à chaque première visite.

### 5. Téléphone : affiches vides ~1,2 s sur l'accueil à froid

Cartes visibles à 863 ms, affiches à 2 080 ms : c'est `useAfterLoad`
(lib/ui/afterLoad.ts), choisi le 07/12 pour ne pas retarder la grande image en
4G lente. En 4G correcte il laisse 3 cartes vides plus d'une seconde. Compromis
à rouvrir.

### 6. Ce qui va bien

- **Pages en navigation dure, navigateur déjà utilisé** : accueil FCP 200 ms /
  image principale 228 ms (cache HTTP vide), recherche 112 ms, populaires
  ~85 ms, planning ~90 ms, fiche directe 100-150 ms une fois le site visité.
- **API** : toutes servies en 40-200 ms (fiche 68 ms en médiane, aperçu 71 ms).
- **Carrousels déroulés** (flèches) : les cartes révélées sont pleines en
  1-8 ms, rien de vide.
- **Fermer / revenir** : page dessous intacte en 1-10 ms (bureau).
- Aucune image perdue à la fermeture, aucun squelette sur bureau.

### Fausses pistes écartées (ne pas les rouvrir)

- **« L'accueil met 1 s à s'afficher à froid »** : artefact. Un profil Chrome
  neuf compile ses shaders GPU au premier rendu (~430 ms de rastérisation
  GPU, trace du 07/12). Même profil, cache HTTP vidé, GPU chaud : 200 ms.
  Le banc peint désormais une page neutre avant de mesurer.
- **Flous, masques, ombres** : les neutraliser tous ne gagne rien de
  mesurable au premier affichage (A/B, bruit ±100 ms).
- **Requêtes « en cours »** dans les relevés CDP : défaut de capture, les
  durées réelles (Resource Timing) sont courtes.
- **Le journal des nouveautés** s'ouvre ~2 s après l'arrivée et avale tout
  clic (vrai pour un nouveau visiteur, mais voulu) ; le banc le ferme.

## Fait le 07/12 (bureau, commit f01f7142) et mesuré sur dev

| Mesure | Avant | Après |
| --- | --- | --- |
| Clics de carte après 450 ms de survol (accueil, carrousel, recos, recherche, populaires) | 0 / 6 ouverts | tous ouverts, bannière en 88-268 ms |
| Clic sur la bande-annonce encore en chargement (300-600 ms de survol) | rien | fiche ouverte |
| Synopsis du héros en français, 1re visite | FCP + 1,1 s | avec le reste de l'interface (FCP + 80 ms) |

- Le haut de l'aperçu (bannière, bande-annonce) clique le lien du titre :
  components/shared/HoverPreview/openFromPreview.ts. Pause, son, volume
  gardent leur clic.
- L'intention charge aussi le code de la fiche (utile pour un clic dans les
  ~2 s après l'arrivée).
- Traductions du héros demandées à l'hydratation avec `getLang()`.

Correction de diagnostic : le « 1er clic lent » (montage 375-560 ms) était,
lui aussi, la compilation des shaders d'un profil neuf. Même profil, page
rechargée : 1er clic monté en 205 ms.

Effet de bord connu : un aperçu ouvert sur la dernière carte d'une rangée
recouvre la flèche droite. Avant, un clic là ne faisait rien ; maintenant il
ouvre la fiche de l'aperçu (ce que le visiteur voit sous sa souris).

### Reste, côté bureau (décisions de Luc)

1. **Titres sans copie (`missing: info`)** : 10 cartes sur 65 de l'accueil,
   3 sur 8 du planning, 0,5 à 1,2 s au lieu de ~200 ms. **Cause trouvée le
   07/12** : la tâche de nuit tourne sur main avec l'ancienne requête allégée
   et réallège chaque nuit ~1 000 titres en diffusion — ceux de l'accueil et
   du planning. Le correctif (112f2a1c, 05/12) n'est que sur dev. Branche
   `fix/cron-catalogue-complet` prête depuis origin/main (scripts de la tâche
   seulement), **PR à ouvrir par Luc**. La tâche était en plus rouge depuis le
   06/12 : AniList refuse plus de 8 alias du même champ (personnages et choix
   d'avatar demandaient 10 pages par requête, corrigé a37e4baf). Relance
   depuis dev le 07/12 en attendant.
2. **Bouton pause au centre de la bande-annonce** : un clic pile au centre,
   contrôles affichés, met en pause au lieu d'ouvrir.
3. **HTML de `/fr` rendu en anglais** — FAIT le 07/12 (3dde0a2a, 6348962b) :
   une instance i18next par requête (lib/i18n/ssr.ts) quand le chemin
   d'origine commence par /fr ; le document embarque les seules chaînes lues
   (~1,3 ko, +0,7 ko compressé sur l'accueil). Mesuré sur dev : accueil, fiche,
   planning, recherche en français dès la première image, 0 erreur
   d'hydratation. Restent en anglais au rendu les pages statiques (populaires,
   paramètres… : bascule en ~30 ms) et une URL /en vue par un visiteur
   français.
4. **L'aperçu cache la flèche droite** du carrousel (ci-dessus).

## Plan

### A. Corriger le clic perdu (constat 1) — FAIT (voir ci-dessus)

1. `TrailerStage` : ne prendre le pointeur que **visible**
   (`attachment && visible`), sinon les clics passent à l'affiche dessous.
2. La bannière de l'aperçu et le lecteur ouvrent la fiche au clic (même
   chemin que le titre : `/en/anime/<id>`, intercepté par la pop-up). Les
   contrôles du lecteur (pause, son) gardent leur clic.
3. Mesure : `parcours-visuel.mjs` doit donner 0 clic perdu avec survol de
   450 ms, sur les 6 cas du banc ; vérifier à la main que pause / son du
   lecteur marchent encore.

### B. Rendre l'ouverture mobile moins chère (constat 2)

1. Trace CDP d'une ouverture mobile (CPU ×4) : quels composants coûtent les
   300-800 ms entre montage et peinture (onglets, épisodes, graphe,
   personnages montés trop tôt ?).
2. Selon la trace : monter d'abord héros + onglet visible, le reste à
   l'image d'après ou à l'approche ; précharger le code de la fiche plus tôt
   sur mobile (au premier appui sur une carte, pas 1,5 s après `load`).
3. Cible : fiche complète < 500 ms en mobile CPU ×4, premier clic compris.

### C. Vérifier l'aperçu au doigt sur un vrai téléphone (constat 3)

1. Luc : défiler lentement la recherche sur téléphone, voir si un aperçu
   s'ouvre tout seul.
2. Si oui : annuler le minuteur d'appui long sur `scroll` (et sur
   `pointercancel`) dans HoverPreviewProvider.

### D. Synopsis du héros en français dès le HTML (constat 4)

1. Traduire côté serveur les synopsis du héros de l'accueil (même cache que
   `/api/v2/translate`, donc pas de coût en plus une fois chaud) et les
   rendre dans la page ; le client part du texte traduit.
2. Vérifier le coût : la page d'accueil est en cache Cloudflare, la
   traduction ne tourne qu'au manqué.

### E. Affiches mobiles (constat 5)

1. Mesurer en 4G correcte ET en 4G lente : libérer les 3-4 affiches de la
   première rangée visible dès l'hydratation, garder le report pour le reste.

### F. Le banc

- `node tools/browser-check/parcours-visuel.mjs [--mobile] [--only accueil,carrousel,recos,pages,direct] [--out x.json]`
  (sous Git Bash : `MSYS_NO_PATHCONV=1`). ~5 min par passe, ~150 pages et
  fiches vues : espacer les passes (limiteur par IP).
- À relancer après A, B et D, bureau et mobile, et comparer les jalons.
- Limite connue : en mobile, les glissés de carrousel n'ont rien révélé
  (geste synthétique sur une piste `overflow-x`), à reprendre si on travaille
  les carrousels mobiles.
