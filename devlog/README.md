# DEVLOG

Journal des decisions et des lecons apprises. **Le detail vit dans `devlog/`,
un fichier par sous-systeme** ; ce fichier-ci n'est qu'un etat courant et un
index.

> **En debut de session : lire CE fichier, et lui seul** (~5 k tokens). Puis
> ouvrir le devlog du domaine sur lequel on travaille, et `grep` le reste a la
> demande. Le journal complet fait ~390 Ko / ~110 k tokens : le charger en
> entier consommait la moitie d'une fenetre de contexte avant la premiere
> question.

En fin de session, ajouter l'entree **dans le devlog du domaine**, en tete de
fichier, et sa ligne dans l'index ci-dessous. Regle de classement : le domaine
est celui **ou vit le code**, pas celui du symptome.

Le changelog du site (`changelog/`) ne se fabrique PAS a partir d'ici : il se
construit depuis `git log --since=<derniere release>`.

## Etat courant — 2026-08-29

- **v0.0.8 en production** depuis le 29/08 (PR #8, 237 commits). `origin/main`
  et `origin/dev` sont au meme point. Contenu : nouvelle page de visionnage,
  prochain episode + rappel, classement des lecteurs sur leurs performances
  mesurees, numerotation des saisons corrigee (JJK, AoT, MHA), TMDB devant
  ani.zip ET devant AniList pour les vignettes d'episode, fondu au blanc traite
  comme un fondu au noir.
- **Six caches ont monte de version** avec cette release — `seasonChain:v11`,
  `seasonList:v22`, `tmdbStills:v3`, `episode:v11`, et cote client
  `as:firstframe:v2`. La prod les reconstruit a la premiere visite : ne pas
  juger une page sur son premier chargement post-deploiement.
- La v0.0.7 (16/08, PR #6) avait demande une resolution de conflit : trois
  correctifs CI/cron commites sur les deux branches. Piege a retenir,
  **independant de la release** : `refresh-fanarts.yml` s'etait auto-merge
  *sans conflit* en dupliquant tout le bloc classifieur. La v0.0.8 n'a pas
  rencontre le cas (fusion a blanc verifiee avant d'ouvrir la PR, aucun
  workflow modifie des deux cotes), mais la verification reste a faire a chaque
  fois : l'absence de conflit ne prouve pas l'absence de degat.

## Chantiers ouverts

- **Worker Cloudflare non deploye.** `/w/status` et la journalisation des
  echecs d'ecriture Turso sont sur `main` mais pas en ligne : il faut un
  `wrangler deploy` + poser les secrets `TURSO_ADMIN_URL` / `TURSO_ADMIN_TOKEN`.
  Les analytics visiteurs sont muettes depuis le 11/07. -> `devlog/infra.md`
- **`TMDB_API_KEY` absente de l'environnement Preview** (presente en
  Production). Tout ce qui depend de TMDB tourne desactive en silence sur
  dev.aniscroll.com. -> `devlog/site.md`
- **Multi-parties OP/ED inerte sous v2** (ouvert depuis le 06/08) : les
  fenetres par partie sont jetees par `detect_per_host`. -> `devlog/oped.md`
- **`frembed` declare mais jamais detecte** (ouvert depuis le 31/08) : il est
  dans `DISPLAYED_HOSTS` et `host_versions.json`, mais absent de `MULTI_HOSTS`
  et sans resolveur dans `bridge/resolve.mjs`. Ses spectateurs heritent donc des
  minutages OP/ED d'un autre encodage. -> `devlog/player.md`
- **ISR de la page anime a re-mesurer** (ouvert depuis le 03/08) : la mesure
  du hit CDN etait faussee par un cron supprime. -> `devlog/infra.md`
- **Surveiller apres la v0.0.8** : le compteur Upstash sur 48 h — six caches
  reconstruits d'un coup, c'est exactement le profil qui sature le plafond
  gratuit en milieu de mois (`devlog/infra.md`). Etat au 29/08 : 6 685
  commandes/jour, **40 %** du plafond en projection — confortable.
- **Le cout qui montait etait celui du Worker Cloudflare, pas Upstash** : 310
  requetes par visionnage contre un palier gratuit de 100 000/jour. Ramene a
  55 le 29/08 (PR #9). A re-mesurer si la page de lecture change encore.
- **Confirmer le cache SW perime** (21/09) : le correctif « video qui ne se
  recharge pas au reveil du PC » est pose, mais l'hypothese n'a pas ete vue a
  l'oeil. Sur dev : Cache Storage -> `apis`, chercher des entrees
  `/api/v2/source` et lire leur en-tete `date` ; et verifier que la mention
  **(ServiceWorker)** a disparu de la requete de source dans Network.
  -> `devlog/player.md`
- **Bandes noires 4:3** (Mobile Suit Gundam) : mesure faite, fichier 1440x1080
  sans bandes incrustees, donc la boite du lecteur reste en 16:9 alors que
  `videoRatio` sait la mesurer. Cause non tracee, correctif non ecrit.
  -> `devlog/player.md`

## Ou ecrire, ou chercher

| Domaine | Fichier | Entrees | Couvre |
| --- | --- | --: | --- |
| Apercu au survol & bandes-annonces | [`devlog/preview.md`](preview.md) | 34 | carte de survol, trailer, lumiere d'ambiance, blocage YouTube |
| Lecteur video & lecteurs distants | [`devlog/player.md`](player.md) | 60 | raccourcis, toasts, autoplay, plein ecran, w2g, lecteurs distants |
| Detecteur OP/ED | [`devlog/oped.md`](oped.md) | 14 | tools/opening-detector (v1) et opening-detector-v2, replis, audits, lots de mesure |
| Pages, saisons, relations & sources de donnees | [`devlog/site.md`](site.md) | 54 | saisons, graphe de franchise, hero, navbar, TMDB/fanart/ani.zip |
| Infra, cout, cache & releases | [`devlog/infra.md`](infra.md) | 18 | Upstash, Fluid CPU, crons, usage-monitor, analytics, releases |
| Mobile & tablette | [`devlog/mobile.md`](mobile.md) | 57 | kit, gestes, panneaux du bas, bancs de test ; le mode d'emploi est dans `docs/mobile/` |
| Comptes, identite & sauvegarde | [`devlog/comptes.md`](comptes.md) | 8 | invite local, compte AniScroll, lien AniList, cloudSync, sessions, onglet Users |

## Index des entrees

### Mobile & tablette — [`devlog/mobile.md`](mobile.md)

- 2026-12-31 — **Ce qui casse, page par page** : liste d'episodes qui chargeait sans fin, elements globaux isoles (`Isole`) ; `parcours-erreurs.mjs`
- 2026-12-31 (2) — **Moins de CPU par visite** : la session n'est plus relue par tous les onglets, la synchro n'envoie plus deux fois la meme copie ; `check-onglets.ts`
- 2027-01-02 — **Programme et sorties, un seul menu** : sections Semaine et Année, jours ranges a l'heure du visiteur, `/releases` redirige
- 2026-12-31 (3) — **Salon : l'etat se lisait vide** (`hgetall` a plat) : mauvais episode, mauvaise minute, verrou sans effet ; `check-salon.ts`
- 2026-12-31 — **Audit de securite des routes publiques** : resume injecte en HTML, limiteur contournable, lecteurs declares absents par n'importe qui, duree de connexion ; `check-securite.ts`
- 2026-12-31 (2) — **Le CPU de dev partait dans nos propres outils** : prechauffage reduit, verification de nuit hors de Vercel, faux « absent » quand AniList refuse
- 2027-01-01 (3) — **Playlists : les classements calculés la nuit**, déjà dans la page ; changer d'ordre ne demande plus rien à AniList (`tools/playlists/rangs.ts`) → [infra](infra.md)
- 2027-01-01 (2) — **Audit des taches GitHub** : trois taches vertes ecrivaient une panne comme « rien trouve » ; alarme « ne tourne plus » reparee ; `check-horaires.mjs`
- 2026-12-26 — **Paramètres, retouches** : 10 sections, `useTri`, sortie d’un épisode et sa VF, « À voir » en VF → [site](site.md)
- 2026-12-26 — **Paramètres : 8 sections, une seule logique** (`components/settings/Lignes.tsx`), curseurs identiques → [site](site.md)
- 2026-12-26 — **Lecteurs préférés et interdits** (`aniscroll:lecteurs`) : langue, puis ordre choisi, puis vitesse → [player](player.md)
- 2026-12-27 — **Aperçu, quatrième passe** : le bouton du son ne se contredit plus, trois appuis comptent au lieu d'un, lecteur prêt plus tôt → [mobile](mobile.md)
- 2026-12-27 — **Aperçu, troisième passe** : le lecteur en attente joue muet pour obtenir le son, lumières préparées (`tools/trailer-lumieres/`, `public/lumieres/`), ×3 → [mobile](mobile.md)
- 2026-12-27 — **Aperçu, suite** : une seule vidéo YouTube à ×5 (page fermée sur iPhone), son demandé au `click` seul, `tools/ios/apercu.mjs` → [mobile](mobile.md)
- 2026-12-27 — **Aperçu au doigt** : un seul lecteur gardé, donc le son dès le départ ; lumières calées sur la vidéo (`HoverPreview/ApercuVideo.tsx`) ; menu du studio à trois positions → [mobile](mobile.md)
- 2026-12-26 — **Douze retouches** : langue du compte enfin synchronisée, VF devant le dernier lecteur, vignettes, aperçu avec son et lumières, menu du studio à tirer (`lib/mobile/useTiroir.ts`), `mobile-retouches.mjs` → [mobile](mobile.md)
- 2026-12-26 — **Pages de test `/en/lab` retirées**, avec le code qui ne servait qu'à elles → [mobile](mobile.md)
- 2026-12-26 — **Données de l'app** : la copie du profil survit aux mises à jour, stockage protégé (`lib/mobile/stockage.ts`) → [mobile](mobile.md)
- 2026-12-26 — **Profil gardé sur le téléphone** (`lib/profile/copieProfil.ts`), images et fiches déjà vues aussi, bannière sans reflet → [mobile](mobile.md)
- 2026-12-26 — **Barre de Ma liste, suite** : positions impossibles du doigt écartées (`lib/mobile/doigt.ts`), clé Redis de l'accueil commune à la prod → [mobile](mobile.md)
- 2026-12-26 — **Barre de Ma liste** : emportée tout en bas (`screenY` faux sur iOS, `clientY` juste), plus de barre sur la fiche au doigt, « Animes en cours » à 15 → [mobile](mobile.md)
- 2026-12-26 — **Plein écran** : l'image et les bandes de lumière changent ensemble → [mobile](mobile.md)
- 2026-12-26 — **Plein écran** : heure restée affichée après un zoom, liseré, saut de Vidstack → [mobile](mobile.md)
- 2026-12-26 — **Bandes de lumière** : sans retard ni pavés, zoom plus léger → [mobile](mobile.md)
- 2026-12-26 — **Zoom du plein écran** : l'image suit les doigts, les bandes de lumière prolongent son bord → [mobile](mobile.md)
- 2026-12-26 — **Plein écran au doigt** : les lumières d'ambiance remplacent les bandes noires → [mobile](mobile.md)
- 2026-12-26 — **Notifications** : cartes d'une seule hauteur, une par ligne en plein écran, contour noir animé, molette partout dans le panneau → [mobile](mobile.md)
- 2026-12-25 — **Android : la page ne défilait plus** : `overscroll-behavior-y: none` retiré de `body`, scénario `defile` dans `mobile-gestes.mjs` → [mobile](mobile.md)
- 2026-12-25 — **Lot 14** : une alerte mène à sa page (lecture, VF, fiche, profil), même app déjà ouverte ; deux navigations coup sur coup au téléphone → [mobile](mobile.md)
- 2026-12-25 — **Lot 13** : l'appui iPhone n'ouvre plus la notification d'avant (un seul arbitre), squelettes des notifications et des paramètres → [mobile](mobile.md)
- 2026-12-25 — **Lot 12** : le menu des notifications passe avant la page qui charge, l'appui iPhone sans signal d'iOS, panneau à 500 px → [mobile](mobile.md)
- 2026-12-25 — **Lot 11** : menu des notifications déjà rempli à l'ouverture (490 → 62 ms), l'appui iPhone ouvre toujours la cloche, date courte sur le bouton de la fiche → [mobile](mobile.md)
- 2026-12-25 — **Lot 10** : toute notification part aussi aux appareils (site fermé compris), l'appui ouvre la cloche sur sa carte, barres de défilement de retour, plein écran qui suit → [mobile](mobile.md)
- 2026-12-25 — **Lot 9** : la cloche sonne au lieu d'une pop-up, vraie alerte rangée aussitôt, panneau en plein écran, `Curseur` et barre du profil partout → [mobile](mobile.md)
- 2026-12-25 — **Lot 8** : images AniList en direct (wsrv.nl les refuse), animation d'arrivée, rappels site fermé, réglages dans le panneau de droite, `docs/COMPOSANTS.md` et une seule barre de défilement
- 2026-12-25 — **Lot 7** : le panneau s'anime même animations coupées, « durée · Sub/VF · date », appui long sans effet, tache floue retirée
- 2026-12-25 — **Notifications, lot 6** : plus de bande-annonce ni d'historique, « Annuler » dans la notice du site, ouverture du panneau visible, bannière sous l'encoche (reflet)
- 2026-12-25 — **Notifications, lot 5** : panneau immédiat (variable CSS héritée : 0,7 s), cartes dépliées par le bas, « Activer » une seule fois, noms d'appareils, bancs à la vraie souris
- 2026-12-24 — **Notifications, lot 4** : panneau à droite sur PC (`--as-dock`), filtres, bande-annonce dans la carte, appui long, plantage lecture → autre anime corrigé
- 2026-12-24 — **Notifications, lot 3** : un seul menu, une carte par animé, boutons dans la carte, corbeille au glisser, bannière des amis, activation PC en un clic
- 2026-12-24 — **Notifications, lot 2** : cloche partagée entre appareils, glisser et historique, liens de fiche morts dans les panneaux, clés `aniscroll:ici:*`, badges regagnés, `boite.mjs`
- 2026-12-24 — **Notifications, lot 1** : push site fermé, « Mes appareils », carte illustrée, `web-push` 4, faux 410 de Google, `notifs.mjs`
- 2026-12-24 — **Bande-annonce, départ caché (essayé, retiré : on attend iOS)** : YouTube n'affiche rien quand on rend seulement le son, ×0,25 sous la vignette, appui → image 0,06 s, iOS et moteur 627.1
- 2026-12-24 — **Douzième essai de Luc** : bande-annonce visible dès la première image (4,7 → 0,7 s), calcul de la mémoire des couches YouTube
- 2026-12-24 — **Onzième essai de Luc** : page tuée puis relancée par WebKit, `reloadOnOnline` coupé, journal de la bande-annonce, `lib/ui/recharge.ts`, hauteur et dessin direct dans `/en/lab/trailer`
- 2026-12-24 — **Dixième essai de Luc** : barre du profil, `clientY` faux sur iOS quand la page défile sous le doigt (`screenY`), rectangle du lab
- 2026-12-24 — **Neuvième essai de Luc** : bande-annonce purgée par Safari (mémoire au carré du facteur), ×9 et départ allégé `.as-trailer-fente`, valeur libre dans `/en/lab/trailer`
- 2026-12-24 — **Huitième essai de Luc** : flou retiré barre en main (la vraie cause), bande-annonce ×100, noms des listes AniList relus, plus de « Watched using Moopa », `/en/lab/barre`
- 2026-12-24 — **Septième essai de Luc** : un seul lecteur YouTube à ×5, pages `no-store` au navigateur, liste montée d'avance, volume du téléphone, `/en/lab/trailer`, `mobile-barre.mjs`
- 2026-12-24 — **Sixième essai de Luc** : barre de défilement exacte (hauteur unique, bulle), bande-annonce ×32 sans flou, saut discret, volume qui suit le doigt, menu du graphe, rotation sans noir
- 2026-12-23 — **Cinquième essai de Luc** : pages gardées sous la vidéo, barre du bas unique, bande-annonce ×8, graphe au premier contact, listes fenêtrées, carrousel PC sur l'affiche du téléphone
- 2026-12-23 — **Quatrième essai de Luc** : pile de pages (croix = tout, bord = une), bande-annonce sans toucher YouTube, appui long en panneau, pochettes 404, graphe à prendre, volume Android, `mobile-appuis.mjs`
- 2026-12-23 — **Troisième essai de Luc** : bande-annonce ×4, trois retours depuis la fiche, page figée sous les fenêtres, plus de zoom, affiches TMDB au carrousel, recherche refaite, `mobile-retours.mjs`
- 2026-12-23 — **Deuxième essai de Luc** : bande-annonce qui fermait Safari (iframe ×2 au plus, lumières différées, `trailerSobre`), sections des réglages seules à l'écran, barre du profil au doigt, recherche sous le clavier, couleurs de la fiche
- 2026-12-23 — **Essai iPhone de Luc** : lecteur à deux habillages, page de lecture réordonnée, bande-annonce sans interface YouTube, Ma liste, bingo carré, carte musique collée, barres de défilement communes et poignée au doigt
- 2026-12-23 — **Interface d'application, lots 3 à 7** : rotation à source unique, graphe virtualisé, bande-annonce avec le son au premier appui, lumières légères, arrivée de page, tirer pour rafraîchir
- 2026-12-23 — **Interface d'application, lot 1** : plus de barre du haut sous 1024 px, onglets Ma liste et Profil, menu du profil, `--as-nav-extra` négatif, geste continu des panneaux
- 2026-12-23 — **Deuxième passe, lot G : la réponse à l'appui** : écran suivant peint avant le montage de la page (`installPaintFirst`), `:active` au doigt, vignette de bande-annonce différée, `start_url` `/en`
- 2026-12-22 — **Deuxième passe, lots B et C** : graphe des écrans `docs/mobile/SITE.md` contrôlé en CI, `mobile-panneaux.mjs`, 22 teintes Tailwind sans effet, service worker allégé de 3,1 Mo
- 2026-12-22 — **Deuxième passe, lot A : l'encoche** : `--as-nav-h` partout, `as-bleed`, croix de la fiche retirée au téléphone, bancs avec encoche simulée, `mobile-boites.mjs`
- 2026-12-22 — Lot 7 : budgets de fluidité mesurés et tenus, catalogues à la largeur de l'écran, vignettes du programme, économie de données respectée par la fiche
- 2026-12-22 — Lot 6 : réglages, raccourcis, pages fixes, hors ligne et admin au doigt ; sommaire des réglages qui recouvrait la page sous 1280 px ; plantage de la fiche revu dans Safari iOS
- 2026-12-22 — Lot 5 : profil et studio au doigt (reglages des blocs, badges et calendrier en panneau, menu du studio extensible, cadrage au pincement) ; studio illisible sur tablette en hauteur et sans barre en paysage corrige
- 2026-12-22 — Lot 4 : navigation et listes (filtres de recherche, Decouvrir au-dessus de la barre, jours du programme colles et glissables, Ma liste en panneaux, notices qui ne couvrent plus rien) ; annees 2025-2027 absentes du filtre
- 2026-12-22 — Lot 3 : le lecteur au doigt (appuis, glissement, plein ecran en tournant, menus du bas, salon) ; le menu Parametres du telephone ne montrait que « Vitesse »
- 2026-12-22 — Fiche qui plantait sur iPhone : lecteur YouTube monte sur chaque fiche avec un iframe de 71 600 px ; plus rien sans appui, taille normale au doigt
- 2026-12-22 — Lot 2 : la fiche anime au doigt (tirer pour fermer, glisser entre onglets, graphe lisible, images et notes en plein ecran) ; geste retour qui remontait la page corrige
- 2026-12-22 — Lot 1 : le kit mobile, quinze fenetres en panneau du bas, le geste retour par couche, le retour d'appui ; bancs de gestes et de fenetres PC

### Apercu au survol & bandes-annonces — [`devlog/preview.md`](preview.md)

- 2026-12-30 — L'aperçu ne s'ouvre plus en défilant (molette, pavé tactile, carrousel) : seul un vrai mouvement de souris l'arme, 6 px après un défilement
- 2026-12-20 — La bande-annonce démarre avant que la carte s'ouvre : image à 332 ms au lieu de 1 414 (dev) ; vidéo lancée cachée dès 80 ms de survol, un `else` la cachait ~650 ms de trop, seconde piste pour les retours, lueur chargée après l'image
- 2026-09-24 — En pause, la lumière gardait les couleurs d'autres scènes : le lecteur visible se met en pause TOUT SEUL quand le son est refusé (visiteur sans clic), la copie floutée muette continuait ; elle suit désormais l'état rapporté, pas seulement nos ordres
- 2026-09-21 — Le son du trailer qui continuait en fond sans carte : un `pauseVideo` avalé par un chargement, puis `reveal()` (et son `unMute`) appelé par le listener sans carte ouverte
- 2026-08-16 — Le trailer de la carte, parfois noir, et qui marchait « au bout de plusieurs essais »
- 2026-08-15 — Nettoyage de l'aperçu au survol
- 2026-08-15 — Le fondu bas de la carte, et le rail du hero rendu survolable
- 2026-08-14 — La page info sait enfin qu'un trailer est géo-bloqué
- 2026-08-14 — Le géo-blocage revient, par le lecteur cette fois  _(voir aussi `devlog/player.md`)_
- 2026-08-14 — Bandes noires, curseur, et un coût Vercel qui ne servait plus
- 2026-08-14 — Le lecteur est préchauffé au repos ; deux fautes du commit d'avant
- 2026-08-14 — Un seul lecteur pour toute la session
- 2026-08-14 — Le proxy trailer est supprimé, retour à l'embed nu
- 2026-08-14 — Ne pas déplacer le cadre : AGRANDIR le player
- 2026-08-14 — Existe-t-il un dépôt qui n'est PAS bloqué ? Non — et cobalt le prouve
- 2026-08-14 — « Et si c'était le navigateur du visiteur qui demandait ? »
- 2026-08-14 — Le Worker déployé et mesuré : rien n'a changé, et c'était prévisible  _(voir aussi `devlog/infra.md`)_
- 2026-08-14 — PO token : la porte s'ouvre, la pièce est vide
- 2026-08-14 — Le POT est lié à la SESSION, pas à l'adresse (et pourquoi ça ne suffit pas)
- 2026-08-14 — Reproduire yt-dlp : la table des clients est épuisée
- 2026-08-14 — Le bouton de l'embed, enfin PHOTOGRAPHIÉ
- 2026-08-14 — Lumière d'ambiance du survol : elle ne pouvait pas bouger
- 2026-08-13 (fin) — Copier la requête de référence valait tous les réglages
- 2026-08-13 (nuit) — Le 403 n'était pas un token, c'était du rationnement
- 2026-08-13 (soir) — Trailers : l'identité de session, et pourquoi elle ne doit servir qu'en secours
- 2026-08-13 — Trailers : c'est notre propre machinerie de reprise qui nourrissait le blocage
- 2026-08-11 — Trailers : le refus de YouTube ne se combat pas dans la requête
- 2026-08-09 (soir 2) — Le halo « tout autour » n'était pas le halo
- 2026-08-09 (soir) — Deux frames YouTube, un seul état : le bug du bouton fantôme
- 2026-08-09 — Le bouton de YouTube qu'on ne peut pas enlever, et le halo en retard
- 2026-08-09 — Le halo qui ne changeait pas de couleur, et le volume partagé
- 2026-08-09 — Le bouton pause qui s'affichait tout seul, et la lumière qui suit la vidéo
- 2026-08-09 — L'aperçu et la page info doivent montrer la MÊME bannière
- 2026-08-09 — Aperçu au survol : commandes, son, lumière d'ambiance
- 2026-08-08 (nuit) — `size-full` n'existe pas en Tailwind 3.3 : la bannière de l'aperçu était vide
- 2026-08-08 (nuit) — Carte de survol avec bande-annonce, portée de Hayase

### Lecteur video & lecteurs distants — [`devlog/player.md`](player.md)

- 2026-12-31 (5) — **Telecharger : un vrai MP4** : assemble dans le navigateur (Mediabunny), sous-titres `tx3g`, autre lecteur pour AniZone ; `telecharger.mjs`
- 2026-12-30 (7) — **Assombrissement derrière les boutons, aussi sur la vignette** avant la lecture (`Plafond.tsx`) → [player](player.md)
- 2026-12-30 (4) — **Plus de toute petite bulle** : 8 s ou moins collées à un générique en font partie → [player](player.md)
- 2026-12-30 (6) — **Écran blanc dans les images des chapitres** (bandes noires comptées comme du contenu), fondu, coins noirs du menu → [player](player.md)
- 2026-12-30 (5) — **Images des chapitres : un poids maximal** (Frembed en prenait 17 à 25 Mo), arrêt net au saut → [player](player.md)
- 2026-12-30 (4) — **Images des chapitres exactes, plus rapides, d'office sur AniZone** ; on renonce si la machine peine → [player](player.md)
- 2026-12-30 (3) — **Les menus du lecteur glissent aussi au PC**, heure et chapitre plus grands, pastille centrée → [player](player.md)
- 2026-12-30 (2) — **Barre toute rouge à 0:00** (Vidstack), une section des réglages est seule à l'écran, cinq icônes de Luc → [player](player.md)
- 2026-12-30 — **Plafond de lumière** : derrière les commandes, seul le clair baisse, pas plus haut que la barre ; icônes de Luc → [player](player.md)
- 2026-12-29 — **Une image par chapitre dans le menu Chapitres, sur tous les lecteurs** : début du morceau seulement, toutes ou aucune → [player](player.md)
- 2026-12-29 — **Anciennes icônes du lecteur remises** (sauf lecture, suivant, volume), plus de passage au noir → [player](player.md)
- 2026-12-29 — **Icônes du lecteur arrondies, blanches ou noires selon l'image**, ni bordure ni ombre → [player](player.md)
- 2026-12-26 (4) — **Pause en quittant l'onglet** (réglage), plus de glissement pour avancer au doigt
- 2026-12-29 — **La vignette passait avant la première image** : une vidéo pas encore peinte se lit transparente, prise pour du noir ; une seule décision par ouverture (`lib/watch/ouverture.ts`)
- 2026-12-28 — **anime-sama : un anime en plusieurs dossiers** (`as_suite`) : One Piece, D.Gray-man, JoJo ; 42 pages voir-anime reliées à la main → [player](player.md)
- 2026-12-27 — **Télé : télécommande liée au compte**, l'iPhone commande la télé lancée par le PC, sans code → [player](player.md)
- 2026-12-26 (5) — **Télé : notre lecteur HLS sur le Chromecast**, sauts, raccourcis, Automatique, Audio, animation, plus de veille → [player](player.md)
- 2026-12-26 — **Télé : sous-titres français d'office et réglés en direct, aperçu synchronisé, position gardée**, écran de pause → [player](player.md)
- 2026-12-26 — **Télé : démarrage plus rapide**, Chromecast depuis l'iPhone (Web Video Cast), récepteur à nous prêt mais non déployé → [player](player.md)
- 2026-12-25 — **Chromecast saccadé** : le mode par l'ordinateur restait actif pour tous les lecteurs ; l'envoi direct devient la règle → [player](player.md)
- 2026-12-25 — **La télécommande attend une preuve** : visible seulement quand la télé dit qu'elle lit, « Connexion… » et Annuler avant → [player](player.md)
- 2026-12-25 — **Anizone « disparu »** : Chrome d'avant 142 ne le lit pas, le chip reste gris et le dit ; choix du lecteur sur la télé, Anizone sur la page télé et AirPlay, essai « par cet ordinateur » → [player](player.md)
- 2026-12-25 — **La diffusion sur télé, refaite** : le Chromecast ouvrait une séance sans jamais envoyer la vidéo ; télécommande qui suit d'une page à l'autre, tv.aniscroll.com pour toute autre télé (code) → [player](player.md)
- 2026-12-25 — **Épisode lent à cause de son serveur** : cause mesurée, contournement essayé puis retiré → [player](player.md)
- 2026-12-25 — **La langue se choisit sur la fiche** : Sub / VF par animé (`animeLangPref`), VF par épisode d'après les copies (`/api/v2/langues`), même règle dans `earlySource` → [player](player.md)
- 2026-12-19 — **Une VOSTFR de frembed affichée en « VF »** (Ragna Crimson) : piste son sans langue + sous-titres français complets = VO ; 14 épisodes sur 26 043 réponses → [player](player.md)
- 2026-12-25 — **Une panne ne vide plus la base** : second échec exigé, chute en masse suspecte jamais écrite, ticket ; durées manquantes redevenues dues, contrôle étalé (`tools/sondes/credible.mjs`)
- 2026-12-19 — **La duree de chaque episode, par lecteur** : relevee par la veille au moment ou elle verifie le lecteur, par les copies de nuit et par `seed.mjs` ; cle de `episode_runtimes` refaite, CDN megaplay limite a ~2,5 requetes/s
- 2026-12-15 — **Banc de lecture par étages** (`/fr/lab/lecture`, `banc-lecture.mjs`) : du clic à la 1re image sans la fiche, 1,7 à 4,8 s ; `/source` (0,5-1,3 s) et le 1er segment (0,4-2,5 s) font l'essentiel ; anizone natif charge ses 4 fichiers un par un → [player](player.md)
- 2026-12-14 — **Copies des lecteurs à l'heure, adresse la plus rapide gagnante** : les crons GitHub partaient avec 8 à 16 h de retard (dernier épisode sorti prêt pour 39 séries sur 49, 44 après rattrapage) ; option `frais`, adresses anime-sama apprises par une seule machine ; la carte et `/source` font la course → [player](player.md)
- 2026-12-14 — **Sauts de 5 s sur anizone** : le lecteur natif de Chrome n'a que ~10 s d'avance ; on range les segments voisins dans le cache HTTP (`suisNatif`), 0,8-1,4 s → ~0,1 s, rien sur une ligne lente → [player](player.md)
- 2026-11-27 — **Vitesse des lecteurs** : progressif sur ansembed (clic → image 2,34 → 0,61 s), hls.js 1.7.4, prechauffage du Worker repare (il s appelait lui-meme), Workers Caching sur `proxy-dev`, Early Hints ; chargeur Range parallele mesure et rejete → [player](player.md)
- 2026-11-25 — **Anizone refuse Vercel et le Worker (403 par IP)** : page, master et .ass lus une fois depuis une IP acceptee par `tools/anizone/seed.mjs`, ranges dans `anizone_ep` / `anizone_sub` (base cache, sous-titres fr+en) ; le site lit la table, chip tu si l episode n y est pas → [player](player.md)
- 2026-11-25 — **Anizone, lu en HLS NATIF** : 3 chips (VF si son fr, VO si sous-titres fr, MULTI) sur un master multi-audio ; leur CDN n'autorise que l'origine anizone.to et refuse le Worker → `<video>` natif sans `crossorigin` (no-cors), master d'une piste son remonte en `blob:`, menu « Langue audio » ; `streamType: "on-demand"` obligatoire (sinon la mise en page Vidstack ne rend rien) ; sous-titres .ass par un relais cache ; correspondance par recherche Livewire → `anizone_map` ; absent sur Firefox

- 2026-11-10 — **Steel Ball Run : un épisode de retard = un décalage, pas Netflix** : anime-sama et voir-anime fusionnent le 1st STAGE (190327) en ep 1 ; 210482 servi sans décalage. Lignes player_map `manuel` (+1) respectées par la garde de saison et le vérificateur ; empreinte voir-anime coupe aussi au dernier « - … » (seules les 2 pages SBR gagnent une ancre). Le cas fondateur d'`airedAhead` (28/09) était ce décalage
- 2026-10-02 — **Lien à un minutage : viser puis vérifier** : le saut ne partait qu'une fois, sur le premier `<video>`, et le `tf` était perdu au nettoyage de l'URL ; cible tenue jusqu'à être atteinte, effet relancé sur le flux vidmoly, messages quand le lien vise un autre lecteur / un iframe ; cause chez Luc = `player_map` donne voir-anime **absent à tort** pour SnK → bascule frembed → minutage écarté sans un mot (table NON corrigée)
- 2026-10-01 (suite) — **Ouvrir à un minutage** : hls.js partait déjà du bon segment (mesuré : megaplay `00224`, frembed `00090`, ansembed `seg-61`), seul le compteur restait à 0:00 ; position posée avant toute donnée (MP4, non vérifiable au banc : sibnet refuse l'IP de test), sonde de 1re image et `warmStream` alignés sur la reprise ; **deux requêtes du même nom = deux qualités, pas un doublon** ; un `timeupdate` de synthèse au `can-play` fait repartir la lecture de 0:00 (retiré)
- 2026-10-01 — **« Les lecteurs sont lents » : le lecteur était rapide, le serveur froid** : banc `player-timeline.mjs` (une visite, chaque maillon) ; dev = prod, le temps part dans le document (2,3-5 s) puis la source (1,3-2,4 s) ; Turso avant AniList au rendu de la page, `getMediaMeta({ dbFirst })`, `getSources` megaplay en course, stale de dev remis à 1 j, une absence ne se redemande plus (1,7 s de roue pour relire le cache du navigateur), chien de garde 40 → 20 s, frembed jugé sur SA mesure ; première image à froid 8,05 → 4,80 s (megaplay) et 5,68 → 2,15 s (frembed) ; reste `retires` (Prisma, ~0,85 s sur lambda neuf)
- 2026-09-22 — **Un cache de verdicts positifs peut écarter, il ne peut pas élire** : la page info lisait le `ok` de l'instantané de disponibilité comme une liste blanche, donc élisait un hôte lent mais connu (sibnet, rang 4 sur One Piece ep 1) devant des mieux classés que personne n'avait essayés — `warmChain` s'arrêtant au premier succès, rien ne rattrapait ; on lit désormais `absent`. Les chips tardifs de frembed/ansembed sont le comportement voulu (sondes différées), pas un second bug. `sub=sub` est le drapeau `?dub=`, PAS la langue (fausse piste) ; les deux autres `confirmed:` restent légitimes — décision en direct, pas pari à froid
- 2026-09-20 (soir, 3) — **`verified` voulait dire deux choses** : 2 246 lignes `player_map` étaient *semées* depuis un audit figé, 3 seulement *contrôlées*, et le chemin de lecture honore `verified` sans garde de version → une ligne fausse d'algo 0 masquait un résolveur qui avait raison ; le vérificateur n'écrivait jamais `algo_version` (prérequis) ; `slugTitleConfidence` divisait par `min(slugLen, titleLen)`, donc un synonyme d'un mot (« JOKER ») certifiait `joker-game` à 1,00 — 6 496 lignes sur 6 962 affichaient 1,00 ; MyDubList branché comme juge EXTERIEUR (97,8 % de concordance, 12 désaccords = 12 vraies erreurs) et comme filtre VF côté navigateur (rétrogradation, jamais exclusion) ; incohérence de saison = preuve, donc rétrogradation immédiate ; **segments par le Worker mesurés puis abandonnés (amont 403, jeton lié à l'IP)**, mais le CDN autorise 100 jours de cache navigateur → préchauffage au survol rouvert aux flux directs
- 2026-09-20 (nuit) — ansembed passe devant voiranime : `speed` égal ne se départage PAS par l'ordre de déclaration (l'agrégat mesuré tranchait, 19,3 vs 19,6), rangs désormais sans ex aequo ; sonde de liveness (HEAD 3 s) réservée aux sondes de fond via `probe=1` ; le script du `<head>` ne s'abstient plus sous ordre de langues (cache de la SORTIE de la règle, `earlyPick`) ; relance de l'extraction ansembed ; **montage du lecteur mesuré à 1 ms → changement abandonné**
- 2026-09-20 (soir, 2) — `ReferenceError: SERVERS is not defined` : variable libre qu'aucun garde ne pouvait voir (JS, donc pas `tsc` ; valide, donc pas le build) → `no-undef` activé sur le JS ; le préfixe `/fr` ne couvrait pas `/_next/data/`, donc 404 → `_error` sur toute page SSR en français ; `megaplay` encore écrit en dur dans 7 fichiers de liens
- 2026-09-20 (soir) — frembed publie son catalogue (146 titres = 340 fiches AniList) : on l'essayait sur tout, 1,66 s par anime pour rien ; la page info publiait son pari et non son verdict ; `warmStream` avalait l'échec du segment ; chemin froid anime-sama parallélisé ; mémoire de l'hôte par anime ; épisode suivant préparé à l'apparition du bouton ; ~300 lignes d'hôtes morts retirées
- 2026-09-20 — hls.js jetait son premier segment (test de débit) et était téléchargé deux fois ; le bouton play s'affichait avant la première image ; le doute prépare le lecteur suivant ; `PREFERRED_FALLBACK_ORDER` inexistant lu dans un effet ; le gestionnaire d'erreurs hls jamais posé sur le lecteur par défaut
- 2026-09-19 — Frembed a déménagé (casa → surf, Referer de l'ancien domaine → 403) ; le lecteur démarre deux fois plus tôt (extraction dès /source, hls.js préchargé, test de débit remplacé par le débit mémorisé)
- 2026-08-31 — Frembed connait les films, et sendvid n'existe plus
- 2026-08-30 (soir) — Les sous-titres fantomes de frembed, et la position qui revenait
- 2026-08-30 (soir) — Un lecteur qui ne marche pas ne s'affiche plus
- 2026-08-30 — Frembed : le premier lecteur qui ne passe par aucun proxy
- 2026-08-29 — Le vrai cout d'un visionnage : 310 requetes, dont 51 utiles
- 2026-08-29 — AniSkip interroge sur une serie qu'il ignore
- 2026-08-29 — Les vignettes de la barre faisaient refuser la lecture (429)
- 2026-08-29 — La premiere frame blanche, et le voile qui manquait
- 2026-08-29 — Les episodes pas encore sortis, et la molette rendue au navigateur
- 2026-08-17 — La langue avant le lecteur : un classement 1-2-3 pose une fois
- 2026-08-17 (nuit) — Sibnet tuait la fonction, et une preference morte se rejouait a vie
- 2026-08-17 (soir) — Les chips s'effacent tous, et Megaplay ne revient jamais
- 2026-08-17 — Changer de lecteur faisait disparaitre nos boutons
- 2026-08-08 (soir) — Sibnet remarche : deux blocages, et une conclusion fausse en route  _(voir aussi `devlog/oped.md`)_
- 2026-08-06 — Le cache de sondes n'etait pas indexe par EPISODE
- 2026-08-06 — Un upload mort ne doit pas revenir a chaque rechargement
- 2026-08-06 — Le chip Voir-Anime disparait au rechargement (absence fabriquee)
- 2026-08-06 — voir-anime migre « LECTEUR myTV » : vidmoly.biz -> voembed.net
- 2026-08-06 — Episode SPLIT par le lecteur : Re:Zero ep1 VF (01a + 01b -> 49 min)
- 2026-07-30 (suite 2) — Bouton "épisode suivant" dans la barre + on RESTE en plein écran au changement d'épisode
- 2026-07-06 (suite 21) — toasts player : pile collapse sonner (max 3) + barre fine teintée + croix
- 2026-07-06 (suite 20) — toasts player : barre de compte à rebours + vraie pile en fullscreen
- 2026-07-06 (suite 19) — notices subs/chat : vrai toast sonner en fenêtré, réplique in-player en fullscreen
- 2026-07-06 (suite 18) — Ctrl+R rotait la vidéo au lieu de recharger
- 2026-07-06 (suite 17) — notices player (subs incrustés / chat) au format toast du site (bas-droite, fullscreen-safe)
- 2026-07-06 (suite 16) — countdown négatif + trads manquantes (schedule) + keys tooltip + onglet Découvrir
- 2026-07-06 (suite 15) — layout raccourcis corrigé + icône chat + ghosts Entrée/Espace + chat non-fullscreen
- 2026-07-06 (suite 14) — ghost Entrée trop petit + megaplay sous les menus + doublon seek ±5s
- 2026-07-06 (suite 13) — w2g create 500 (zadd NX cassé dans le shim REST) + icônes ambient/reset + drag espace
- 2026-07-06 (suite 12) — Raccourcis : action ambient, cap vitesse x2, ghost de drag opaque, icônes
- 2026-07-06 (suite 11) — Raccourcis : FIX vitesse (garde !event.request), pavé num, icônes, hint
- 2026-07-06 (suite 10) — Raccourcis : tooltip en mots, cap "m" clair, retrait seekToEnd, icône reset-speed
- 2026-07-06 (suite 9) — Raccourcis : FIX codes AZERTY rangée du bas, Escape ferme, icônes échangées
- 2026-07-06 (suite 8) — Raccourcis : FIX matching (event.code), rotate remplace mirror, seek ±5, nouvelles icônes
- 2026-07-06 (suite 7) — Éditeur raccourcis : clavier ×1.5, icônes +, drag = vraie forme de touche, rateUp miroir
- 2026-07-06 (suite 6) — Éditeur raccourcis : gap uniforme px, clavier ×1.8, ghost de drag, Enter highlight opaque, icône vitesse pleine
- 2026-07-06 (suite 5) — Éditeur raccourcis : espacement +, clavier +, badge vitesse en haut-droite
- 2026-07-06 (suite 4) — Éditeur raccourcis : plus d'espacement, `- = ^ $ ù *` en clair, icônes vitesse "speedometer"
- 2026-07-06 (suite 3) — Éditeur raccourcis : clavier plus compact, teinte foncée constante, `,;:!` en clair
- 2026-07-06 (suite 2) — Éditeur raccourcis : touches jointives, non-alphanum plus sombres, icônes OP/ED partagées
- 2026-07-06 (suite) — Éditeur raccourcis : tout assignable, Enter ISO, fond flou, header minimal
- 2026-07-06 — Éditeur raccourcis : clavier AZERTY 75 % (nav en ligne), fix icône espace
- 2026-07-05 (suite 4) — Éditeur raccourcis : polish visuel SS + retrait 2 actions
- 2026-07-05 (suite 3) — Éditeur raccourcis refait « keyboard-only » (design SS) + 4 actions
- 2026-07-05 (suite 2) — Raccourcis : éditeur drag&drop, fix décalage menu, 2 actions de plus
- 2026-07-05 (suite) — Raccourcis clavier configurables + clavier visuel + stats vidéo
- 2026-07-03 (suite) — Megaplay routé via Worker + synchro AniList ON par défaut avec choix de sens
- 2026-07-03 — Player : autoplay fiable (multi-lecteurs) + bouton play one-shot + icônes OP/ED + menu uniformisé
- 2026-07-02 (suite 3) — Player : gros bouton play central + autoplay

### Detecteur OP/ED — [`devlog/oped.md`](oped.md)

- 2026-12-29 — Une intro jouée à la toute fin, sans outro, s'affiche « Outro » (la base garde « intro »)
- 2026-12-29 — AniZone mesuré sur GitHub par Chrome + Tor, 1 000 puis 2 000 épisodes par jour, frein automatique
- 2026-12-28 — Generiques importes (essai de 20 animes), liste du lot renouvelable
- 2026-10-03 — **Lot catalogue (45 366 episodes-langues)** : `lot.py` + superviseur `lot.ps1`, un fichier par anime, son de chaque generique archive sur H: et bornes rejouables hors ligne (`eval/replay.py`, identique au millieme), sentinelles et temoins, Worker Cloudflare contourne ; mesures : CDN Vidmoly = connexions gardees ouvertes obligatoires, ansembed parfois 1080p seul d'ou les fenetres guidees par frembed ; 88 a 124 episodes/h, la ligne est le plafond
- 2026-10-02 (nuit) — **v2 nettoyee, 2-3x plus rapide** : `eval/regress.py` (non-regression de la decision, hors ligne, zero ecart exige), image hors du chemin par defaut (megaplay 3,4 s et frembed 2,5 s par lecteur-episode contre 10 s), aucun debut deplace sur 120 bornes ; `eval/publish.py` ; prototypes `spike/` retires ; `ALGO_VERSION` 101 ; fragilite de `mute_end` relevee (niveau de reference selon le decodage)
- 2026-10-01 (nuit) — **Retour au son seul** (Luc pas convaincu par le calage sur les images) : debut = debut du fichier de reference, fin = debut + sa duree, silences de tete et de queue compris ; 373 bornes recalculees hors ligne ; calage par coupes supprime ; a trancher : Kimetsu, Summer Time Render OP1, JJK OP, dont le fichier depasse le generique a l'ecran ; corrigé le 02/10 : **première note → dernière note** (le silence des fichiers AnimeThemes est du rembourrage, mesuré sur SnK) ; puis le soir : la fin va **au bout du thème quand l'épisode est muet** après la dernière note (carton final sans musique), fait sur SnK seulement ; relecture : `?marks=` trace les bornes en **traits rouges sur la barre** (diag), et la page montre **4 images avant/après** chaque borne (SnK) ; puis la queue muette cesse d'être tout-ou-rien : la fin va **jusqu'au retour du son** (`mute_end`), Kimetsu OP1 87,87 → 89,3-90,3 s, ED1 85,32 → 89,8 s, Kimetsu seul relancé ; et **le contrôle image ne décide plus de servir** (il rejetait des génériques valides : Railgun S ep6 ED, Cyberpunk ep1), il reste affiché pour information ; **début retardé** tant que le son de l'épisode recouvre la chanson (`mixed_head`, Railgun S ep6 ED +9,9 s) et garde **`milieu_episode`** (chanson de générique sur une scène : images exigées au milieu de l'épisode) ; **fin seule servie** quand le dialogue couvre presque toute la chanson (`_tail_fallback`, Railgun S ep12/ep14) ; références AnimeThemes qui **contiennent le dialogue** (`overlap`) : la version propre de la même chanson pose le début (Frieren ep28), sinon première plage propre (Railgun ep14) ou abstention (Railgun ep11/ep23)
- 2026-10-01 — **Bornes a l'image pres (Railgun S)** : calage sur les coupes de plan (`match/cuts.py`), 94 fins sur 94 sur une coupe franche ; le decodage doublait une image a chaque trou d'horodatage (`-fps_mode passthrough`), cru a tort etre un defaut d'ansembed ; debut des ED 6-7 images trop tot ; lot complet de la page refait le soir (84 episodes, 373 bornes, 0 repli) ; couts : 72 s et 211 Mo par lecteur-episode a froid, 6,5 s en cache ; OUVERT : sur ansembed « Flux » du lecteur a 1,4-1,8 image d.avance sur ffmpeg, et debut au son ou a l.image
- 2026-09-29 — Detecteur v2 : reecrit a zero, 322/322 sur les cellules jugees, AniSkip a 44 % de faux
- 2026-08-26 — Le chiffre qu'on regardait ne gouvernait rien, et 46 % du parc etait injugeable
- 2026-08-08 — Lot `top50` : le resultat, et pourquoi deux lecteurs sur six n'ont rien rendu
- 🔄 EN COURS au 08/08 15:50 — lot `top50`, à relire ce soir
- 2026-08-08 — Une machine qui s'éteint fabriquait des absences de générique
- 2026-08-07 — Audit OP/ED : ce que la nuit de tests a révélé
- 2026-08-05 (4) — Audit complet : 4 bugs corriges, dont 2 qui SERVAIENT du faux
- 2026-08-05 (3) — Passe large 15 anime : F1 ne recupere jamais l'OP
- 2026-08-05 (2) — OP/ED : passe sur les 6 lecteurs + megaplay corrige (fenetre ED)
- 2026-08-05 — OP/ED : 4 lecteurs au lieu d'1 (megaplay, ansembed, DNS box)
- 2026-08-04 (suite 4) — OP/ED : couche de replis (F) + garde-fous faux positifs (P)
- 2026-07-14 — OP/ED : fin d'OP tronquée à 4:00 (fenêtre) + megaplay ED décalé (credited faible override audio)
- 2026-07-10 — OP/ED : précision ~0.25s sur les 4 bords (refine image *credited* dense)

### Pages, saisons, relations & sources de donnees — [`devlog/site.md`](site.md)

- 2027-01-01 — **Douze thèmes de plus**, d’Assassins à Jeux et paris (`tools/playlists/themes.json`, `titres.py`) → [site](site.md)
- 2026-12-31 (5) — **Univers rangés par popularité** (`tools/playlists/ordre-univers.json`) → [site](site.md)
- 2026-12-31 (4) — **Univers : les courts reviennent, 41 très connus ajoutés**, 130 univers, 202 playlists → [site](site.md)
- 2026-12-31 (3) — **Univers : 21 peu connus ou trop courts retirés, 5 grands ajoutés**, 68 univers → [site](site.md)
- 2026-12-31 (2) — **Cinquante univers de plus**, de Steins;Gate à Captain Tsubasa : 84 univers, 156 playlists → [site](site.md)
- 2026-12-31 — **Vingt univers de plus dans les playlists**, de Black Clover à Sailor Moon (`tools/playlists/ajoute.py`) → [site](site.md)
- 2026-12-30 (12) — **« Apparaît dans » et « A aussi doublé » en base**, recalculés chaque nuit sans demander à AniList (`tools/cache/distribution.mjs`) → [site](site.md)
- 2026-12-30 (11) — **Fiche : « Personnages | Voix »**, qui double chaque personnage, en japonais et en français (`anime_characters.voix`) ; un clic ouvre une fenêtre : personnage et comédien en bannière, puis ses animés ou ses autres rôles (`FenetrePerso.tsx`) → [site](site.md)
- 2026-12-30 (10) — **Rien ne défile derrière une fenêtre** : un seul verrou, `lib/ui/scrollLock.ts` → [site](site.md)
- 2026-12-30 (9) — **Paramètres : tout l'écran assombri et flouté derrière une fenêtre**, panneau compris (`[data-fenetres]`) → [site](site.md)
- 2026-12-30 (6) — **Steel Ball Run : une saison 7 de 12 épisodes, avec ses images** : fiches AniList réunies à l'écran (`saisonsFusionnees.ts`) → [site](site.md)
- 2026-12-30 — **Accueil : cartes « Pour toi » à glisser, image fixe des playlists, images d'épisodes des amis** → [site](site.md)
- 2026-12-30 — **Accueil : reprendre d'abord, une recommandation en grand, cartes plus grandes** → [site](site.md)
- 2026-12-30 — **Accueil en six blocs à onglets, ouverture des playlists refaite** : retour toujours animé, croix en haut à droite, `transform` seul, images en 1920 px → [site](site.md)
- 2026-12-26 — **Recherche** : VOSTFR / VF sur chaque animé, affiches cassées (`cache: "reload"`), formats courts, spoilers « pas encore vus », alertes VF
- 2026-12-26 — **Paramètres : grand ménage**, « Annoncer les badges » → [site](site.md)
- 2026-12-26 — **Fiche : titres des blocs sans animation**, là dès l'affichage → [site](site.md)
- 2026-12-25 — **Fiche : titres des blocs disparus sous Chrome 159** : découpés d'avance, l'observateur ne les voyait pas → [site](site.md)
- 2026-12-20 — **Profil : les widgets du bas attendent qu'on approche** : 5 blocs sur 12 montés au repos sur PC, 3 sur mobile, la suite au défilement ; tout monte en réorganisation
- 2026-12-19 — **Profil : les grosses listes ne coûtent plus au chargement** : « En cours » et la vitrine rendues au fil du défilement (24 cartes d'abord), liste transposée (66,9 → 55,4 Ko compressés), `profile_digest` inchangé
- 2026-12-19 — **Accueil : l'image du carrousel reste fixe et s'assombrit au défilement**, comme la bannière de la fiche ; barre transparente, position et ombre gardées sous une fiche ouverte ; PC seulement
- 2026-12-19 — **Fiche : lumières de la bande-annonce et fondu de la bannière** : la copie YouTube du halo reste montée, en pause, quand on éteint (plus de vignette au rallumage) ; fondu en courbe S partagé (`lib/images/heroFade.ts`)
- 2026-12-19 — **Accueil : retour instantané et visible d'abord** : props, listes, diapo et rangées gardées dans l'onglet (0 requête, position exacte), aperçus et YouTube au survol seulement, code de fond après l'image principale ; LCP mobile 4,7 → 3,1 s, PC 7,9 → 5,6 Mo (3,5 visés)
- 2026-12-14 — **« En cours de visionnage » disait « Sortie » et « À JOUR » à la fois** : la copie de la liste annonce encore comme prochain un épisode déjà sorti ; règle unique `lastAired` (lib/profile/aired.ts), aussi pour « Reprendre » et Ma liste
- 2026-12-07 — Transitions partout et fluidité : fondu entre pages (View Transitions), images, onglets, fenêtres ; règle reduced-motion généralisée
- 2026-11-26 — **BGM (bande originale) dans le menu Musique du studio** : compositeurs AniList → albums Deezer → YouTube a ±2 s de la duree Deezer, table `anime_bgm`, pastille « BGM » turquoise jouee en YouTube ; MKissa (AllAnime) analyse et ecarte (defi Cloudflare) ; 21/50 du top au 1er passage, cron `resolve-anime-bgm` (a poser sur main)
- 2026-11-17 — Audit des sources du studio : franchises Wallhaven soudees par les crossovers (259 k lignes retirees), mappings TVDB/TMDB perdus depuis mai, musiques en double, AnimeThemes en panne
- 2026-10-20 — Studio : un épisode en fond de profil (accordéon des épisodes, menu Lecteur [VOSTFR]/[VF]/[MULTI], flux résolu par chaque visiteur)
- 2026-10-17 — Case musique du profil : petit carré au survol, égaliseur décoratif ; copie analysée et estimation essayées puis retirées
- 2026-09-24 (suite 12) — Détail d'un badge : grille des cases (années, A-Z, genres, tags, lecteurs, studios) avec les manquantes et les anime de chaque case, liste des anime pour les seuils ; vérifié égal à `measure` dans check-catalog
- 2026-09-24 (suite 13) — Pas de bouton Détail sur un badge à un seul anime non obtenu (Pépite méconnue)
- 2026-09-24 (suite 14) — Détail pour Titre à rallonge, D'un coup, Par la fin, Impatient, revus, notés, terminés ; date d'obtention en haut à droite
- 2026-09-24 (suite 15) — Animation d'obtention : la condition trop longue passe à la ligne au lieu de l'ellipse
- 2026-09-24 (suite 16) — Date d'obtention empilée au-dessus du bouton Détail
- 2026-09-24 (suite 17) — Date d'obtention toujours en haut de la ligne, même sans bouton Détail
- 2026-09-24 (suite 18) — Date d'obtention à 14 px du haut comme de la droite
- 2026-09-24 (suite 11) — Badges de temps : l'avancement s'affiche en heures ou en jours selon la plaque (« 88 / 100 j »), plus en minutes
- 2026-09-24 (suite 10) — `Bar` : à zéro, piste vide (le plancher de visibilité dessinait un faux progrès sous « 0 / 20 »)
- 2026-09-24 (suite 9) — Date d'obtention centrée dans la ligne de badge, sans coche ni « Obtenu »
- 2026-09-24 (suite 8) — Liste du profil : le clic rendait 682 lignes d'un bloc (tâche longue ~140 ms) → 40 d'abord, le reste en `startTransition`, `content-visibility` sur les lignes ; flou `as-stat-card` sur la liste, les pastilles et la file ; lueur « Toutes » ramenée à une seule
- 2026-09-24 (suite 7) — Menu de rareté affiché en entier (plafond de 240 px levé pour lui seul) et lueur arc-en-ciel sur « Toutes » ; la pilule des onglets du profil glisse d'un onglet à l'autre
- 2026-09-24 (suite 6) — Pastilles du menu de rareté = les anneaux (dégradés sortis dans `rarity.ts`, une seule source pour le SVG et le CSS) ; les cases obtenues du panneau reprennent le bord de l'onglet
- 2026-09-24 (suite 5) — Panneau des paliers : le trait à droite des cases était le dégradé répété sous une bordure transparente ; le voile floutait et noircissait déjà, si bien que le flou du panneau ne se voyait pas — voile allégé et sans flou
- 2026-09-24 (suite 4) — Panneau des paliers en verre, sélection au clic (cadre unique qui glisse, jeton qui grandit, barre qui se déplie), défilement enfin gelé (`html`, pas `body`) ; filtre par rareté (toutes, puis chacune) dans l'onglet Badges ; la barre d'onglets prend le flou du studio
- 2026-09-24 (suite 3) — Le flou du studio remplit de nouveau toute la carte : le masque de fondu (20,5 px à 11 px de flou) laissait une bande d'illustration nette autour de chaque carte ; retiré, le liseré dessine le bord
- 2026-09-24 (suite 2) — Noms des badges relus un par un (172 validés), plus aucun doublon fr/en
- 2026-09-24 (suite) — Les 176 badges renommés (fr + en, ids intacts) ; `big-three` disait « commencer » là où la métrique compte les anime terminés
- 2026-09-24 — Le « bord du flou » de la notification de badge était celui de la carte de stats d'à côté (flou du studio, 11 px), pas du voile : trois versions du voile pour rien ; le flou des cartes s'éteint maintenant avant leur bord (`::before` masqué, dégradés croisés), et plus aucune couche `blur(0)` sur les profils sans flou
- 2026-09-23 (suite) — « Un flou, pas une boîte » : on écrivait ça en affichant une boîte (`brightness` sur un backdrop-filter ASSOMBRIT) ; flou seul + contour de sous-titre sur le texte (`paint-order: stroke fill`) ; carillon refait (souffle → quinte juste, la rareté ouvre l'accord sans ajouter de notes) ; clic → onglet Badges via `#badge-<id>`, vol du jeton vers l'avatar + pastille, mythique ralenti/confettis, deux interrupteurs dans les préférences
- 2026-09-23 — La notification de badge se tait tant que le lecteur possède l'écran (le badge attend dans la file, il repart à la sortie du plein écran) ; la carte redevient une carte (le flou masqué faisait une tache sur fond clair) ; survol qui suspend la pose + jauge + croix ; carillon WebAudio synthétisé, un seul `AudioContext`, échec silencieux
- 2026-09-21 (suite) — Jikan en complément d'AniList, seulement là où AniList n'a rien : filler/récap, date et titre par épisode (même page Jikan que les scores, 0 appel en plus), titre français, classification d'âge, synopsis MAL en repli
- 2026-09-21 — Profil : TTFB 2,0 s → ~0,7 s visé (l'attente fixe de 1,5 s d'AniList devient un vrai SWR), `getUser` ne charge plus l'historique, props allégées, bannière et bandes-annonces bornées
- 2026-09-17 (suite 2) — L'onde coupée par le haut de l'écran (notification descendue), et un flou derrière le texte qui n'est pas une boîte (masque qui s'éteint aussi en haut/bas, `brightness` au lieu d'un voile)
- 2026-09-17 (suite) — `prefers-reduced-motion` coupait la fête du badge (le registre mentait, pas `matchMedia`) ; l'onglet lisait la copie serveur ; et les 66 épisodes qu'AniList ne sait pas justifier
- 2026-09-17 — L'impact qui ne jouait qu'une fois (réconciliation React), la boîte en fond retirée, et les relectures ajoutées au compteur d'épisodes
- 2026-09-16 — Les badges, ou comment ajouter 176 récompenses sans une requête
- 2026-09-02 (suite) — « Le chargement est très long » : la page était rendue deux fois (une date formatée contre l'environnement) ; nouvel outil `hydration-check.mjs` ; liste AniList à deux étages + copie de secours (AniList 403 ce jour-là)
- 2026-09-02 — Quatre défauts de la vitrine du profil, quatre causes distinctes (liste AniList en cache mémoire ; plafond à 60 ; le repli qui inventait des favoris ; la mesure forcée qui tuait l'animation)
- 2026-08-30 — Le profil se pare de l'anime préféré, et cesse d'être réservé à AniList  _(voir aussi `devlog/comptes.md`)_
- 2026-08-29 — Deux « Season 1 » a la file : le garde qui empechait de compter
- 2026-08-29 — La vignette d'episode passe a TMDB, qui CHOISIT
- 2026-08-15 — Le graphe des relations se dessinait deux fois
- 2026-08-10 — Graphe de franchise : le reste du chantier
- 2026-08-08 (nuit) — Titre de la fiche : TMDB passe devant le logo fanart.tv
- 2026-08-03 (suite 2) — « Pourquoi on a pas les bonnes vignettes ? » — Fribb ne connaît qu'un tiers des ids Simkl
- 2026-07-30 (suite 3) — Navbar illisible sur une bannière claire → on mesure les pixels
- 2026-07-05 — Onglet Découverte (feed swipe façon TikTok) + panneau « For You »
- 2026-07-03 (suite 2) — Section Épisodes : perf, badges, harmonisation ; rating décimal ; fixes saison
- 2026-07-02 (suite 2) — Polish Films/OP-ED : miniatures clip, Chronicle, retour saison, perf
- 2026-07-02 (suite) — Films/OP-ED en onglets (remplacent la liste) + section Compilations
- 2026-07-02 — Dropdown OP/ED (clips AnimeThemes) + fix détecteur multi-lecteur [commit ceeffe5]  _(voir aussi `devlog/oped.md`)_
- 2026-07-01 (suite 2) — Diag résolution vidéo + fix panels fusionnés + films bonus SIDE_STORY  _(voir aussi `devlog/player.md`)_
- 2026-07-01 (suite) — Saisons : unification liste/label, franchise canonique, films numérotés, anime « sans saison »
- 2026-07-01 — Mapping des saisons : moteur multi-signaux + carte des relations + dual-format

### Infra, cout, cache & releases — [`devlog/infra.md`](infra.md)

- 2026-12-31 — **Audit général** : `_app` 181 → 134 Ko, synchro sans renvoyer ce que l'appareil a déjà (`?revs=`), lectures du compte en double
- 2026-12-28 — Audit des crons et des correspondances
- 2026-11-26 — **Profil, passe vitesse serveur** : ligne « profil prêt » par compte (Turso `profile_digest`, refaite en arrière-plan au-delà de 5 min, plus d'attente AniList après expiration Upstash), fil AniList en parallèle, `Server-Timing` sur le profil ; props identiques vérifiées (2 comptes, 3 chemins) ; réglage « privé » copié sur `users` (Prisma = 2/3 du rendu) ; blocs de l'aperçu par vagues : TBT mobile 2,7 → 1,4 s
- 2026-11-25 — **Passe vitesse 2, ce qui part AVANT l'image principale** (avant-lcp.mjs) : prechargement next/link au viewport coupe sur tactile, lecteur plus precharge par la fiche, arbre de franchise a l'approche, Decouvrir carte visible d'abord ; mobile Decouvrir 21 -> 9,3 s, fiche 10 -> 8,2 s ; plan docs/PERF-PLAN.md
- 2026-11-20 — **Passe vitesse « 31 etapes »** mesuree (perf-measure.mjs) : CLS mobile 0,29 -> 0 sur 7 pages (popup changelog ouverte avant la bascule FR), recherche mobile 5,0 -> 2,2 Mo, CSS global -23 % ; dedup episodes, waitUntil, timeouts, schema en 1 lecture, Speed Insights ; hydration-check aveugle (403 WAF)
- 2026-10-23 (soir) — **Rendu hors cache 5-10x plus rapide** : Jikan muet bloquait 2,5-3 s chaque page anime (valeur perimee jamais remarquee) ; copie Turso avant AniList ; liste des retraits hors de Postgres a froid ; repli memoire quand Upstash est epuise
- 2026-10-23 — **Passe d'optimisation page par page** : doublons `/api/auth/session` (toutes les pages), `anilist-health` et `discover/1` (visiteurs FR), `/w/track` (pages statiques comptees deux fois), 3 -> 1 requete AniList sur l'accueil ; planning 382 -> 62 Ko ; chunks anime/profil/my-list/parametres/admin alleges ; `art-counts` en memoire ; **Upstash a 500 000/500 000** (local + dev)
- 2026-10-02 — **Minutages OP/ED : zero requete Turso par episode** : ils voyagent dans l'appel saison `/api/v2/runtimes` (un `db.batch`), la route `/api/v2/skip` ne lit plus de base (participatif seul) ; index `(mal_id, lang, host)` ; schema unique + migration passee ; table VIDE, **import suspendu a la release** (la prod ne sait pas lire l'horloge `pts`)

- 2026-09-22 (soir) — Synchro du socle bornée par `SOCLE_SOURCE=<commit>` (PR #20) : **la région d'un conflit n'est pas le périmètre de la décision** — résoudre « profil vs socle » sur `_app.tsx` a jeté la définition de `HoverPreviewGate` avec le bloc écarté, pendant que son appel passait par un hunk voisin ; `tsc`/build sont ce qui l'attrape
- 2026-09-22 (suite 2) — **Fluid CPU mesuré** (dev, 12 h : 13 K invocations, 6 min CPU) : `/api/v2/source` = la moitié du CPU et ~5 appels par page de lecture ; `probe=1` dédoublait le cache d'edge pour des réponses devenues identiques ; instantané de disponibilité 6 h → 18 h

- 2026-09-22 (suite) — Précache SW 249 → 131 fichiers (6,05 → 3,08 Mo) : polices, hls.js, Ably, pages admin et 404.svg en dehors ; piège de workbox 6.6 (la 1re fonction d'`exclude` court-circuite celle de next-pwa) ; **mesure impossible ailleurs** : logs Hobby = 1 h, `observability/query` = 402 (Pro), pas d'accès Upstash en local

- 2026-09-22 — Passe globale en un déploiement : absence prouvée 1 h au bord sur `/source`, battement W2G 9 → 2 commandes (le pipeline n'économisait pas de commandes), doubles caches AniList coupés, précache SW 571 → 249, hero de l'accueil visible dès le HTML, hls.js hors du chunk du lecteur, aperçu au survol non chargé sur tactile

- 2026-09-21 (suite) — 2e passe : BannerStudio et modale changelog chargés à l'ouverture (my-list 277 → 252 Ko, profil 282 → 256) ; doublons strictement identiques fusionnés (streamUrl, idCatalog, usersDb, tableEnsurer…)
- 2026-09-21 — Passe vitesse/usage/nettoyage : accueil **293 → 250 Ko** de JS gz, page anime 283 → 259 ; santé AniList mémorisée à vide, `cacheSuccess:false`, timeouts tiers ; bugs `recent` (jamais de page 2) et `frembed:base` (sans TTL) ; ~50 exports et 8 fichiers morts ; **monitor rouge depuis le 16/09 = secret Upstash vers une base supprimée** (reposé ; `UPSTASH_API_KEY` reste à refaire)
- 2026-09-20 — **Un déploiement vide le cache d'edge, et personne ne le remplissait** : les en-têtes étaient bons (`s-maxage` 2-6 h + 1 j de `stale-while-revalidate`) mais SWR ne sert que s'il existe déjà une copie — 26 URL sur 27 froides une heure après un déploiement prod, `/en/anime/2706` à **11 959 ms → 85 ms** après chauffe ; nouveau `warm-pages` déclenché par `deployment_status`, priorisé sur `last_accessed_at` ; **le rendu froid ne supporte pas la concurrence** (0,4 s → 12 s à concurrence 3), donc une requête à la fois
- 2026-09-18 — Grande passe de vitesse : préchauffage fiche + profil remis au routeur (squelette gardé sur la lecture seulement), requêtes dédoublonnées (skip ×4 → ×1, traduction/recherche cachables), polices auto-hébergées, repli fanart par wsrv.nl
- 2026-09-17 — Le Fluid CPU de dev à 3 h 25/4 h : la base Upstash de dev n'existe plus
- 2026-09-12 (suite) — Une page qui pose enfin la question « de quoi suis-je le plus près ? »
- 2026-09-09 — La panne AniList a coûté 87 % du quota Turso, parce qu'un échec ne se cachait nulle part
- 2026-08-30 — Le prechauffage partait deux fois, et la premiere visait l'episode 1
- 2026-08-26 — Le chunk que personne ne peut éviter : `_app` divisé par deux
- 2026-08-22 (suite) — Page watch : −20 % de bundle, −19 % de HTML, sans toucher au comportement
- 2026-08-22 — Relevé usage : le seul trou de cache restant, et pourquoi le monitor ne verra jamais Vercel
- 2026-08-16 — Le cron ne rattrapait rien, et une panne AniList l'aurait prouvé trop tard
- 2026-08-04 (suite 3) — CORRECTION de l'entrée précédente : Vercel va bien, seul le Worker est muet
- 2026-08-04 (suite 2) — ⚠️ ENTRÉE ERRONÉE (voir la correction en suite 3) — la base ADMIN n'est plus écrite depuis la prod (11/07)
- 2026-08-04 (suite) — Passe de propreté : deps mortes, duplication, pages statiques
- 2026-08-04 — Passe de perf : bundle, images, code splitting, scroll
- 2026-08-03 (suite 3) — Audit usage Vercel : le plus gros poste de coût était notre propre cron
- 2026-08-03 (suite) — Release `dev` → `main`, monitor vivant, et TMDB dégagé
- 2026-08-03 — Le fix du 30/07 n'était jamais parti en prod (et le monitor ne pouvait pas le dire)
- 2026-07-30 (suite 4) — Chasse aux invocations : le POST qui rendait tout le cache décoratif
- 2026-07-30 (suite) — `tools/usage-monitor` : collecteur de diagnostic usage quotidien
- 2026-07-30 — Upstash toujours ~31k cmd/j après le fix edge-cache : le vrai volume = re-probe des `absent` sur `/source`
- 2026-07-29 — Explosion du Fluid Active CPU (Vercel) depuis le 18/07 : plafond Upstash gratuit

### Comptes, identite & sauvegarde — [`devlog/comptes.md`](comptes.md)

- 2026-12-30 (2) — **Demande d'ami envoyée depuis la prod, cloche vide** : la prod n'a pas la base des notifications ; `rattrapeDemandes`, `check-demandes.ts`
- 2026-12-30 — **Un compte neuf ne pouvait rien enregistrer sur son profil** : sans liste, pas de fond, et tout l'habillage était jeté sans un mot ; `check-habillage.ts`
- 2026-12-26 — **Réglages communs ou propres à l'appareil** : l'appareil à part n'envoie ni ne reçoit ses réglages d'affichage et de lecteur, et n'efface pas ceux du compte ; `check-sync.ts`
- 2026-12-25 — **Appareils connectés et mot de passe redemandé** : table `sessions`, déconnexion forcée d'un appareil ou de tous les autres, confirmation valable 1 h par appareil pour les actions sensibles, changement d'e-mail ; `comptes.mjs`
- 2026-12-22 — **Synchro : fusion par anime entre appareils** : un onglet resté ouvert effaçait les ajouts de l'autre ; relecture au premier plan (5 min), envois hors ligne repris, `check-sync.ts`
- 2026-10-23 — **Panne AniList sans perte** : copie durable du compte (profil identique pendant une panne de toute durée), file d'envoi vers AniList rejouée à son retour avec les priorités de la synchro, cache de liste/favoris qui garde la dernière copie ; sauvegarde de la liste allégée du cache d'œuvre (frôlait 1 Mo, figée à 11 titres)
- 2026-09-02 — « AniList ne synchronise plus » : une réponse 200 vide était écrite par-dessus la liste locale (et le pull tourne à chaque chargement de page)
- 2026-08-30 — Trois etats d'identite, et l'invite qui n'existe pas en base
