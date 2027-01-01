# Répertoire des composants

Le mot que Luc emploie → le fichier → ses règles. **À lire avant de créer ou de modifier un de ces
éléments.** Un élément absent d'ici et utilisé à deux endroits : l'ajouter. Une règle change : la
changer ici et dans le fichier, le même jour.

Règle commune : **un élément = un fichier.** On le réutilise, on ne le redessine pas. S'il manque une
variante, on l'ajoute au composant.

| Le mot | Le fichier | Contrôle automatique |
| --- | --- | --- |
| Barre de défilement (scrollbar) | [styles/scrollbar.css](../styles/scrollbar.css), [PageScrollbar](../components/shared/PageScrollbar.tsx), [BarreListe](../components/shared/BarreListe.tsx), [ScrollGrip](../components/shared/ScrollGrip.tsx) | `check-composants` |
| Curseur (slider) | [Curseur](../components/shared/Curseur.tsx) ; note sur 10 au doigt : [StarSlider](../components/mobile/StarSlider.tsx) | `check-composants` |
| Interrupteur (toggle) | [Toggle](../components/shared/Toggle.tsx) | |
| Ligne de réglage | [Lignes](../components/settings/Lignes.tsx) | `check-composants` |
| Classer en tirant (glisser une ligne) | [useTri](../lib/hooks/useTri.ts) et [Poignee](../components/shared/Poignee.tsx) : listes du profil, lecteurs | |
| Petit « i » (explication d'un réglage) | [Aide](../components/settings/Aide.tsx), fenêtre et textes : [AideFenetre](../components/settings/AideFenetre.tsx), scènes : [aides/](../components/settings/aides/scene.tsx) | |
| Liste repliée (petite flèche) | `Deroulant` dans [Lignes](../components/settings/Lignes.tsx) | |
| Historique de visionnage | [history.tsx](../pages/en/history.tsx), lignes : [LigneHisto](../components/historique/LigneHisto.tsx), calculs : [historique.ts](../lib/profile/historique.ts). Ouvert depuis le menu du profil (Luc, 02/01/2027) | `check-historique`, `check-sync` |
| Menu du profil (popup de l'avatar) | PC : [MenuCompte](../components/shared/MenuCompte.tsx), verre des cartes du profil (flou 13 px, moins transparent), sans langue ni pastille (Luc, 28/12/2026) ; téléphone et tablette, où celui du PC n'existe pas : [AccountSheet](../components/shared/mobile/AccountSheet.tsx) | |
| Commandes du lecteur vidéo | [globals.css](../styles/globals.css), sous `.vds-player` : **ni bordure noire autour des icônes, ni ombre autour de la barre, et jamais d'icône qui passe au noir** (Luc, 29/12/2026). Sur une image claire, c'est l'image qui baisse derrière elles : le **plafond de lumière**, [Plafond](../components/watch/primary/Plafond.tsx). Il ne change rien à une scène sombre et **ne monte pas plus haut que juste au-dessus de la barre de progression**, en fondu, sans ligne visible **ni fin qu'on devine, même sur une image toute blanche** (Luc, 30/12/2026) ; aucun autre voile sur la vidéo ; Icônes, une seule source : [icones.tsx](../components/watch/primary/icones.tsx) ; lecture, suivant, volume, muet, réglages, Chromecast, télécharger, sous-titres, image dans l'image et plein écran **fournis par Luc** (29 et 30/12/2026), le reste dans l'ancien dessin ; **même taille à l'œil** : un dessin qui remplit trop son cadre se réduit dans `RETRAIT` (volume 0,88 : 0,8 était un poil trop petit ; Luc, 30/12/2026) ; **heure et chapitre à la même taille et à la même graisse** (`--as-heure`, 18 px au PC, 20 en plein écran, 600 ; Luc, 30/12/2026), dans la police du site comme tous les menus du lecteur ; **les coins restent ronds avec un menu ouvert**, et rien ne passe devant un menu (le gros bouton de lecture s'efface) ; bulle d'aide d'un bouton à nous : `data-bulle`, jamais `title`, la pastille à égale distance du dernier chiffre et de la première lettre (`--as-ecart`) ; aucun trait au bord : le noir derrière la vidéo rentre de 3 px ; **la vidéo n'est jamais rognée ni agrandie**, même pour cacher un bord sombre du fichier (Luc, 28/12/2026) | |
| Menu des réglages du lecteur | [globals.css](../styles/globals.css) (« MENU DES REGLAGES »), lignes dans [settingsRows](../components/watch/primary/settingsRows.tsx) et UniversalPlayer : **une section ouverte est seule**, avec son titre pour revenir ; tout le reste du menu disparaît (Automatisation, Lumières d'ambiance, Vitesse, Qualité…), **PC comme mobile** (Luc, 30/12/2026). **Il glisse à l'ouverture d'une section et au retour**, même en animations réduites ([menuRetour](../lib/player/menuRetour.ts)). Une nouvelle section entre dans `section` (`data-panel`), rien d'autre à écrire. **Il s'ouvre et se ferme vite** (0,14 s et 0,1 s au PC ; Luc, 30/12/2026) : nos lignes y restent même fermé, sinon sa hauteur s'anime à chaque ouverture ; **jamais de `:has()` sur le lecteur ou son menu** (une règle recalculait toute la page à chaque changement) : un attribut posé par le code (`data-section`, `data-menu-ouvert`). **Un menu du lecteur est toujours un vrai menu de Vidstack**, jamais un panneau posé dessus : sous-titres dans [MenuSousTitres](../components/watch/primary/MenuSousTitres.tsx) (panneau du bas au doigt). **Qualité** : celle de Vidstack quand le flux passe par hls.js, la nôtre pour AniZone ([nativeHls](../lib/watch/nativeHls.ts)), **au même endroit, tout en bas sous Vitesse** (Luc, 31/12/2026) ; rien si le lecteur n'en a qu'une | |
| Croix (fermer) | [closeButton](../components/fiche/closeButton.tsx) | |
| Fenêtre (modale, pop-up) | [AdaptiveDialog](../components/mobile/AdaptiveDialog.tsx) | `check-mobile` |
| Panneau du bas (mobile) | [Sheet](../components/mobile/Sheet.tsx), guide : [KIT.md](mobile/KIT.md) | `check-mobile` |
| Panneau de droite (PC) | [PanneauPC](../components/notifications/PanneauPC.tsx) et [panneau.ts](../lib/notifications/panneau.ts) | |
| Date du prochain épisode, sur le bouton de lecture | `formatNextEpDate` (PC), `formatNextEpCourt` (téléphone : « 05/12 15h56 », mois d'abord en anglais) dans [watchCta.ts](../lib/anime/watchCta.ts) | |
| Notice (petit message) | [noticeStore](../lib/notifications/noticeStore.ts), dessinée par [NoticeStack](../components/shared/NoticeStack.tsx) | |
| Animation d'arrivée d'un badge | [arrivee.tsx](../components/shared/arrivee.tsx) | |
| Télécommande de la télé (diffusion) | [Telecommande](../components/tele/Telecommande.tsx), réduite : [Reduite](../components/tele/Reduite.tsx) ; moteur : [seance.ts](../lib/tele/seance.ts) | `tele.mjs` |
| Image au survol de la barre de lecture | [HoverPreview](../components/watch/primary/HoverPreview.tsx) : **ne charge que ce qui est regardé** (l'image visée, puis quatre voisines si la souris s'arrête), s'arrête 1 s après la sortie, 30 morceaux de vidéo au plus par épisode (30/12/2026) | |
| Télécharger un épisode | [moteur.ts](../lib/telechargement/moteur.ts), dans le lecteur : **toujours un MP4**, jamais une playlist, en meilleure qualité, avec les sous-titres choisis dedans (Luc, 31/12/2026). La conversion se fait dans le navigateur, jamais sur Vercel. AniZone interdit la lecture de ses fichiers : l'épisode vient d'un autre lecteur de la même langue, et la notice le dit | `telecharger.mjs` |
| Attente et erreur du lecteur | [Attente](../components/watch/primary/Attente.tsx) : cadre noir, coins ronds, **une seule roue** (44 px, rose), ou un message et « Réessayer ». Aucun autre écran d'attente dans la page de lecture | |
| Indication d'une touche (volume, vitesse, avance) | [Indication](../components/watch/primary/Indication.tsx), au centre de la vidéo, moins d'une seconde ; au doigt, c'est [GestureOverlay](../components/watch/primary/GestureOverlay.tsx) | |
| Épisode suivant automatique | [SkipOverlay](../components/watch/primary/SkipOverlay.tsx) : pendant l'outro, compte à rebours de 5 s avec « Annuler » ; sans outro connu, **à la vraie fin**, jamais avant | |
| Langues des sous-titres | [langueSousTitres](../lib/watch/langueSousTitres.ts) (`partageLangues`) : **français, puis anglais, puis « Autres langues »** dès qu'il y a plus de 5 pistes (Luc, 30/12/2026), PC et mobile | |
| Apparitions dans le lecteur | [globals.css](../styles/globals.css) (« LE LECTEUR NE FAIT RIEN APPARAITRE »), avec [usePresence](../lib/hooks/usePresence.ts) : **rien n'y apparaît ni n'y disparaît d'un coup** (Luc, 31/12/2026), même en animations réduites. Un panneau : `as-menu` ; un calque sur la vidéo : `as-fondu` ; une icône qui change : `as-bascule` et une `key`. Une règle `prefers-reduced-motion` écrite pour le doigt porte aussi `(hover: none) and (pointer: coarse)`, sinon elle coupe le PC | |
| Boucle d'animation du lecteur | [boucle](../lib/player/boucle.ts) : elle **se repose quand il n'y a rien à dessiner**. Jamais de `requestAnimationFrame` sans fin (30/12/2026) | |
| Barre de progression à capsules, hors du lecteur | [BarreChapitres](../components/tele/BarreChapitres.tsx) | |
| Boutons d'une carte de notification | `PLEIN` et `DOUX` dans [CarteNotif](../components/notifications/CarteNotif.tsx), icônes : [IconeNotif](../components/notifications/IconeNotif.tsx) ; rose et gris, icône à côté du texte, léger grossissement (4 %) au survol, **ni lueur, ni montée, ni rebond** (Luc, 29/12/2026) | |
| Avatar de quelqu'un dans une liste (amis, demandes, recherche, affinité) | [FriendAvatar](../components/profile/FriendAvatar.tsx) : photo, cadrage **et cadre** choisis au studio, comme sur son profil (Luc, 29/12/2026) ; en grand : [FramedAvatar](../components/profile/FramedAvatar.tsx) | |
| Tuile de playlist (image, titre ou logo) | [Tuile](../components/playlists/Tuile.tsx), ouverture : [envol.ts](../lib/playlists/envol.ts), page : [Ouverte](../components/playlists/Ouverte.tsx) | `check-playlists` |
| Rangée de l'accueil | [Rangee](../components/home/Rangee.tsx) | |
| Rangée d'affiches de l'accueil (populaires, films, genres) | `Affiches` dans [Playlists](../components/home/Playlists.tsx) | |
| Bloc à onglets de l'accueil | [Bloc](../components/home/Bloc.tsx) | |
| Ce qui défile sur l'accueil (doigt, souris, flèches) | `Defile` dans [Rangee](../components/home/Rangee.tsx) ; `cran` : une grande carte à la fois | |
| Image fixe en haut de page, qui s'éteint au défilement | `as-hero-fixe` (globals.css), [useVoileBanniere](../lib/mobile/useVoileBanniere.ts) au doigt | Toujours `position: sticky`, **jamais un `transform` qui suit le défilement** : elle tremblait (Luc, 30/12/2026). Aucun ancêtre en `overflow: hidden`, seulement `clip`. Test : `tools/browser-check/image-fixe.mjs` |
| Amis qui regardent un anime, sur sa fiche | [AmisFiche](../components/anime/v2/AmisFiche.tsx) : sous « Partager », PC et téléphone. Un ami : son épisode et depuis quand ; plusieurs : leurs photos, la liste au clic ; aucun : rien. Les mêmes portes fermées que l'accueil, sans limite de date (Luc, 30/12/2026) | |
| Boutons « Lancer » et « Plus d'infos » de l'accueil | `.as-bouton` et `.as-bouton-doux` dans [playlists.css](../styles/playlists.css) : ceux du haut de la page, **ronds, rose et transparent**, jamais blancs (Luc, 30/12/2026). Le transparent est **le même partout**, et floute ce qu'il y a derrière (Luc, 01/01/2027) | |
| Affiche, image large (accueil et playlists) | `Affiche` et `Large` dans [Cartes](../components/home/Cartes.tsx) | |
| Sommaire d'une longue page : où l'on est, un clic pour aller ailleurs (paramètres, Toutes les playlists) | [Sommaire.tsx](../components/shared/Sommaire.tsx) : `useSommaire`, `ColonneSommaire` à gauche dès 1280 px, `PucesSommaire` en barre ailleurs. La section en cours est en rose (Luc, 01/01/2027) | |
| Choix en ligne (onglets d'un bloc, tri d'une playlist, Personnages ou Voix d'une fiche) | `.as-seg` dans [playlists.css](../styles/playlists.css), au doigt aussi : **le choisi est une case rose**, texte blanc, comme dans les paramètres (Luc, 30/12/2026). **Elle glisse toujours vers la case suivante**, d'une ligne à l'autre aussi, jamais un saut (Luc, 01/01/2027) : poser [CaseRose](../components/shared/CaseRose.tsx) dans le bouton choisi, **jamais un fond rose sur le bouton**. Vaut pour toutes les cases roses du site, hors `.as-seg` aussi (paramètres, studio, signalement). Test : `tools/browser-check/case-rose.mjs` | |
| Infos sur l'affiche (note, prochain épisode, VF…) | [InfosAffiche](../components/shared/InfosAffiche.tsx), style : [affiches.css](../styles/affiches.css), choix : [affichePrefs](../lib/prefs/affichePrefs.ts), réglage : [Affiches](../components/settings/Affiches.tsx) | `infos-affiches.mjs` |
| Pastille de diffusion (verte ou rouge, qui brille) | [PastilleDiffusion](../components/shared/PastilleDiffusion.tsx) | |
| Petite barre de recherche d'une page (playlists, sorties) | [ChampRecherche](../components/shared/ChampRecherche.tsx) | |
| Bouton de densité (combien d'images par rangée : 1, 2, 3, en boucle) | [Densite](../components/shared/Densite.tsx), né au studio du profil ; aussi sur Toutes les playlists et les sorties. Retenu par appareil (`useDensite`). Ce qu'on regarde reste à sa hauteur et les images glissent vers leur place ([regrille.ts](../lib/ui/regrille.ts)) (Luc, 01/01/2027) | |
| Fenêtre d'un personnage ou d'une voix (clic sur une carte de l'onglet Personnages) | [FenetrePerso](../components/anime/v2/FenetrePerso.tsx), données : [notre base](../lib/db/distribution.ts), refaite chaque nuit, sinon [AniList](../lib/anilist/distribution.ts). **En haut, toujours la même bannière, avec les deux ; à gauche, celui de la section d'où l'on vient** (Personnages : le personnage ; Voix : le comédien). Bas de bannière en dégradé vers la fenêtre, mais **bord des photos net** (dégradé essayé et refusé) ; derrière, `as-voile-flou` (Luc, 30/12/2026). Dessous, ses animés, ou les autres personnages du comédien (un personnage = une carte). La carte de l'onglet ne se retourne pas : essayé et refusé (Luc, 30/12/2026) | |
| Protection d'un élément global (fenêtre, bandeau, aperçu posé dans `_app`) | [Isole](../components/shared/Isole.tsx) : s'il plante, il disparaît et la page reste. Une page qui plante : [_error](../pages/_error.tsx), qui recharge une fois | |
| Icône de l'accueil (barre du bas) | [Torii](../components/shared/mobile/Torii.tsx) : un torii, plus la maison, **pour de bon** (Luc, 01/01/2027) | |
| Pluie de confettis | [Confettis](../components/shared/Confettis.tsx) : badge mythique, et nouvelle année ([NouvelAn](../components/shared/NouvelAn.tsx) : du 1er au 7 janvier, une fois par appareil, jamais sur une page de lecture ; joue aussi en animations réduites ; Luc, 01/01/2027) | |
| Cloche qui sonne (notification) | [useSonne](../lib/notifications/useSonne.ts) | |

## Barre de défilement

- **Un seul style, celui du profil** : blanc discret, plus clair au survol, encore plus quand on la
  tient. **Jamais rose.** Couleurs : `--as-barre`, `--as-barre-survol`, `--as-barre-tenue`.
- **La fine est toujours visible** : pâle au repos (`--as-barre-repos`), plus claire quand la souris est sur sa
  liste. Jamais transparente (25/12/2026, Luc : « plein de scroll bars ont disparu »). L'épaisse, elle, apparaît au
  défilement ou sous la souris.
- **La fiche d'un animé a l'épaisse**, en pop-up comme en pleine page.
- **Les pages « Playlists », une playlist ouverte et le Programme ont l'épaisse**, au doigt aussi (Luc, 01/01/2027), comme le profil.
- **Épaisse** (6 px, 8 au survol) : `<PageScrollbar />` pour une page entière, `<BarreListe />` pour un panneau de
  droite (posée juste après ce qui défile, qui porte `scrollbar-hide`).
- **Fine** (4 px, 6 au survol) pour un menu, une liste : **rien à écrire**, elle est d'office.
  12 px se laissent attraper, même si 4 seulement sont dessinés.
- `.as-scroller` : la montrer aussi à l'horizontale, et au doigt.
- Au doigt, une longue liste reçoit `ScrollGrip`, à poser juste après la liste (`as-grip-host`).
  **La page d'une fiche d'animé n'a aucune barre au doigt ; sa liste d'épisodes garde la sienne** (Luc, 26/12/2026).
- Au doigt, une barre qui fait défiler la page lit `clientY`, **jamais `screenY`** : sur iPhone, `screenY` suit le
  défilement, et 10 px de doigt menaient tout en bas (26/12/2026). `clientY` y saute aussi par moments : le passer
  dans [doigt.ts](../lib/mobile/doigt.ts).
- Rien d'autre n'habille une barre. Ailleurs, seul le **cacher** est permis (`scrollbar-width: none`).
- Piège : dans Chrome, `scrollbar-width: thin` éteint tout le reste. Ne jamais l'écrire.

## Infos sur l'affiche

- **Sur toutes les affiches qui jouent la bande-annonce au survol** (`previewAnchor`), jamais sur le poster d'une fiche (Luc, 01/01/2027).
  Chacun choisit dans Paramètres, Affiches. D'office : la pastille, la note et Nouveau (moins de 48 h). Au choix : « Dates », « Nombre d'épisodes », VF.
- **« Dates » et « Nombre d'épisodes » : deux réglages, jamais les deux à la fois sur une affiche** (Luc, 01/01/2027). Dates : à venir, la date de sortie ; en cours, le prochain épisode. Nombre d'épisodes : seulement une fois terminé.
- **« Nouveau » prend la place de la pastille** pendant 48 h, puis elle revient (Luc, 01/01/2027).
- **L'affiche des paramètres est un exemple, et ça se voit** : cadre en pointillés titré « Exemple », une phrase, et trois boutons gris, jamais roses. Le rose veut dire « réglage » (Luc, 01/01/2027).
- Dans les paramètres, survoler une ligne ne change rien à l'affiche : essayé et refusé (Luc, 01/01/2027).
- `InfosAffiche` est **le seul à les dessiner**. Pastille ou « Nouveau » en haut à gauche ; note en haut à droite ; date ou nombre d'épisodes en bas à gauche, VF en bas à droite.
- Ce que la rangée pose déjà (étiquette, bouton, ruban) garde sa place : les infos se décalent (affiches.css). Ce qu'elle dit déjà ne se répète pas (`sans`).
- Il se pose **après** ce qui est déjà sur l'image. La carte passe ce qu'elle sait ; le reste vient de l'aperçu, demandé seulement si une info allumée en manque.
- **Une carte qui est un épisode n'en porte aucune** (Luc, 01/01/2027) : « Tes amis regardent », les derniers épisodes sortis. Programme : la pastille seule, sur l'affiche. Bandes du profil : ta note remplace la note générale.

## Pastille de diffusion

- **Verte qui brille : en cours. Rouge qui brille : pas encore sorti. Terminé : rien.** Couleurs du premier AniScroll : `rgb(0,230,0)` et `rgb(230,0,0)`.
- **Seule la diffusion brille. La pastille d'une liste est fixe, sans lueur** (Luc, 01/01/2027).
- La lueur respire par son opacité, jamais par `box-shadow`, et joue aussi en animations réduites.

## Curseur

- `Curseur` : rail fin, remplissage d'accent, une poignée, tout le rail cliquable. `Plage` : deux poignées. La
  valeur va dans une case à taper à droite du titre, pas sur la poignée.
- `className` pour sa largeur (« w-32 »), `disabled`, `onReset` pour le double-clic.
- **Le même dessin partout** (Luc, 26/12/2026), celui des filtres de « Ma liste » : le remplissage s'arrête au centre
  de la poignée, qui grossit au survol. Aucun `<input type="range">` ailleurs.
- Au doigt, un curseur dans un `Sheet` porte `data-no-sheet-drag`.

## Ligne de réglage

- Dans les paramètres, tout vient de [Lignes](../components/settings/Lignes.tsx) : `Carte`, `Ligne`, `LigneCurseur`,
  `Choix`, `Groupe`. Une section = un fichier de `components/settings/`.
- **Un interrupteur et ses options sont un seul bloc** (`Groupe`, Luc, 26/12/2026). Éteint, les options restent
  visibles, grisées et bloquées. Rien n'apparaît, rien ne disparaît. Même case, sans trait ni retrait coloré.
- **Un curseur tient sur une ligne** : texte, rail, case. L'unité est **dans** la case, dont le bord droit tombe sous
  celui de l'interrupteur (Luc, 26/12/2026). Trop étroit : le rail passe dessous.
- Dans un `Groupe`, le texte d'une option est plus petit et plus gris que celui d'un réglage.
- **Tous les `Choix` ont la même largeur et des cases égales.** Un mot trop long se raccourcit, la case ne grandit pas.
- **Un réglage compliqué porte un « i »** (`aide={<Aide id="…" />}`) : une petite fenêtre, une scène, deux à
  quatre phrases dans `settings.aide.<id>` (les deux langues). Le « i » tient au dernier mot du titre (`TitreAide`).
- **Une scène d'explication montre les vrais composants du site** (`Scene` et `useEtapes` dans `settings/aides/scene`),
  avec Frieren en exemple, jamais un dessin schématique (Luc, 27/12/2026). Exception : la lumière
  d'ambiance montre un fond d'écran animé, tout en couleurs, car une vidéo d'anime divulgâche. Elle part toute seule et en boucle, même si
  l'appareil demande moins de mouvement. Rien ne s'y clique, rien n'y est écrit. États : « On » / « Off », en français aussi.
- Une phrase courte par réglage, tutoiement, pas de note grise répétée.

- Une ligne se règle sur la place qu'elle a (`flex-wrap`), jamais sur la largeur de l'écran : le panneau de droite
  descend à 400 px sur un grand écran.
- **Classer des lignes : `useTri`**, une poignée à six points, jamais grisée. Si un mode automatique est allumé, tirer
  l'éteint.

## Interrupteur

- `role="switch"` et `aria-checked` ; toute la ligne porte le titre et une phrase d'explication.
- Il agit tout de suite : pas de bouton « Enregistrer ».
- Le même partout (sorti des réglages le 26/12/2026) : ne pas le recopier.

## Croix

- `CLOSE_BTN` et `X_ICON` : même taille, même survol partout. En haut à droite, sous l'encoche au doigt.
- Échap et le geste retour ferment aussi.

## Fenêtre

- Toujours `AdaptiveDialog` : centrée sur PC, elle monte du bas au doigt.
- Un clic à côté ferme, sauf si un choix est obligatoire (`dismissible={false}`).
- **La page ne défile jamais derrière une fenêtre** (Luc, 30/12/2026) : `AdaptiveDialog` s'en charge ; une fenêtre à part appelle
  [useScrollLock](../lib/ui/scrollLock.ts). Jamais `body.style.overflow` : c'est `<html>` qui défile, ça ne bloque rien.
  Derrière une fenêtre de `<Fenetres>`, le panneau de droite est figé aussi. Essai : `tools/browser-check/verrou.mjs`.
- **Une seule fenêtre de réglages à la fois** (27/12/2026, Luc) : toute fenêtre ouverte depuis les paramètres, « i »
  compris, appelle [useUneSeule](../lib/ui/uneSeule.ts) ; la précédente se ferme.
- **Derrière une fenêtre de réglages, tout l'écran s'assombrit et se floute** (Luc, 30/12/2026), panneau de droite
  compris, en petit comme en étendu : il suffit de la mettre dans `<Fenetres>`, sans rien écrire.

## Panneau du bas

- `Sheet` : même coin arrondi, même poignée, même geste. Un seul geste ferme.
- **Petit trait du haut** : seulement sur un fond uni. Un panneau qui commence par une image passe `handle={false}` (Luc, 26/12/2026) ; il se tire quand même.
- Un menu posé en bas qu'on **étire** au doigt (studio du profil) : [useTiroir](../lib/mobile/useTiroir.ts). Trois positions : grand, moyen, rangé (seul l'en-tête dépasse). Il suit le doigt et finit en ressort. Sa poignée reste le petit trait gris, **jamais une flèche** (Luc, 26/12/2026).

## Boutons « Regarder » et « Info »

- **« Regarder » d'abord, « Info » ensuite**, partout (Luc, 26/12/2026).

## Aperçu au survol (PC)

[HoverPreviewProvider](../components/shared/HoverPreview/HoverPreviewProvider.tsx), un seul pour toutes les affiches du site.

- **Seule la main l'ouvre** (Luc, 30/12/2026) : on déplace la souris, elle s'arrête sur une affiche, puis le délai
  habituel. Un défilement (molette, pavé tactile, carrousel) n'ouvre jamais rien, même s'il s'arrête sur une affiche.
- **Après un défilement, il faut rebouger la souris** de plus de 6 px (`REPRISE_PX`), même sur la même affiche.

## Affiche en grand

- [AfficheEnGrand](../components/mobile/AfficheEnGrand.tsx) : grandit depuis sa place et y retourne, coins arrondis tout du long. Plusieurs images à parcourir : [ImageViewer](../components/mobile/ImageViewer.tsx).
- Garder le composant monté et piloter `open`, sinon il ne joue pas sa sortie.
- Sur PC : [AfficheEnGrandPC](../components/anime/v2/AfficheEnGrandPC.tsx), au clic sur l'affiche de la page d'un anime (Luc, 01/01/2027) :
  au milieu, flou et sombre autour, la croix du site en haut à droite. Un clic n'importe où ou Échap ferme.

## Panneau de droite

- Un seul à la fois : `ouvrePanneau("notifs")` ou `ouvrePanneau("reglages")`. Ouvrir l'un remplace l'autre.
- La page se resserre à côté. Largeur réglable, retenue : 500 px d'office, 740 au plus,
  jamais plus de la moitié de l'écran. Double-clic sur la poignée : 500.
- **Il passe avant la page** ([priorite.ts](../lib/ui/priorite.ts)) : dès l'ouverture et jusqu'aux premières affiches (4 s
  au plus), le travail de fond attend. Un nouveau préchargement qui pèse appelle `quandLibre()` avant de commencer.
- **Jamais vide**, notifications comme paramètres : tant que le code ou le compte n'a pas répondu, des formes grises
  ([Attente](../components/notifications/Attente.tsx)) à la place exacte des vraies. « Tu es à jour » attend la réponse. Changer la hauteur de l'en-tête = changer aussi `Attente` (banc `SEUL=gris`).
- D'un menu à l'autre, un volet glisse à la place de l'autre (`.as-volet`).
- **Le contenu bouge avec lui** ([plein.ts](../lib/notifications/plein.ts)), jamais un fondu à la fin ; cartes ×1,5, **une par ligne**, 880 px de large (Luc, 26/12/2026).
- **Le contour noir de la page** (8 px, `Bord` dans PanneauPC) rentre des bords de l'écran avec le panneau et y repart avec lui.
- **Toutes les cartes ont la même hauteur** : 164 px, PC et mobile ([CarteNotif](../components/notifications/CarteNotif.tsx)). La changer =
  changer aussi `Attente`. L'heure est à côté de l'étiquette ; carte étroite : le second bouton prend son mot court (`court`, textes.ts).
- **Plein écran** (à l'essai) : `BoutonPlein`, à gauche de la croix. La page dessous ne bouge pas ; Échap, ou suivre
  un lien, revient au panneau.
- Curseur dedans, où qu'il soit (marge, en-tête, barre) : **le contenu défile, la page jamais**, même si le contenu tient sans barre (`molette`, PanneauPC).
- Un nouveau contenu = une valeur de plus dans `Quoi` ([panneau.ts](../lib/notifications/panneau.ts)).
- Les réglages y sont **à l'essai** : retirer `onClick` dans
  [lienReglages.ts](../lib/notifications/lienReglages.ts) ramène la page `/settings`.

## Notice

- `notify(…)`, `notify.success`, `notify.error`. Un `id` quand le même message peut se répéter.
- Une phrase, une action au plus. Rien d'important ne vit seulement dans une notice : elle s'en va.

## Alerte sur l'appareil (push)

- **L'appui mène à la page dont elle parle** (Luc, 25/12/2026) : lecture, lecture en VF, fiche ou profil. Jamais au menu
  des notifications, sauf une alerte groupée. Adresse : [textes.ts](../lib/notifications/textes.ts) ; arrivée :
  [mene.ts](../lib/notifications/mene.ts), et rien d'autre.
- Une demande d'ami arrive sur « Accepter / Refuser », éclairés un instant ([FriendButton](../components/profile/FriendButton.tsx)).
- Dans le doute (plusieurs alertes possibles), une notice « Ouvrir : … », jamais une page au hasard.

## Ouverture du lecteur (première image ou vignette)

- Décision : `lib/watch/ouverture.ts` ; juge du noir : `lisImage` dans `lib/watch/premiereImage.ts`.
- **Sans lecture automatique, on montre la première image de la vidéo. La vignette de l'épisode si, et seulement si, cette
  image est toute noire** (Luc, 29/12/2026). Une image blanche, un titre sur fond noir, un plan de nuit restent.
- **Jamais l'une puis l'autre.** Tant qu'on ne sait pas : du noir et la roue, même longtemps.
- Pixels illisibles (AniZone) : `lib/watch/cadreOuVignette.ts` compose l'image ou la vignette sans les lire.
- `check-ouverture.ts` (build-test) refuse tout retour en arrière.

## Animation d'arrivée

- Réservée aux badges : l'image surgit en haut au centre, puis la carte s'ouvre à côté et se referme.
- Une notification n'a **pas de pop-up** : la cloche se balance, la pastille rebondit (`useSonne`).
- Les deux jouent même quand l'appareil coupe les animations (choix de Luc).
- Durées et courbes : seulement dans leur fichier.

## Puces des lecteurs

- **On ne montre que ce que le navigateur sait lire** (Luc, 25/12/2026) : ni gris, ni explication. Anizone n'existe donc
  pas dans Firefox ni dans Chrome d'avant 142. Même règle dans la télécommande
  ([serverVisibility.ts](../lib/watch/serverVisibility.ts)).

## Télécommande de la télé

- Design n° 2, choisi par Luc le 25/12/2026. À gauche tout ce qui agit sur l'épisode en cours, à droite uniquement
  les épisodes. « Arrêter » est à côté du nom de la télé, jamais en bas de la liste.
- **Barre identique à celle du lecteur** : capsules séparées par une petite coupure, **pas de jaune** pour l'intro ou
  l'outro. Le découpage est partagé ([chapitres.ts](../lib/watch/chapitres.ts)), les cotes sont dans `.as-capsules`.
- **Une intro jouée à la toute fin, sans outro, s'appelle « Outro » partout à l'écran** (Luc, 29/12/2026) : elle commence
  après 70 %, finit après 90 %, et il reste moins de 2 min. La base garde « intro ». Un nom se lit dans les segments
  de `nettoieSkips`, jamais dans les repères bruts.
- **Pas de toute petite bulle « Épisode »** (Luc, 30/12/2026) : 8 s ou moins avant l'intro, après l'outro ou entre les deux font
  partie du générique (`BULLE_MIN_S`). Un aperçu du prochain épisode dure au moins 14 s : il garde sa bulle.
- Étendue : la vidéo **en direct**, muette, dans une télé dessinée. **Réduite : l'image fixe, jamais la vidéo** (lenteur).
  Elle suit l'heure envoyée par la télé (`heureTele`) : elle ne part jamais avant elle, montre les mêmes sous-titres, et
  **un clic dessus met en pause ou relance** (Luc, 26/12/2026).
- **Avancer / reculer : la durée des réglages du lecteur** (`seekStep`), écrite dans le bouton (Luc, 26/12/2026).
- **Position** : pendant la diffusion, seule la télé l'enregistre, à la même fréquence que le site.
- La liste d'épisodes est celle de la page de lecture (`EpisodeLists`, avec `onPick` et `onSeason`). Changer de saison
  ne coupe pas la télé.
- « Ansembed · VOSTFR » ouvre le panneau [Lecteur](../components/tele/LecteurTele.tsx), au même endroit que
  « Sous-titres ». Rien de grisé. Un choix raté revient au lecteur précédent, à la même seconde.
- **Une seule entrée « Chromecast », toujours en direct d'abord** (Luc, 25/12/2026 : par l'ordinateur, ça saccade).
  Depuis Anizone ou Frembed, un lecteur de la même langue part à la place, et c'est dit. « Par cet ordinateur · image
  moins bonne » se choisit dans le panneau Lecteur, ou se propose seul si aucun lecteur direct n'existe
  (`sansDirect`). Choisir ensuite un lecteur direct quitte ce mode (`repasseDirect`).
- **Par l'ordinateur, étendue : l'image fixe aussi.** Il lit et envoie déjà l'épisode, pas de seconde vidéo.
- « Sous-titres » règle la télé seulement ; ces réglages sont rangés à part de ceux du lecteur. Ils se voient
  **pendant le geste** ; **jamais de phrase d'exemple** (Luc, 26/12/2026). **Français d'office** en VOSTFR ;
  un autre choix vaut jusqu'à la fin de la diffusion. Les pistes « Forced » s'appellent « Panneaux seulement », en dernier.
- **Elle ne se montre que si la télé a dit elle-même qu'elle lit** (`prete`, Luc, 25/12/2026). Avant, c'est le lecteur
  de la page qui dit « Connexion à la télé… », avec Annuler. Un échec coupe la liaison et rend la vidéo à la page.
- **Sur la télé, la même barre** ([worker-tele/public](../worker-tele/public/tele.js), Luc, 26/12/2026) : capsules, pas de
  jaune, nom du morceau à côté du temps. Le site envoie son découpage et sa couleur ; la télé l'éclaircit (`CLARTE`),
  car le même rose y paraît trop sombre. Ni flou ni effet lourd : un Chromecast de 2015 doit suivre.
- **Écran de pause de la télé** (Luc, 26/12/2026) : le bouton pause au milieu de l'écran, la couverture de l'animé, petite,
  à gauche du titre et de l'épisode. Pendant un chargement, la roue seule. Les couleurs sont validées, ne pas y toucher.
- Elle suit d'une page à l'autre. Fermer la fenêtre la réduit ; seul « Arrêter » coupe la télé.
- **La réduite est au centre en bas, détachée** (Luc, 27/12/2026) : ±5 s, pause, épisode suivant ; la progression sous l'épisode,
  qu'elle dépasse à peine. **Une seule ligne au doigt** : image, titre et progression, pause, suivant, sans les ±5 s. Elle ne se déplace pas ; au doigt, la tirer vers le haut l'agrandit.
- **Pause : le rond blanc de la grande télécommande**, 44 px partout (Luc, 27/12/2026).
- **Sur le lecteur de la page** : « Ouvrir la télécommande » et « Arrêter la diffusion » ([SurLaTele](../components/tele/SurLaTele.tsx) ; Luc,
  27/12/2026, à la place de « Regarder ici »).
- **La barre se montre dès que la télé annonce un épisode**, vidéo partie ou non.
- **« Diffuser » dit où en est le compte** (`ligneCompte`) : relié, déconnecté, refusé, coupé.
- **« Automatisation »** ([ReglagesTele](../components/tele/ReglagesTele.tsx)) : lecture auto, intro, outro, épisode suivant, comme dans
  le menu du lecteur. Ce sont ses réglages, changés partout à la fois. **« Audio »** ne paraît que si le lecteur a plusieurs langues.
- **Raccourcis clavier du lecteur**, personnalisés compris ([raccourcis.ts](../lib/tele/raccourcis.ts)) : télécommande étendue, et page de
  lecture pendant la diffusion. Jamais pendant qu'on écrit. Des appuis rapprochés font un seul saut.
- **Tout appareil du même compte la voit et commande la télé**, iPhone compris, sans code (Luc, 26/12/2026 ; [compte.ts](../lib/tele/compte.ts)).
  La télé est lancée par un ordinateur ou un Android, en Chromecast **ou par code**. **Un seul appareil automatise** (épisode suivant, intro,
  position) : le dernier utilisé (`pilote`). Le PC peut se fermer, la télé continue.
- **Pas de miniature à la place de l'image** : la dernière image vue, sinon un fond noir, jusqu'à la vidéo.
- **Pendant un saut, la télé montre l'image de l'aperçu** en attendant la sienne (`montreImage`).
- **Pas de veille** : la pause garde son image, sans logo qui bouge. Sans épisode, la télé est rendue après 10 minutes.
- **Animation à la connexion** (`intro`, tele.js) : une fois. Les lettres, à la lueur très discrète, montent en vague, **le nom ne bouge plus**, puis
  elles repartent en vague. **La vidéo n'attend jamais le logo** : il s'efface (0,5 s) à
  la première image qui bouge, sans durée minimale. Ni bandes, ni volets, ni barres de lumière (Luc, 27/12/2026).
- **Petite télé de la télécommande** : un sous-titre ne s'affiche que si son image est là, à la bonne heure (`montree`, EcranTele.tsx).
- L'interrupteur éteint a son fond posé dans `.as-tele-pc` : `bg-white/15` n'existe pas sur PC (tailwind.config.js).

## Tuile de playlist et son ouverture (Luc, 28 et 29/12/2026)

- **Les 86 images, logos et polices sont validés** : ne pas y toucher sans demande. Ils viennent de
  [fabrique.py](../tools/playlists/fabrique.py) ; notes et statuts : [rafraichis.mjs](../tools/playlists/rafraichis.mjs).
- **Ajouter une playlist** (116 univers le 31/12/2026, à la suite de Monogatari). **Un univers doit être très connu ET avoir plusieurs saisons** (Luc : court, c’est bon, du moment qu’il y a au moins deux saisons ; 2 titres au moins) ; sa place dans la section s’écrit dans [ordre-univers.json](../tools/playlists/ordre-univers.json), les plus connus d’abord : une entrée dans [univers.json](../tools/playlists/univers.json),
  puis [ajoute.py](../tools/playlists/ajoute.py). Visuel **officiel**, coloré, reconnaissable tout de suite, jamais une image déjà prise par une autre
  tuile ; le visage du héros **hors du logo** (`zone` recadre) ; vrai logo, français ou anglais ; animes dans l'ordre de sortie.
- **Ajouter une envie** (16 le 01/01/2027 ; Luc : « un film ce soir, pour débuter, c'est bien, mais c'est un peu vide ») : comme un thème, dans
  [envies.json](../tools/playlists/envies.json). Une situation ou une humeur, jamais un genre déjà là.
- **Ajouter une époque** : [epoques.json](../tools/playlists/epoques.json), puis `ajoute.py` (Années 2020, le 01/01/2027).
- **Ajouter un thème** (36 le 01/01/2027) : une entrée dans [themes.json](../tools/playlists/themes.json), puis `ajoute.py`. Un nom court, sur une
  ligne, dessiné avec une police que les autres n'ont pas ([titres.py](../tools/playlists/titres.py)) ; 24 animes au plus, les plus parlants d'abord.
- Le titre est centré à l'œil, en français et en anglais ; un vrai logo quand il existe.
- **Ombre des titres : noire.** L'ombre colorée (essayée, retirée) et les gros effets sur les lettres (« PowerPoint 2010 ») sont refusés (Luc, 01/01/2027).
- **Playlist ouverte : une grille d'affiches à la suite, jamais un carrousel**, grande image derrière, titre en bas à gauche.
- **« Voir plus d’animes »**, gros bouton rose sous les affiches (Luc, 01/01/2027) : 24 animes de plus du même genre, thème, studio, époque ou plateforme, demandés
  à AniList par le navigateur ([suite.ts](../lib/playlists/suite.ts) ; une nouvelle playlist y met son filtre). Pas pour un univers, déjà complet, ni pour ADN, qu'AniList ne connaît pas.
- **Ordres** (Luc, 01/01/2027) : **Pour toi** (notre sélection de bons animes, la même pour tous : ranger selon les goûts du visiteur a été essayé et refusé),
  **Tendances**, **Mieux notés**, **Nouveautés**. Les trois derniers sont le vrai classement d'AniList pour tout le sujet, et « Voir plus » continue le même : jamais nos 24 animes remis en ordre.
  Univers : Ordre de sortie, Mieux notés. Refusés : « Notre ordre », « Popularité », « Moins connus ». **Changer d'ordre est immédiat** (Luc, 01/01/2027 : « accélérer grandement ») : les 24 premiers de chaque ordre sont dans la page, 72 pour « Voir plus » ([playlist-rangs](../pages/api/v2/playlist-rangs.ts)), calculés chaque nuit par [rangs.ts](../tools/playlists/rangs.ts) ; **jamais une demande à AniList au changement d'ordre**. Plus loin, ou sans classement de la nuit : le navigateur demande à AniList, puis à notre base ([playlist-secours](../pages/api/v2/playlist-secours.ts)).
  Au changement d'ordre, tout ce qu'on voit est posé en 0,35 s ; les affiches se chargent d'avance ([precharge.ts](../lib/images/precharge.ts)). Test : `tools/browser-check/playlist-vitesse.mjs`.
- **Aucun saut d'un pixel à la fin d'une animation** (Luc, 01/01/2027) : largeur, hauteur et place d'une tuile sont des **nombres entiers de pixels** (« PIXELS ENTIERS » dans
  [playlists.css](../styles/playlists.css)), et le vol vise l'endroit exact où le navigateur pose l'image (`entiere`, envol.ts).
- **Chargement** : titres et logos attendent d'être près de l'écran, comme les images (220 d'un coup pesaient 6 Mo) ; la couleur moyenne de l'image (`c`) tient sa place.
- **À l'ouverture**, l'image part de la tuile et s'étend, le titre glisse à sa place, puis les affiches arrivent une à une. Le
  retour fait le chemin inverse. Elle joue même en animations réduites : le PC de Luc les annonce.
- **L'image du haut ne bouge pas** (Luc, 30/12/2026 : « comme dans le menu d'information de l'animé ») : le contenu passe dessus et
  elle s'éteint. Mêmes règles que la fiche : `as-hero-fixe` et `as-calque-barre` sur PC, `sticky` et `useVoileBanniere` au doigt.
- **Fermer : la croix du site, en haut à droite** (`CLOSE_BTN`, à la place de celle d'une fiche), visible même en défilant. Jamais
  de flèche à gauche (Luc, 30/12/2026). Croix et Échap lancent le retour eux-mêmes (`ferme`) ; lien direct : la croix mène à l'accueil.
- **Tout retour est animé**, même après avoir défilé. Seule exception : le geste du bord sur iPhone, que Safari anime déjà.
- **`transform` et `opacity` seulement** pour ce vol, jamais `clip-path` : il saccadait. Voile et fondu suivent le cadre, sans bord visible.
- **Aucune ligne entre l'image et le noir** (Luc, 30/12/2026) : coupés au même bord, entre deux pixels, image et dégradé en laissaient
  une, claire. L'image de la page s'arrête 2 px plus haut, sous le noir plein ; pendant le vol, `.as-envol-bord` couvre le bord.
- **« Toutes les playlists »** ([playlists.tsx](../pages/en/playlists.tsx) ; Luc, 30/12/2026) : sections **sur le noir de la page, sans aucune couleur** (refusées : « tu as juste
  rendu moche avec les couleurs »), séparées par **beaucoup d'espace** : 200 px sur PC, 100 au doigt (n° 7 sur 30, Luc, 01/01/2027). **À gauche, le sommaire des
  paramètres** dit où l'on est et mène aux autres sections ([Sommaire.tsx](../components/shared/Sommaire.tsx)) ; sous 1280 px, des puces collées en haut. En tête de section, **une bannière en bandes penchées** (n° 4 sur 20) et le nom en très grand, **ni nombre, ni phrase, ni filet**. **Aucune image sous le nom** : les
  bandes commencent après lui. Ce sont **des images des tuiles de la section** (remises à sa demande, Luc, 01/01/2027), et
  de vrais logos sur leurs couleurs pour Plateformes. 7 bandes sur PC, 5 sur tablette, 4 au téléphone (logos : 5, 3, 4, toujours entiers). **Tout est déplié à l'arrivée**, 4 grandes tuiles par ligne (3 sur tablette, 2 au téléphone) ;
  « Tout voir / Réduire » **dans la bannière, en bas à droite** (toute la bannière se clique), **toujours animé** ([repli.ts](../lib/ui/repli.ts)), rien sous les tuiles. **« Réduire » cache toutes les tuiles** (Luc, 01/01/2027 : « on ne doit pas avoir 4 playlists restantes ») : il reste la bannière et son nom, et les sections se rapprochent.
  En tête : titre, recherche et **bouton de densité** (Luc, 01/01/2027 : 4 par ligne d'office, puis 6, puis 2 ; tablette 3, 5, 2 ; téléphone 2, 3, 1), puis les sections. Pendant une recherche, le sommaire s'efface.
  **En descendant, la recherche et ce bouton s'éteignent, puis réapparaissent à gauche, sous « Époques »** (`useOutils`) : un fondu, jamais un glissement (Luc, 01/01/2027) ; sous 1280 px, ils deviennent deux boutons au début des puces.
  Recherche ([recherche.ts](../lib/playlists/recherche.ts)) par nom, catégorie et phrase, sans accents. Ce qui est réduit et cherché est retenu
  au retour, sinon l'image ne retrouve pas sa tuile.
- Test ciblé : `tools/browser-check/playlists.mjs` (`RETOUR=croix|echap|retour`, `DEFILE=1`, `ARRIVEE=/fr/schedule`,
  `CHERCHE=magie`) ; la ligne : `playlists-bord.mjs`.

## Historique de visionnage (Luc, 02/01/2027)

- **Seulement ce qui est regardé sur AniScroll**, jamais le fil AniList. Tout vient de la progression, épisode par épisode ; `artplayer_settings`
  n'a qu'une ligne par animé : ne jamais compter dessus.
- **Jour par jour** : les épisodes qui se suivent le même jour tiennent sur une ligne. « Plus regardés » et « A à Z » : une ligne par animé.
- **Les chiffres** : épisodes **finis** (80 %), animés regardés au moins une minute, temps **réellement** regardé. Ils suivent la recherche et les filtres.
- **Retirer** ne touche ni la liste ni AniList, et vaut sur tous les appareils (`removeProgress`) : l'entrée est vidée et datée, pas effacée,
  sinon le compte la rapporterait.

## L'accueil (Luc, 29 et 30/12/2026)

- **Jamais de contour blanc, ni au survol ni pour un choix** (Luc, 30/12/2026 : « sur le site, on ne fait jamais ça »). Au survol, l'image
  d'une carte grossit de 4 % dans son cadre et son titre passe au rose ; une tuile de playlist grossit de 3 %. Ce qui est choisi est rose.
- **Rien ne borde un coin arrondi** (Luc, 01/01/2027 : « un petit bord blanc de 1 pixel ») : le fond d'attente d'une image arrondie passe par
  `as-clip-bg` ([globals.css](../styles/globals.css)) et `fondClip` ([Cartes](../components/home/Cartes.tsx)), rentré d'un pixel ; jamais un
  `background` sur la boîte qui découpe l'image, ni de filet blanc posé dessus. **Un voile sombre sur l'image** laisse lui aussi un bord clair s'il
  est coupé par le même arrondi : arrondir l'image et non la boîte (`.as-reco`, `.as-tuile`), ou réunir image et voile (`opacity: 0.999`, `.as-ms-bande`).
- **Chaque rangée commence pareil** : titre, une phrase, « Tout voir » (`Tete`). **Sauf les rangées d'affiches du bas** : le titre seul et « Tout voir ».
- **L'ordre** ([index.tsx](../pages/en/index.tsx)) : En cours, Pour toi, Playlists, En ce moment, le bandeau des sorties, Les meilleurs de la saison, Tes amis regardent,
  Animes populaires, Films populaires, puis trois genres : Action, Romance, Fantastique.
- **« Animes populaires », « Films populaires » et les genres** (Luc, 31/12/2026) : des affiches, la note en haut à droite, « Tout voir ». **Jamais
  de tuile de playlist à gauche, ni d'image large pour les films.** Les deux premières suivent la popularité d'AniList, comme leur « Tout voir » ;
  un anime déjà montré plus haut ne revient pas dans les genres. Ni « Incontournables », ni « Un film ce soir », ni genre de la semaine.
- **Plus de « Vu récemment » sur l'accueil** (Luc, 02/01/2027) : « En cours » sert à reprendre, le reste est dans l'historique de visionnage.
- **Épisodes = cartes larges, séries = affiches.** « Tes amis regardent » montre des épisodes, « En cours » des bannières ou des affiches, au choix.
- **« En cours » : seulement ce que la personne regarde** (Luc, 01/01/2027) : toute sa liste « En cours », que la série sorte encore (One Piece)
  ou soit finie, **le dernier regardé d'abord**. Jamais complétée par des animés populaires. Un épisode sorti et pas vu garde son point rose, à sa place.
  Les infos d'affiche (note, pastille…) sont sur les affiches **et** sur les bannières (Luc, 02/01/2027), sauf celles que la bannière écrit déjà.
  **Jusqu'à six animés : des bannières** ([FicheCours](../components/home/FicheCours.tsx) ; Luc, 01/01/2027, n° 2 sur 20) : affiche, logo, avancement,
  « Épisode 127 » et « Plus d'infos », rien d'autre ; chaque ligne est pleine. **Dès sept : encore des bannières d'office** (Luc, 02/01/2027), et le choix **« Bannières / Affiches »**, dans cet ordre
  (`.as-seg.as-formes`, chaque mot avec la forme de ses cartes ; Luc, 01/01/2027, n° 5 sur 20) à côté du titre, dessous au téléphone. Bannières : une ligne qui défile ; choix retenu sur l'appareil. Au téléphone, une seule bannière, le bouton dès deux.
  À jour : pas de bouton d'épisode, la date du prochain.
- **La grande carte « Pour toi »** ([PourToi](../components/home/PourToi.tsx), choix : [propositions.ts](../lib/home/propositions.ts)) propose
  la suite d'un anime fini, un conseil, un anime laissé en route ou un « À voir ». **Aucune ligne n'explique pourquoi** (« Parce que tu as aimé… » retiré par Luc, 31/12/2026). Le réglage (Tout, La suite,
  Recommandés, À reprendre, À voir) reste sur l'appareil. **On passe d'une proposition à l'autre** en glissant (doigt, souris) ou par les
  flèches, une carte à la fois ; jamais d'un réglage à l'autre. Pas de bouton « Une autre ». **Ni note, ni date, ni nombre d'épisodes** (Luc, 01/01/2027) : titre, résumé, boutons. **L'affiche est à gauche du texte** (Luc, 31/12/2026 : la bannière seule ne
  suffit pas à reconnaître l'anime), le tout centré en hauteur sur PC ; au téléphone, à gauche du titre, le résumé et les boutons dessous.
- **« À reprendre »** : « En pause », et « En cours » sans épisode vu depuis 30 jours (`LACHE_JOURS`). Jamais les abandonnés.
- **Des onglets seulement pour choisir** (Pour toi, Playlists, En ce moment, un ami), tous de la même hauteur. Ce qui est à toi et les sélections ont
  leur propre rangée. Onglet ou rangée vide : rien ne s'affiche. L'onglet choisi est retenu au retour.
- **Changer d'onglet est une vraie transition** ([passage.ts](../lib/home/passage.ts) ; Luc, 01/01/2027 : « juste une petite fondue, pas folle »),
  la même pour tous les blocs, dans le sens de l'onglet touché : la case rose s'étire et glisse, les cartes partent puis arrivent l'une après
  l'autre ; « Pour toi » : la nouvelle carte recouvre l'ancienne, qui recule, puis l'affiche et le texte se posent. `transform` et `opacity`
  seulement. Un nouveau bloc l'a d'office en passant par `Bloc`. Test : `tools/browser-check/passage.mjs`.
- **Tailles des cartes** : `--as-poster-l`, `--as-large-l`, `--as-tuile-l` en tête de [playlists.css](../styles/playlists.css) ; Luc les veut grandes. Playlists : **une seule ligne** de tuiles, jamais deux (Luc, 30/12/2026).
- Sans compte ni liste, « Pour toi » propose les mieux notés de la saison.
- Les flèches ne sont que pour la souris ; au doigt, on fait glisser.
- **Le grand carrousel tout en haut suit Hayase à l'identique, avec 3 animés de plus (8 au lieu de 5)** (Luc, 30/12/2026) : les 15 mieux notés
  de la saison, déjà sortis, avec une bannière ou une bande-annonce, dans l'ordre fixe de Hayase (`pickHeroRotation`, [index.tsx](../pages/en/index.tsx)).
  Ce ne sont pas les tendances, et c'est voulu.
- **« Les meilleurs de la saison »** ([MeilleursSaison](../components/home/MeilleursSaison.tsx) ; Luc, 30/12/2026 ; les quatre bords de l'image se fondent dans le noir **de la même largeur partout, coins compris** : un seul `box-shadow` intérieur, jamais un dégradé par côté, 01/01/2027 ; **pas de fond sombre derrière le texte** : ombre courte, 5 px au plus, 02/01/2027) : un vrai classement,
  du n° 1 au n° 9, avec une bannière par rang (petite affiche, titre, note), grise, qui prend ses couleurs au survol et quand elle est choisie.
  Sous le logo, **ni note ni nombre d'épisodes** (Luc, 01/01/2027) : la note est dans le classement.
  **Au clic**, jamais au survol, son image arrive en **fondu de cinéma** (choix de Luc, n° 10 sur 15, 30/12/2026) : fondu de 0,52 s
  et léger recul (1,09 vers 1 en 1,3 s), plus d'affiche qui grandit ; puis le numéro et le vrai logo arrivent.
  **Numéro blanc, trait rose, logo, sur une même ligne** (Luc, 30/12/2026, choisi parmi 20) : jamais un chiffre géant sur l'image.
  **Chaque bannière garde son image sur toute sa longueur** : assombrie à gauche sous le chiffre et l'affiche, nette à droite, un peu plus claire
  quand elle est choisie ; jamais une couleur unie. **Rien n'y bouge au survol**, ni l'affiche ni l'image. **L'image va d'un bord
  à l'autre de l'écran**, aussi derrière le classement, un peu assombrie ; le titre du bloc est **posé dessus**, jamais seul sur du noir. Seuls
  le haut et le bas se fondent dans la page. Au doigt, les bannières sont sous l'image et toucher un rang y remonte. Test : `tools/browser-check/meilleurs.mjs`.
- **Le bandeau des sorties** ([Sorties](../components/home/Sorties.tsx) ; Luc, 01/01/2027, n° 18 sur 20) : l'année en très grand, **un gros bouton**
  « Voir les sorties », avec un calendrier, à droite ; **l'année à gauche, un trait rose, le texte juste dessous** (Luc, 01/01/2027, n° 2 sur 10), jamais au milieu des bannières. Derrière, **les mêmes bannières que la page** (les 50 plus attendus), en lignes penchées qui défilent sans fin, une sur deux dans l'autre sens.
  Elles avancent aussi quand l'ordinateur annonce des animations réduites (celui de Luc), s'arrêtent hors de l'écran, et ne se chargent qu'en approchant.
- **Le Programme** ([schedule](../pages/en/schedule/index.tsx) ; Luc, 02/01/2027) : **un seul menu, deux sections**, « Semaine » et « Année » (`?vue=annee` ;
  l'ancienne adresse `/releases` y mène). En tête ([Entete](../components/programme/Entete.tsx), n° 9 et 8 sur 20), **les bannières de l'année défilent en lignes penchées**
  ([Mur](../components/sorties/Mur.tsx), le même qu'à l'accueil), le titre en très grand, et les deux sections en gros boutons.
  [Semaine](../components/programme/Semaine.tsx) (n° 20 sur 20) : **les jours au milieu, en haut** ; la journée de haut en bas, l'heure à gauche, puis **l'affiche et la bannière côte à côte, de la même hauteur** ;
  un trait rose « Maintenant », ce qui est sorti assombri. La bannière est celle de la section Année si l'animé en a une, sinon celle d'AniList avec le titre en toutes lettres.
  Plusieurs épisodes sortis d'un coup : une seule ligne. Les jours et les heures sont ceux du visiteur. Données : [semaine.ts](../lib/programme/semaine.ts).
- **« Les sorties de 2027 »**, la section Année ([Annee.tsx](../components/sorties/Annee.tsx)) : **ce qu'AniList annonce pour l'année**, tous ensemble, **sans section « moins connus »**.
  **Les vrais inconnus n'y sont pas** (Luc, 01/01/2027, à propos de « Fanren Xiu Xian Zhuan Movie ») : il faut être dans la liste d'au moins 500 personnes sur AniList
  (`CONNU` dans [aJour.ts](../lib/sorties/aJour.ts), relu chaque jour). **Tous en bannière : sans bannière, un titre n'est pas affiché**,
  jamais d'affiche à la place ; un logo si possible, sinon le titre en toutes lettres. Avant de renoncer, chercher vraiment une image ; une belle affiche suffit, recadrée sur le visage.
  **Une petite recherche** dans la barre des choix (Luc, 01/01/2027) : elle regarde toute l'année, « Tous » s'allume ; choisir un mois l'efface.
  **Toutes les bannières suivent la même règle** (Luc, 01/01/2027 : « je ne comprends pas la logique ») : **l'image va d'un bord à l'autre**, les mêmes ombres à gauche sous le logo et à droite sous la date,
  **jamais de flou ni de côté prolongé** ([bande.py](../tools/sorties/bande.py) agrandit un peu l'image et décale le visage). Si le visage est trop coupé, changer d'image.
  Une image refaite **change d'adresse** (`v`, posé par `fabrique.py`) : sinon le navigateur garde l'ancienne une semaine (JoJo, 01/01/2027).
  **Trois boutons, jamais une barre de mois** (Luc, 01/01/2027) : « Tous », « Mois inconnu » et [le mois](../components/sorties/Mois.tsx) entre deux flèches, en **une seule boîte
  avec une toute petite vague entre les deux compartiments** (4 px de creux, jamais plus) ; au doigt, l'un sous l'autre.
  Toucher le mois ouvre **[la roulette](../components/sorties/Roulette.tsx)** (Luc, 01/01/2027, n° 3 sur 20 ; **plus de menu déroulant**) : un tambour en relief des douze mois,
  celui du milieu est choisi, et le bouton suit en direct **quand on la tourne, jamais pendant qu'elle s'ouvre** (Luc, 01/01/2027). Un ressort garde l'élan et se pose avec un léger rebond ; la case rose se resserre tant que ça tourne.
  Un cran de molette = un mois ; à la souris on l'attrape et on la lance ; **sa barre est celle du site, toujours visible** ; **les douze mois se choisissent** ; les vides sont un peu plus pâles, et la page y écrit « Rien de prévu pour l'instant » (Luc, 01/01/2027).
  **Elle passe par-dessus le tri et les bannières, rien ne descend** (Luc, 01/01/2027) ; toucher le mois choisi ou à côté la referme. Au doigt, **glisser sur les bannières change de mois** (`useSwipeTabs`), elles partent d'un côté et arrivent de l'autre.
  **Deux bannières par ligne d'office**, trois ou une au [bouton de densité](../components/shared/Densite.tsx) (Luc, 01/01/2027) ; au téléphone, une ou deux.
  **La page s'ouvre sur le mois où l'on est** ; en revenant d'une fiche, on la retrouve comme on l'a laissée. Deux tris : **Date de sortie** et
  **Popularité** (combien de personnes l'attendent sur AniList), **jamais de note, et aucune ligne d'explication** (Luc, 01/01/2027).
  **Ranger autrement est une vraie animation** ([rangement.ts](../lib/sorties/rangement.ts) ; Luc : « une animation plus jolie ») : ce qui reste à l'écran se
  soulève et plane en courbe vers sa place, ce qui part recule dans le noir, les nouvelles montent l'une après l'autre, la case rose glisse.
  Une [bannière](../components/sorties/Banniere.tsx) : logo à gauche, personnage au centre, pastille et année à droite. Dates et popularité relues sur AniList
  une fois par jour ([aJour.ts](../lib/sorties/aJour.ts)). Image, visage et logo de chaque titre sont **choisis à la main** : `tools/sorties/fabrique.py`.
  Test : `tools/browser-check/sorties.mjs`.
- **Un épisode n'ouvre jamais la pop-up de la bande-annonce** (Luc, 02/01/2027) : « Tes amis regardent » (`Large` dans [Cartes](../components/home/Cartes.tsx)), à la souris comme au doigt. Les affiches la gardent.
- **« Tes amis regardent » montre l'image de l'épisode**, déjà en cache (`readEpisodeStills`), sinon la bannière ; aussi quand
  l'appareil masque les images d'épisodes.
- **« Tes amis regardent » ne montre que des épisodes vus par tes amis** (Luc, 01/01/2027) : jamais de note, de favori ni d'« aimé par ».
  Le dernier épisode de chaque anime, sur 30 jours. En haut, « Tous », puis seulement les amis qui ont une carte ; aucun épisode : pas de bloc.
  **Les cartes remplissent la largeur** : 2, 3 ou 4 à la fois sur PC, la suite en faisant défiler ; 2 sur tablette ; au téléphone elles se font glisser.
  **Un seul épisode : jamais étiré** (Luc, 01/01/2027, « très très gros »). Il garde la taille qu'il aurait à deux, et la
  [fiche de l'anime](../components/home/FicheAmi.tsx) prend la place du second : fond, affiche, vrai logo, note, résumé, puis « Lancer l'épisode 1 »
  (ou « Reprendre l'épisode X », **le tien**, pas celui de l'ami) et « Plus d'infos ». Le logo est **le titre seul, sans personnage**.
  **Elle ne sert qu'à combler un trou** : rien au téléphone, où l'épisode remplit déjà la largeur ; sur tablette, à côté d'un épisode un peu plus petit. Image de 400 px de haut au plus. C'est le seul bloc dont la hauteur change d'un onglet à l'autre.
  Photo de 40 px, **jamais coupée** (le cadre dépasse de la photo), texte de 16 px.
- **« Tes amis regardent » suit le profil** : profil privé, blocs « Vu récemment » et « Reprendre » retirés, ou blocage : rien
  ne sort (`check-amis`).
