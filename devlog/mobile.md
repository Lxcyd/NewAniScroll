# Mobile & tablette

Mode d'emploi : `docs/mobile/`. Ici, seulement les décisions et les leçons.

## 2026-12-27 — Aperçu, quatrième passe : le son du premier coup

- **Luc** : une fois le son vient seul, une fois il faut toucher « Activer le son » deux fois. Trouvé et reproduit : touché
  pendant la courte pause du refus, le bouton lisait encore cette ancienne pause, croyait à un nouveau refus et recoupait.
  Un refus = une pause vue APRÈS que la vidéo est repartie (`reparti`).
- **Les appuis ratés** : lecteur prêt 1 s après le chargement (2,5 avant) ou dès le premier contact ; trois appuis comptent au
  lieu d'un (la vidéo en attente repart au doigt posé, s'arrête après) ; un refus remet le compte à zéro, et l'appui qui ferme
  l'aperçu compte aussi. Accueil et fiche : même vitesse d'affichage au téléphone, mesurée dans les deux ordres.
- **Limite** : un appui long n'est pas un geste pour Safari ; tout premier geste de la visite, il part muet.
- **Ligne témoin** : heure où la vidéo en attente était prête, appuis comptés, appuis tombés trop tôt.

## 2026-12-27 — Aperçu, troisième passe : le lecteur en attente joue, les lumières suivent

- **Luc, sur l'iPhone** : son refusé cinq fois ; un appui sur la vidéo EN COURS le donne, et tous les aperçus suivants l'ont.
  Le lecteur en attente était caché (`visibility: hidden` du panneau fermé) et à l'arrêt. Il joue maintenant muet, dans
  l'écran, derrière la page, une minute au plus, et s'arrête au premier appui. Refus : bouton « Activer le son ».
- **Vérifié dans Safari 26.2 (simulateur), avec notre propre vidéo dans une iframe d'un autre site** : un vrai `click` ailleurs
  dans la page accorde le son, il reste d'une vidéo à l'autre, et sans appui c'est refusé. Caché ou à l'arrêt, il l'accorde
  aussi : le refus venait donc sans doute de YouTube, qui n'applique pas l'ordre à une vidéo arrêtée. Banc : `tools/ios/son.mjs`,
  branche `ios-essai`. Pièges : l'appui « sur l'élément » de WebDriver fige Safari ; un appui lent n'émet pas de `click`.
- **Lumières** : couleurs relevées à l'avance dans les planches de miniatures de YouTube (`tools/trailer-lumieres/`), 8×5 par
  seconde, un fichier de ~8 Ko par bande-annonce dans `public/lumieres/`. Ni base ni fonction. Pas de fichier : image fixe.
  Pour en ajouter : `prepare.mjs --n 500`, puis `--fichiers`.
- **Page fermée encore une fois à ×5** : ×3. La ligne témoin dit maintenant où la dernière page s'est arrêtée.

## 2026-12-27 — Aperçu, suite : une seule vidéo YouTube, et le son demandé au bon moment

- **Luc, sur l'iPhone** : son refusé, pas de lumières, page fermée peu après la première image. Chrome ne montrait rien.
- **Crash, cause probable** : la copie des lumières se chargeait à côté d'un lecteur agrandi ×9. Copie supprimée, ×5, et le
  lecteur de la fiche se retire à l'ouverture de l'aperçu (évènement `aniscroll:apercu`). Lumières = image fixe, en attendant
  des couleurs préparées à l'avance.
- **Son** : on écoutait `touchend` puis `click`, avec 1,5 s de pause entre deux. Le premier ne valait sans doute rien, le
  second, le bon, était ignoré, et on notait « autorisé ». `click` seul, à chaque appui, tant que le son n'a pas joué.
- **Leçon** : une lecture muette réussit sans autorisation ; elle ne prouve rien.
- **Simulateur d'Apple**, quatre aperçus de suite : page 224-231 Mo avant, 163-179 Mo après ; toute la machine : pas d'écart
  net. La vidéo n'y joue pas et le dessin (GPU) n'y est pas mesuré : cela ne prouve pas la fin du crash.
- **Banc** : simuler un refus = mettre la vidéo en pause pour de vrai ; un faux message laisse l'état faux.

## 2026-12-27 — Aperçu : le son dès le départ, les lumières qui suivent ; studio à trois positions

- **Toujours muet au lancement** (Luc). Safari accorde le son à UN élément vidéo, après un appui, pour toute sa vie (WebKit,
  `removeBehaviorRestrictionsAfterFirstUserGesture`). Un lecteur neuf à chaque appui long repartait sans droit. Un seul
  maintenant (`HoverPreview/ApercuVideo.tsx`), gardé dans le panneau caché, qui change de vidéo par `loadVideoById`. Le
  premier appui du visiteur le fait jouer un instant sans son. Vérifié dans Chrome : même `<video>` d'un titre à l'autre,
  premier `play` muet et dans l'appui. Pas Vidstack ici : il recharge l'iframe.
- **Lumières** : la copie est gardée aussi. Le filet `trailerSobre` les coupait 14 jours après une page tuée : plus maintenant.
  L'image fixe et la copie partagent UN flou ; en deux calques, la couleur de l'image restait dessous.
- **Ligne témoin** sous la vidéo, dev seulement (`TEMOIN`) : à retirer quand Luc a confirmé sur l'iPhone.
- **Studio** : poignée d'avant remise. Trois positions, dont rangé en bas (le profil s'allonge). Pendant le geste le menu ne
  change plus de taille, il glisse ; avant, tout était recalculé à chaque image. Plantage non reproduit dans Chrome.
- **Piège de banc** : Chrome simulé en densité 2 dessine mal une iframe née cachée (vidéo noire dans un coin).
  `--force-device-scale-factor=2` montre la vérité. Et « la vidéo joue » ne dit pas qu'on la voit : regarder la photo.

## 2026-12-26 — Douze retouches de Luc

- **SNK ouvert en VOSTFR avec un compte réglé sur VF.** Deux causes. `lang_pref_order` n'a pas le préfixe `aniscroll:` : il
  n'a jamais été synchronisé, le téléphone ignorait la préférence. Et le dernier lecteur qui avait marché passait devant la
  langue n°1. Il ne compte plus que dans cette langue, ou 3 jours quand elle n'existait pas (`r` dans `animeHostMemory`).
  Un appareil sans réponse attend celle du compte avant d'ouvrir la fenêtre. **Leçon** : une clé sans préfixe ne voyage pas.
- **Vignettes d'épisodes** : la page de lecture attendait `load`, donc le lecteur vidéo ; 1,2 s au plus maintenant. La fiche
  chargeait des fonds de 1920 px : 480 px par wsrv, et une source muette 6 s laisse la place à la suivante.
- **Aperçu à l'appui long** : son demandé à la première image, lumières qui suivent la vidéo (seconde iframe, ×3 au lieu
  de ×200), coupées si `trailerSobre` a vu la page tuée. À confirmer sur l'iPhone.
- **Illustrations** : `position: fixed` sur `body` retiré au doigt, images à 1600 px au plus (trois montées à la fois).
  Le plantage de l'iPhone n'est pas reproductible sur Chrome : cause probable.
- **Affiche en grand** : la nôtre (`AfficheEnGrand`), celle de l'iPhone ne se règle pas.
- **Menu du studio** : suit le doigt (`useTiroir`). C'est `top` qui bouge et non `transform` : le bas du menu doit rester
  au-dessus de la barre.
- **Carte musique** : `fixed` tant que le pied de page est loin ; son rail prenait sa hauteur en retard.
- Graphe centré au pixel et flèche en un appui, recommandations à l'appui long, barre des épisodes remise, « Masquer » et
  « Privé » sur une ligne, « Regarder » avant « Info » dans Découvrir (PC aussi).

## 2026-12-26 — Pages de test retirées

- `/en/lab/*` (barre, mobile, notifs, trailer) supprimées (Luc), avec le relevé de la barre et la taille de bande-annonce
  choisie à la main : elle revient au réglage d'office, le filet qui la baisse après un arrêt reste.
- La réponse de l'iPhone sur le stockage protégé ne s'affiche donc plus nulle part.

## 2026-12-26 — Les données de l'app survivent aux mises à jour

- **« Si je ferme la PWA, je perds ces données ? »** (Luc). Non, elles sont sur le disque. Mais la copie du profil était liée
  au numéro de version : chaque push l'effaçait. Elle dépend maintenant de `FORME`, surveillée par `check-copie-profil.ts`.
- L'app installée demande à iOS de protéger son stockage (`lib/mobile/stockage.ts`). Réponse de l'iPhone de Luc : à lire
  sur `/en/lab/mobile`, aucun simulateur ne la donne.

## 2026-12-26 — Profil gardé sur le téléphone, bannière d'avant, barre un peu plus stable

- **Bannière de la fiche** : retour à l'image seule, sans reflet (Luc). **Leçon** : ne pas fabriquer d'image pour remplir un bord.
- **Profil et Ma liste** : la dernière réponse du serveur est gardée sur l'appareil (`lib/profile/copieProfil.ts`), affichée
  aussitôt, puis remplacée sur place par la fraîche. Pas de `router.replace` : avec un `#onglet` dans l'adresse, Next
  n'y voit qu'un changement d'ancre et ne redemande rien. Une requête par visite, comme avant.
- **Images et fiches déjà vues** gardées par le service worker. Tableau dans `docs/mobile/PERFORMANCE.md`.
- **Barre** : une fausse position proche (30 à 80 px) était crue, et faussait aussi la vitesse, donc les suivantes. Le
  changement de vitesse est borné. Trois autres filtres essayés retenaient un doigt normal : écartés.

## 2026-12-26 — Barre de Ma liste qui clignote, « Animes en cours » toujours à 3

- **Clignotement haut / bas / bonne place** (Luc, iPhone). En main, seule la position du doigt déplace la poignée : c'est
  `clientY` qui saute. Cause supposée, non prouvée : calculé avec le défilement d'une autre image. `lib/mobile/doigt.ts`
  corrige une position impossible, sinon la remplace par l'endroit où le doigt devrait être vu sa vitesse. `/en/lab/barre` compte les deux. À confirmer sur l'iPhone.
- **Toujours 3 cartes** : Redis est commun à la prod et à dev, et la prod réécrivait la copie sans le nouveau champ.
  **Leçon** : un champ de plus dans une copie Redis = une nouvelle clé, tout de suite.

## 2026-12-26 — Barre de Ma liste emportée tout en bas, « Animes en cours » à 15

- **Un petit geste menait en bas de la page** (Luc). La correction du 24/12 en était la cause : sur iOS, `screenY` part du
  haut de la PAGE (WebKit, `PointerEventIOS.cpp`). La page défile, `screenY` grandit, la barre redescend : une boucle.
  La barre lit `clientY`, juste depuis iOS 18.4 (WebKit 282933), et ne remesure plus son rail pendant le geste.
- Reproduit au banc : 10 px de doigt, page à 99,6 %. `mobile-barre.mjs` imitait un `screenY` parfait, il ne pouvait
  rien voir. **Leçon** : une imitation d'iOS se vérifie dans le code de WebKit, champ par champ.
- `/en/lab/barre` affiche l'écart entre les deux coordonnées. Pas encore vu sur l'iPhone de Luc.
- **Fiche** : plus de barre au doigt. **Accueil** : la rangée est complétée par les populaires en diffusion
  (`lib/home/enCours.ts`), 7 points AniList au lieu de 6 par renouvellement du cache.

## 2026-12-26 — Plein écran : l'image et les bandes changent ensemble

- **Bandes en retard aux changements de scène brutaux** (Luc, iPhone ; invisible sur le téléphone simulé). Cause probable :
  l'iPhone affiche la vidéo sans attendre la page, qui ne peint les bandes qu'ensuite.
- La page peint maintenant **aussi l'image**, par-dessus la vidéo (`.as-ambiant-image`), et tire les bandes de cette copie.
  Un retard éventuel est le même partout. Un téléphone qui ne suit pas la perd jusqu'à la sortie du plein écran.
- **Leçon** : on ne rattrape pas un élément que le système affiche seul ; on fait partir les deux du même endroit.

## 2026-12-26 — Plein écran : heure restée affichée, liseré, reflet plus étroit

- **« 1:13 +0:00 » restait à l'écran** (Luc) : un doigt glisse, le second se pose, le geste devient un zoom et oubliait ce
  qu'il affichait. `abandonne()` nettoie maintenant tout geste interrompu. **Leçon** : un geste qui en remplace un autre
  doit d'abord le défaire.
- **Et la vidéo sautait de 150 s** après ce même geste : la barre de Vidstack a son propre glissement sur l'image
  (`_swipeGesture`, sans option pour le couper), en plus du nôtre. `bouge()` ne lui laisse plus ces mouvements.
- **Liseré** (Luc : « un tout petit pixel noir ») : le dernier pixel de l'image était environ 6 % plus sombre. L'image est
  agrandie de 0,4 % au repos (`REPOS`), il passe sous les bandes et hors de l'écran.
- **« Il se passe quelque chose sur le côté »** : le reflet prenait 1/8 de l'image, il en prend 1/16. Peindre
  aussi en avance doublait le travail (26 images/s au lieu de 49, processeur ralenti 4 fois), et ne sauter
  des images qu'au-delà de 16 ms par copie en coûtait encore 16 : essayés, retirés (seuil resté à 8 ms).

## 2026-12-26 — Bandes de lumière : sans retard ni pavés, zoom plus léger

- **Retard** (Luc) : 299 ms mesurés à une coupe. Dix copies par seconde, puis un glissement de couleur. `AmbiantBandes`
  copie maintenant à chaque image de la vidéo (`requestVideoFrameCallback`) et peint aussitôt.
- **Pavés** (Luc) : 18 lignes agrandies d'un coup font des facettes. Réduire puis agrandir par étapes de deux floute.
- **Zoom** : l'échelle passait par une variable CSS du conteneur, donc toutes les commandes étaient recalculées à chaque
  mouvement. Elle est posée sur la vidéo et les deux bandes seules, qui sortent de l'écran par `transform`.
- **Leçon** : juste après « déploiement réussi », dev sert encore l'ancienne version une minute. Vérifier avant de mesurer.

## 2026-12-26 — Plein écran : zoom sous les doigts, bandes en miroir

- **Pincer pour remplir** : l'image sautait (`object-fit` ne s'anime pas). Une échelle suit maintenant les doigts
  (`--as-zoom`), puis finit seule vers le plus proche ; les bandes de lumière se ferment avec elle.
- **Bandes « bizarres »** : la vidéo entière était étirée sur l'écran, donc un morceau de l'intérieur touchait son bord
  (bande sombre contre un bord vert). Chaque bande est maintenant le bord de l'image en miroir, à la même hauteur.

## 2026-12-26 — Plein écran : les lumières d'ambiance à la place des bandes noires

- Un téléphone couché est plus large que l'image : deux bandes noires sur les côtés. `AmbiantLeger` les
  remplit : posée devant la vidéo, sous les commandes, et évidée à la place de l'image (`.as-ambiant-plein`).
- **Premier essai raté** : la lumière était derrière la vidéo, fonds rendus transparents. Bon sous Chrome, noir sur
  l'iPhone de Luc. Cause supposée, pas prouvée : iOS peint du noir à cet endroit. **Leçon** : un Chrome déguisé en iPhone
  ne montre pas les couches vidéo d'iOS ; ne pas compter sur la transparence autour d'une vidéo.
- Paysage seulement (Luc). Lumières éteintes ou économie de données : bandes noires comme avant. PC inchangé.
- **Aussi claire que la vidéo**, sans assombrir vers le bord (Luc : « comme le prolongement de la vidéo »). Vu bon sur son iPhone.
- **Plein écran debout : la barre d'onglets passait sur la vidéo.** Elle n'était cachée que couché ; elle suit maintenant
  `usePlayerFullscreen`, dans les deux sens.

## 2026-12-26 — Notifications : cartes d'une seule hauteur, contour animé, molette partout

- **164 px pour toutes** (elles allaient de 130 à plus de 170) : la place d'un titre et d'une phrase de deux lignes. L'heure passe à
  côté de l'étiquette, sinon elle renvoyait les boutons à la ligne au téléphone. Plein écran : une carte par ligne.
- **Contour noir de la page** : il part de 6 px hors de l'écran, sinon ses coins arrondis restent visibles à la dernière image.
- **Réglages en plein écran, molette morte sur les côtés** : la zone qui défile ne prend que la colonne du milieu, et le
  panneau annulait tout geste fait ailleurs. Il le lui transmet maintenant.

## 2026-12-25 — Android : la page ne défilait plus au doigt

- **Cause** : `overscroll-behavior-y: none` posé aussi sur `body`, que `overflow-x: hidden` transforme en zone de
  défilement vide. Chrome récent y arrête le geste au lieu de le passer à la page. Rejoué sous Chrome 159 : accueil,
  réglages, ma liste et recherche restaient à 0 ; le programme défilait (`body` y est en `clip`). Règle gardée sur `html`.
- **Pas expliqué** : signalé comme « ça défile quelques instants puis plus » ; au banc, bloqué dès le premier geste.
- **Leçon** : aucun banc ne vérifiait qu'une page défile. `mobile-gestes.mjs` a maintenant `defile`.

## 2026-12-25 — Lot 14 : l'alerte mène à sa page, même app déjà ouverte

- **« Une fois sur cinq » sur iPhone.** Le secours du lot 13 lisait les notes du service worker. Une page déjà ouverte ne
  les voit pas avant d'être rechargée (WebKit 282935). Rejoué au banc en les cachant : 8 échecs, rien ne s'ouvre. La
  liste des alertes envoyées vient maintenant du serveur. Pas vérifié sur un vrai iPhone.
- **Format d'Apple sans `mutable`** : iOS affiche et ouvre seul. Il ne garde que `tag`, pas `data` (lu dans
  `NotificationPayload.cpp`) : l'étiquette porte donc la clé.
- **L'appui n'ouvre plus le menu** mais la lecture (en VF si annoncée), la fiche ou le profil. Luc a changé d'avis.
- **Deux navigations coup sur coup au téléphone** : une fiche ouverte prépare l'accueil dessous. Cet accueil annulait la
  page demandée par l'alerte, ou posait l'adresse de la fiche sur elle (retour à l'accueil, fiche restée devant la
  lecture). Défaut d'avant ce lot, un simple lien touché vite le provoquait aussi. `routeChangeStart` prévient trop
  tard : Next attend ses manifestes avant de l'émettre, et deux navigations lancées dans ce trou vont toutes deux au bout.
  `lib/mobile/enRoute.ts` note la demande dès l'appel, `FicheSheet` s'efface. Banc `SEUL=enchaine`.
- **Un essai sur six du banc échouait encore** : la surveillance « app à l'écran » comparait avec les alertes d'avant la
  veille et oubliait les disparues avant la recherche. Elle repart de zéro à chaque veille.
- **Leçon** : le banc partageait le cache entre page et service worker, l'iPhone non. Un faux appareil doit avoir ses défauts.

## 2026-12-25 — Lot 13 : plus de notification « en retard d'une », squelettes partout

- **L'appui iPhone ouvrait la notification d'avant.** Rejoué au banc sur le lot 12 : iOS retire l'alerte 3 s après, on
  ne regardait que 1,3 s ; au retour suivant, l'ancienne manquait enfin et passait pour la nouvelle. iOS peut aussi livrer
  un appui à la réouverture suivante. Les quatre chemins passent maintenant par `lib/notifications/arbitre.ts`.
  Reproduit en simulant iOS, pas vérifié sur un vrai iPhone.
- **iOS gèle l'app au milieu d'une lecture** : le ménage fait en quittant finissait au retour et effaçait l'alerte qu'on
  venait de toucher. Un travail lancé au départ vérifie donc l'heure et `document.hidden` avant d'écrire.
- **Squelettes** : compte qui tarde (au lieu de « Tu es à jour »), paramètres (panneau PC et page), et menu gris dès la
  première image quand l'app s'ouvre par une alerte.
- **Leçon** : plusieurs chemins qui disent le même événement ont besoin d'un seul endroit qui décide.

## 2026-12-25 — Lot 12 : le menu avant la page, l'appui iPhone sans signal, 500 px

- **Ouvert pendant le chargement, le menu attendait la fin de la page** (le lot 11 le préparait après). Banc, réseau lent
  et processeur ÷ 4, du clic au premier cadre rempli : accueil PC 6 459 → 856 ms, fiche PC 11 731 → 610 ms, téléphone
  990 → 419 et 1 511 → 411 ms. Il se prépare à l'approche de la cloche, le travail de fond attend (`lib/ui/priorite.ts`),
  des cartes grises tiennent la place si le code tarde.
- **`<Link>` précharge une trentaine de fichiers** dès que la page s'affiche : ils passaient devant les affiches du menu.
  `_app` fait attendre `router.prefetch`, sauf avec `priority`.
- **L'appui iPhone** : le lot 11 attendait un signal qu'iOS n'envoie pas quand l'app dort (WebKit 268797). Format d'Apple,
  plus l'alerte qui manque au retour. Pas vérifié sur un vrai iPhone ; un diagnostic est à copier dans les réglages.
- **Piège** : avec le format d'Apple, `event.data` est vide (lu dans le code de WebKit, `ServiceWorkerThread.cpp`).
  L'ancien service worker aurait affiché une alerte sans texte, d'où `APPLE_DEPUIS`.
- **Panneau** : 490 → 500 px, une largeur réglée gagne aussi 10 px, une fois.

## 2026-12-25 — Lot 11 : menu des notifications déjà rempli, appui iPhone, date courte

- **« Une boîte noire vide »** : sur PC, les cartes partaient d'`opacity: 0` avec 45 ms d'écart ; au téléphone, quarante
  cartes bloquaient le fil 0,45 s. Banc, 40 notifications, de l'appui à l'écran complet : PC 451 → 7 ms, téléphone
  (processeur ÷ 4) 490 → 62 ms. Menu dessiné d'avance, premier écran d'abord, cartes mémorisées.
- **L'appui iPhone menait à l'épisode** : très probablement l'ancien service worker, qu'iOS garde tant que la page n'est
  pas vraiment rechargée. `lien` est devenu l'adresse de la cloche, que l'ancien lit aussi ; mise à jour au retour.
- **Date du prochain épisode** sur le bouton de la fiche : « 05/12 15h56 », et « 12/05 3:56 PM » en anglais.
- **Piège** : `boite.mjs`, deux parties sur le même compte (`vise` et `gestes`) se gênent. Pas ensemble.

## 2026-12-25 — Lot 10 : tout part aussi aux appareils, l'appui ouvre la cloche, barres de retour, plein écran

- **Toute notification part aussi aux appareils** (`lib/notifications/alerte.ts`, un seul chemin). Site fermé :
  la page dépose un résumé de la liste dans la base des notifications (table `suivi`, prévue depuis le lot 1),
  la tâche des rappels lui applique les règles de la cloche. `boite.pousse_le` empêche la double alerte.
- **L'appui sur une alerte ouvre la cloche sur sa carte**, pas l'animé. Trois chemins, à cause d'iOS qui gèle l'app :
  message, note, adresse `?notif=`.
- **Les barres de défilement avaient disparu, par notre faute** : la fine rendue transparente au repos au lot 9, celle
  de la fiche retirée par `d176c896` en refaisant le panneau. Les deux sont maintenant tenues par `check-composants`.
- **Plein écran** (`lib/notifications/plein.ts`) : on mesure les deux mises en page, puis on anime de l'une à l'autre.
  Les cartes par `transform` (la grande carte est la petite × 1,5, donc l'arrivée est exacte) ; les réglages par leur
  vraie largeur, parce que le texte y change de ligne.
- **Piège** : dans un élément à `zoom`, `getBoundingClientRect` n'a pas le même sens partout. Ne mesurer que ses parents.

## 2026-12-25 — Lot 9 : la cloche sonne, plein écran, un seul curseur

- **Plus de pop-up d'arrivée** : la cloche se balance, la pastille rebondit (`useSonne`). Essais sans étiquette ni
  barre à gauche : des vraies.
- **« Envoyer une vraie alerte » n'arrivait pas dans la cloche.** Rangée au serveur, mais la page ne l'apprenait que
  par un message du service worker, que l'iPhone gelé ne reçoit pas, et la synchro ne repart qu'après 5 min.
  L'API la rend, et le service worker garde ce qui arrive pendant que la page dort (`/__recues`).
- **Panneau** : 490 px d'office, 730 au plus, moitié de l'écran au plus ; volets qui glissent ; plein écran par
  `clip-path` sur une mise en page déjà posée, donc rien ne se recalcule pendant l'animation.
- **La barre du panneau n'était pas celle du profil** : native, 4 px, toujours visible. `BarreListe` dessine la même.
  La fine du navigateur est désormais invisible tant que la souris n'est pas sur sa liste.
- **`Curseur` partout** (réglages, sous-titres, studio, avatar, lecteur, administration), et le contrôle le tient.
- **Avatar AniList** à part dans la session (`anilistAvatar`), relu une fois pour les sessions déjà ouvertes.
- **Horloger déployé** avec `rappels.yml` : `env.sh` du banc change de dossier, faire le `cd` après.

## 2026-12-25 — Lot 8 : images rapides, arrivée animée, rappels, réglages à droite, une règle par élément

- **Images des notifications en minutes** : wsrv.nl refuse maintenant AniList, chaque image attendait ce
  refus avant de repartir vers l'original. 12 affiches : 5,4 s de refus avant, 0,4 s en direct et en taille
  moyenne. Elles sont préparées avant le clic : panneau complet en 72 ms au banc, 40 notifications.
- **`docs/COMPOSANTS.md`** : le mot de Luc → le fichier → ses règles. La barre de défilement avait une dizaine
  de styles ; il n'y en a plus qu'un, `styles/scrollbar.css`, et `check-composants` refuse les autres.
- **`overscroll-behavior: contain` ne retient rien si l'élément ne défile pas** : avec peu de notifications,
  la molette passait à la page. Le panneau l'arrête lui-même.
- **Rappels** : ils ne partaient jamais site fermé, ignoraient le dernier épisode d'une saison et se
  taisaient avec « Nouveaux épisodes ». Table `rappels` et tâche toutes les 10 min.
- **`bg-action/15` et `ring-action/40` ne donnent rien sur PC** (l'anneau vire au bleu) : `color-mix` en style.

## 2026-12-25 — Lot 7 : le panneau s'anime chez Luc, langue et durée par épisode

- **« Le panneau apparaît d'un coup », deux lots de suite** : KDE a les animations coupées sur son poste,
  Chrome répond `prefers-reduced-motion: reduce`, et la règle du panneau s'y retirait. Les bancs tournaient
  animations actives. `boite.mjs` tourne maintenant en `reduce` d'office (`REDUIT=0` sinon). Les
  notifications s'animent toujours : `Sheet` a une option `anime`.
- **Épisodes** : « durée · Sub ou VF · date », dans la langue choisie. La durée est celle relevée chez un
  lecteur (`episode_runtimes`, par `/api/v2/langues`), AniList à défaut.
- **Appui long sur une notification** : plus rien, ni aperçu, ni fiche au lâcher, ni menu d'Android.
- **Bande-annonce** : la tache floue sur le bouton de YouTube est retirée, on préfère le voir, petit (×9).

## 2026-12-25 — Notifications, lot 6 : plus simples, et le haut de la bannière sous l'encoche

- **Retirés** : bande-annonce dans les cartes, « Reçues / Historique ». Un panneau de notifications n'est pas
  une boîte mail ; supprimer suffit, avec « Annuler » dans la notice du site.
- **« Les boutons ne marchent pas »** voulait dire : aucune réaction au survol ni au clic. Un bouton qui
  répond sans bouger passe pour cassé (`as-vif`).
- **L'ouverture du panneau semblait instantanée** : 0,28 s avec une courbe qui faisait presque tout le trajet
  dès les premières images. La durée ne suffit pas, la courbe compte autant.
- **Un élément masqué par `display:none` ne s'anime pas** : la recherche se resserre maintenant en largeur
  et en opacité ; ce qui est recalé d'un coup y va en glissant (FLIP dans panneau.ts).
- **Bannière** (annulé le 26/12, Luc : l'image seule, son haut derrière l'heure) : dans l'app, l'image passait sous l'heure (59 px). Elle commence dessous et son reflet
  remplit le haut (BanniereImage).

## 2026-12-25 — Notifications, lot 5 : panneau immédiat, cartes par le bas, « Activer » une seule fois

- **Les boutons « ne marchaient pas » sur PC** : la carte se dépliait vers le haut et les descendait de
  219 px entre l'arrivée de la souris et le clic. Le banc cliquait par programme et ne le voyait pas ; il
  utilise maintenant une vraie souris. Règle : rien ne bouge au-dessus de ce qu'on vise.
- **Une variable CSS sur `<html>` recalcule toute la page** : 0,7 s sur One Piece, à l'ouverture du
  panneau et à chaque image de la poignée. `--as-dock` n'est plus héritée et ne touche que ses lecteurs.
  `w-screen` en est un, par `tailwind.config.js` : oublié d'abord, le lecteur vidéo ne rétrécissait plus.
- **`html[attribut] … > *` ou `… :is(img, a)`** coûtent pareil : viser des classes.
- **Lumières d'ambiance derrière la carte** : essayées, retirées, coupées net par le bord de la liste.
- **Barre de défilement de la fiche** retirée ; elle n'apparaissait que dans la pop-up.
- `ring-white/15` n'existe pas dans cette version de Tailwind : l'anneau retombe sur le bleu d'office.
- **Pièges de banc** : trois parties de `boite.mjs` ensemble chargent la machine et faussent les gestes ;
  deux au plus. Deux processus en même temps s'effacent leurs données.

## 2026-12-24 — Notifications, lot 4 : panneau à droite sur PC, filtres, bande-annonce dans la carte

- Mode d'emploi : `docs/NOTIFICATIONS.md`. Sur PC, le site se resserre à gauche (`--as-dock`) et le
  panneau reste ouvert d'une page à l'autre. Fermé, le PC est identique au pixel.
- **Changer d'anime depuis la lecture plantait la page**, panneau ou non : `info` repasse par `null` et la
  liste de l'ancien lisait `info.id`. La page d'erreur rechargeait seule, donc personne ne l'avait vu.
- **La barre du profil s'affichait sur la lecture** : page gardée dessous, barre portée dans `body`.
  `PageScrollbar` lit maintenant `GelContext`.
- **Lignes claires dans les coins** : un voile posé sur une image arrondie laisse passer sa bordure.
  L'image est assombrie par un masque, le liseré peint au-dessus.
- **Une carte repliée dès la sortie de la souris** faisait remonter les suivantes, qui s'ouvraient à leur tour.
- **Pièges de banc** : `env.sh` fait un `cd`, le sourcer avant de changer de dossier ; un premier envoi
  par Google peut dépasser 35 s machine chargée ; dix essais par 10 min, puis 429.
- iPhone : ni image ni retrait de « from … » pour une app web. Rendu iPhone et Chrome de Luc pas vus.

## 2026-12-24 — Notifications, lot 3 : un seul menu, une notification = une chose

- Retour de Luc : « un seul menu et pas 36 000 ». Page `/en/notifications`, piles, filtres et lien
  Réglages supprimés ; historique sur place, à hauteur fixe ; au doigt, la cloche remplace le menu du profil.
- **Un bouton posé dans un lien** obligeait à une seule action par carte : le lien est maintenant étiré
  sous le contenu, les boutons par-dessus. D'où Accepter, Refuser et « À voir plus tard » dans la carte.
- **Un profil privé ne prête pas sa bannière.** La copie du réglage rangée sur le compte répond d'abord
  (`lirePrive`), la base des profils ensuite, parfois lente à s'éveiller.
- **Un refus retenu par Chrome** ne se redemande pas : une consigne, puis `permissions.onchange` termine seul.
- iOS impose « from <nom de l'icône> » aux apps web, et ignorerait les images (deux essais envoyés à Luc).
- **Piège de banc** : `NEXT_PUBLIC_VAPID_KEY` absente à la compilation, et plus aucune proposition ne s'ouvre.

## 2026-12-24 — Notifications, lot 2 : la cloche, les règles, l'accueil

- Mode d'emploi : `docs/NOTIFICATIONS.md`. Boîte partagée entre appareils, glisser pour enlever,
  historique, page `/en/notifications`, réglages par type, faux contenus d'essai.
- **Aucun lien vers une fiche ne marchait dans un panneau.** `Sheet` arrête la propagation, et
  `popupLinks` y lisait un refus d'ouvrir. Seul `preventDefault` refuse désormais ; `stopPropagation`
  ne compte que depuis un bouton posé dans le lien.
- **La fenêtre « activer » ne venait pas sur PC** : sa mémoire (`aniscroll:pushProposee`) voyageait avec
  les réglages du compte, donc l'iPhone la faisait taire partout. D'où la convention `aniscroll:ici:*`.
- **Et elle s'ouvrait derrière la fiche sur PC** (z 100 contre 9991), en se croyant vue :
  `DIALOG_OVERLAY_FICHE` pour une fenêtre qui s'ouvre toute seule.
- **Badges regagnés à chaque connexion** : jugés avant l'arrivée de ceux du compte. On l'attend, 20 s au plus.
- **Fonds flous** : bannière demandée à 200 px de haut pour 430 affichés. Taille d'origine, et l'affiche
  nette à droite quand il n'y a pas de bannière.
- **Piège de banc** : la première ligne de la cloche peut être la carte d'accueil, qui n'est ni en base
  ni dans l'historique ; et la cloche s'arrête à 12 piles, compter la boîte plutôt que l'écran.
- Pas vu : l'appui sur une alerte d'un vrai iPhone.

## 2026-12-24 — Notifications, lot 1 : le socle (iPhone, Android, PC)

- Mode d'emploi : `docs/NOTIFICATIONS.md`. Abonnement, service worker, « Mes appareils », guides,
  carte illustrée, bouton d'essai. Rien n'est encore envoyé tout seul.
- **`web-push` 4 n'a plus d'export par défaut** et ses types datent de la 3 : `import webpush` compile
  et échoue à l'exécution. Importer `{ sendNotification }`.
- **Google répond parfois 410 dans les secondes qui suivent un abonnement, puis livre.** Un appareil
  de moins de 10 min a une seconde chance et n'est jamais effacé pour ça.
- **Piège de banc** : le Chrome du poste installe tout seul l'extension KDE après ~2 s, ce qui tue le
  service worker du site (« Operation has failed »). `telephone.mjs` passe `--disable-extensions`.
- **La cloche montre les cartes** (demande de Luc, avancé du lot 3) : mêmes alertes qu'avant, calculées
  dans la page. Elle dit « est sorti », pas « disponible » : sans langue, on ne sait que la diffusion.
- **Fenêtre « activer » à la première connexion** (`PropositionPush`), une fois par compte et par
  appareil, jamais pendant un épisode ni sur une autre fenêtre. La cloche la rouvre.
- Pas vu : un vrai iPhone, un vrai Android.

## 2026-12-24 — Bande-annonce : départ caché avant l'appui, essayé puis RETIRÉ

- **Retiré le jour même, décision de Luc : on garde ×9 et la vidéo dès sa première image, et on attend
  la mise à jour d'iOS (« Dessin direct »).** Ne pas le remettre sans sa demande. Code : `c0699aba`.
- **YouTube montre son voile et son bouton à chaque départ, reprise ou saut, mais rien du tout quand
  on rend seulement le son à une vidéo qui tourne déjà**, même à ×1. Mesuré avec le vrai lecteur :
  `seekTo(0)`, pause puis lecture, `loadVideoById` font tous revenir l'habillage ; `unMute` et
  `setPlaybackRate`, non.
- **Départ caché** (`TrailerTile`, au doigt) : bande-annonce à l'écran, elle part muette sous la
  vignette à ×0,25 ; l'appui remet ×1 et le son. Appui → image : 0,7 s → 0,06 s. Prix : ~1,7 s du
  début perdues après 7 s d'attente. Sans appui : retour à 0 toutes les 5 s de vidéo, arrêt au
  3e tour (~1 min). Rien sous Économie de données. Appui avant la fin du voile : on le voit finir.
- **Piège** : l'iframe doit naître muette (`muted`). Sinon Vidstack rend le son juste après notre
  `mute`, et le navigateur refuse le départ sans geste : lecteur bloqué en `data-waiting`.
- **Dessin direct** : le correctif WebKit est dans le moteur 627.1 ; iOS 27.3 est en 626.1 et la bêta
  27.4 en 626.2. Pas avant la version d'après, sans doute au printemps 2027.
- Pas essayé sur un vrai iPhone : le départ muet sans geste, et le son rendu par l'appui.

## 2026-12-24 — Douzième essai de Luc : la vidéo tout de suite

- La vignette ne reste plus 4 s devant la vidéo : elle part à la première image. De l'appui à la
  vidéo visible : 4,7 s → 0,7 s. **Choix de Luc : le voile et le point de YouTube se voient ~4 s,
  minuscules. Ne pas remettre d'attente pour les cacher.** Le timbre ne sert plus qu'au chargement.
- **Pourquoi tant de mémoire** : une couche de YouTube, à ×9 sur un écran à 3 pixels par point, fait
  10 530 × 5 920 pixels × 4 octets, soit ~250 Mo (×12 ~440 Mo, ×100 ~30 Go). WebKit plafonne chaque
  couche à 156 Mo (`cMaxScaledTiledLayerMemorySize`), mais YouTube en empile plusieurs, même
  transparentes. La vidéo, elle, ne coûte presque rien.

## 2026-12-24 — Onzième essai de Luc : d'où vient le rechargement au-delà de ×10

- **Le moteur relance une page tuée** : WebKit, `tryReloadAfterProcessTermination`. Opera sur iPhone
  est le même moteur, d'où le même effet. Aucun script ne peut le bloquer : la page n'existe plus.
- **Et le site se rechargeait lui-même au retour du réseau** (wifi vers 4G) : `reloadOnOnline` vaut
  `true` d'office dans next-pwa. Vérifié : l'ancienne version recharge, la nouvelle non. Suspect
  sérieux des rechargements « au hasard » des essais précédents. Coupé, PC compris. Les deux
  autres passent par `lib/ui/recharge.ts` : ils disent pourquoi et attendent la fin de la vidéo.
- **Journal** (`lib/player/trailerSobre.ts`) : 4 battements par seconde ; `/en/lab/trailer` dit au
  retour si la page a été tuée (à quelle étape, après combien), rechargée, quittée, ou rechargée
  par le site. Après une page tuée : même endroit, même seconde, un cran plus bas.
- **Mesuré au simulateur** (`vm_stat`, habillage à `opacity: 0` comme chez YouTube) : peu au départ
  (timbre), puis à l'affichage ×9 ~380-760 Mo, ×12 ~575-710, ×16 ~680-1200, ×24 ~1700. Bruit fort
  d'une machine à l'autre. **Ouvrir par étapes : aucun gain, écarté. Iframe moins haute (×1,5 au lieu de
  ×3) : gain irrégulier**, donc un bouton du lab, pas le réglage d'office.
- **Dessin direct** (`zoom` CSS, détecté par `zoomDessine`) : ×100 sans surcoût dans Chrome ; sur
  iPhone il attend le correctif WebKit du 11/11/2026. Bouton du lab, jamais essayé sur Safari.
- **Piège** : une carte de bande-annonce se remonte ; « une seule fois par page » se marque quand c'est
  fait, pas quand c'est lu.

## 2026-12-24 — Dixième essai de Luc : la barre du profil, `clientY` faux sur iOS

- **Cause de « ça va dans tous les sens »** : Safari iOS envoie le doigt en coordonnées de la
  PAGE et en retire le défilement que connaît le script (WebKit, `NativeWebTouchEventIOS.mm`,
  `Touch.cpp`). Quand c'est nous qui défilons, les deux ne sont pas à la même image : `clientY`
  se trompe de ce que la page vient de parcourir, la poignée saute, la page repart. Pire sur une
  longue page : Ma liste, Badges. ~~Tout glissé qui fait défiler la page lit `screenY`.~~ **Faux, corrigé le 26/12 : `clientY`.**
- **Le flou n'était pas la cause** (Luc : aucun changement avec ou sans). Il coûte à la carte
  graphique, son retrait pendant le geste reste.
- `mobile-barre.mjs` imite maintenant ce défaut (`COMME_IOS`) : l'ancienne barre s'écarte du doigt
  de 196 à 379 px, la nouvelle de moins de 1,5. Chrome ne l'a pas : un banc vert n'y prouvait rien.
- **Rectangle au milieu de `/en/lab/trailer`** : notre bouton pause, vu à travers le timbre du
  départ allégé, PAR-DESSUS la vignette (`isolation` manquait). Nos commandes y sont cachées : ce
  qui reste au centre vient de YouTube et change bien avec la taille.

## 2026-12-24 — Neuvième essai de Luc : la bande-annonce purgée, ×9 et départ allégé

- **Cause** : Safari iOS dessine l'habillage de YouTube à sa taille AGRANDIE, puis le réduit.
  La mémoire suit donc le carré du facteur. Simulateur, faux lecteur, hauteur ×3 du site :
  ×5 ~320 Mo au lancement, ×9 ~800, ×16 ~1500, page figée à ×20-×32. Le banc du sixième essai
  (« égal jusqu'à ×32 ») n'avait pas cette hauteur ×3 et ne lisait que les processus : la
  mémoire de dessin ne s'y voit pas, il faut `vm_stat`.
- **Départ allégé** (`.as-trailer-fente`) : tant que la vignette couvre la vidéo, Safari ne voit
  qu'un timbre de l'iframe et ne dessine que lui. À ×9 : 1173 → 466 Mo et 447 → 162 Mo (deux
  machines), pire image 3 à 11 fois plus courte. `clip`, pas `clip-path`. YouTube part quand même.
- **×9 d'office** : ×32 allégé reprend 1,6 à 1,9 Go une fois découvert. Une page tuée fait
  descendre d'UN cran (9 → 5), plus d'un coup à ×5. `/en/lab/trailer` : valeur libre, 3 à 200.
- **Écarté** : `zoom` CSS sur l'iframe. Il dessinerait petit d'emblée, mais WebKit ne le fait que
  depuis un correctif du 11/11/2026 (eb1454acac), absent des iPhone actuels. À reprendre plus tard.
  La définition n'y est pour rien : YouTube choisit 1080p à ×9 comme à ×100.

## 2026-12-24 — Huitième essai de Luc : ×100, listes fantômes, la vraie cause de la barre

- **La barre du profil** : le flou du studio (26 px par défaut), un calque par carte, refait à
  chaque pas. Travail de la carte graphique, sans et avec : Aperçu 7 → 42 %, Badges 7 → 68 %,
  Statistiques 5 → 25 % (87 % avec un fond animé). Retiré pendant le geste : 6 à 8 %. **L'entrée
  d'avant la disait fluide à tort** : banc lancé flou éteint, et les images de la page restent à
  17 ms dans tous les cas. La course suit aussi la barre d'adresse d'Opera et de Safari.
- **Bande-annonce ×100** d'office, demandé par Luc. `/en/lab/trailer` accusait Safari dès que la
  page revenait, même rechargée ou quittée, même dans Opera. Seule une page partie sans
  `pagehide` et au premier plan compte ; lecture libre à toutes les tailles.
- **Listes AniList** : la connexion recréait « Watched using Moopa » chez chaque membre (héritage
  de Moopa), et l'éditeur montrait les noms du jour de la connexion. `lib/anilist/customLists.ts`
  les relit depuis le navigateur ; une liste vide apparaît. Se connecter n'écrit plus rien
  chez AniList. **En production, l'ancienne connexion la recrée encore** jusqu'au passage en `main`.

## 2026-12-24 — Septième essai de Luc : page qui se ferme, vieille version, barre, volume

- **Appui long qui recharge la page** : cause probable, pas reproduite. ×32 avait été envoyé
  sans mesure avec le vrai YouTube, et les lumières ouvraient un second lecteur. Au doigt : un
  seul lecteur, ×5, lumières tirées de la vignette. Un plantage repasse à ×3 pour deux semaines.
- **Un morceau de code raté rechargeait la page** (`FicheSheet`, `_error`) sans second essai. Vu
  sur l'ancienne version comme la nouvelle, dans Chrome. `lib/ui/morceaux.ts` redemande deux fois.
- **Vieille version** : cause probable, pas reproduite. `Cache-Control: public, max-age=60` laissait
  le téléphone rouvrir un ancien document et ses fichiers. Pages en `no-store` pour le
  navigateur, en-tête du CDN inchangé (`cdnCacheControl.ts`) ; `/cache-neuf.txt` vide l'existant.
- **Icône YouTube** : YouTube refuse de lire sur les machines GitHub (« not a bot »), donc aucun
  essai sur iPhone simulé. ×200 marche dans Chrome PC mais garde le voile gris, qui couvre la
  moitié haute du cadre à toute taille. D'où un cadre **trois fois plus haut** que la vidéo, la
  vignette devant 4 s, une tache floue au centre 4,6 s après une reprise ou un saut.
  `/en/lab/trailer` essaie jusqu'à ×200 sur un vrai téléphone et garde la plus grande taille qui tient.
- **Barre** : le flou studio couvrait une carte de 76 000 px ; l'animation d'entrée se rejouait sur
  chaque ligne ; chaque ligne traversée demandait `/api/v2/fiche` (du quota Vercel aussi) ;
  `next/link` observait chaque ligne. 800 titres, processeur ×4, Chrome sans carte graphique :
  p95 de 601 à 170 ms, écart 0 px, 0 ligne créée. La fluidité réelle reste à voir sur l'iPhone.
- **Bulle, curseur et message de volume retirés** à la demande de Luc.

## 2026-12-24 — Sixième essai de Luc : barre de défilement, bande-annonce ×32, saut discret

- **Barre de défilement « au mauvais endroit »** : trois causes. Les lignes de Ma liste
  faisaient 96 ou 112 px selon que `content-visibility` les avait dessinées (marges
  comptées deux fois), et Safari ne rattrape pas ces changements comme Chrome. Chaque pas
  lançait les affiches de tout ce qu'on traversait. Et rien ne disait où l'on était.
  Hauteur unique par vue, lignes posées dans l'image du mouvement, affiches à l'arrêt,
  bulle de repère. Mesuré dans WebKit, 800 titres : écart au doigt 0 px, hauteur constante.
- **Fiche blanche qui recharge** : deux causes traitées, aucune prouvée sur l'iPhone.
  L'iframe YouTube se montait 500 px avant d'être vue, donc en traversant la fiche : elle
  attend maintenant d'être à l'écran, page immobile. Et `_error` recharge la page une fois
  sur un écran vide : le fond du site est posé dès le premier octet.
- **Bande-annonce** : solution du post de Luc (Stack Overflow 79995124), sans flou. Vignette
  devant jusqu'à ce que l'horloge ait été vue sous 0,5 s puis au-dessus. Son ×200 fige
  Safari iOS (simulateur : mémoire égale de ×1 à ×32, page qui ne répond plus dès ×64, avec un
  faux lecteur ; pas mesuré avec le vrai YouTube, faute de machine) : ×32.
  À ×16 le point et un trait restent visibles sur fond blanc. Reste ~3 s le voile dégradé de YouTube, qu'aucun agrandissement n'enlève.
- **Volume iPhone** : `video.volume` est accepté puis remis à 1 juste après, d'où un curseur
  qui ne faisait que 0 et 100 %. Le contourner (Web Audio) est impossible en HLS natif, le
  moteur de l'iPhone : pas de curseur là-bas, il suit le doigt partout ailleurs.
- **Croix sur la page de lecture** : celle de la fiche endormie dessous. `flex` l'emportait
  sur `hidden`.
- **Sélection bleue** : sur un élément non sélectionnable, iOS prend le texte voisin. Plus
  rien ne se sélectionne au doigt, sauf champs et `data-copiable`.
- **Rotation** : la page s'estompe à 35 % au lieu de passer à zéro.
- **Carrousel d'accueil** : retour aux images d'origine, demandé par Luc. L'affiche TMDB
  (plus nette) est souvent un tout autre dessin que l'image large : le téléphone et le PC ne
  montraient pas la même chose (Overgeared). Pochette AniList au téléphone, image large au PC.
- **« NO IMAGE » alors que l'affiche existe** : AniList l'avait ajoutée après la mise en cache
  de l'accueil. Toute image vide affichée redemande la vraie, en un lot, du navigateur à
  AniList (`lib/images/affichesManquantes.ts`) : ni Vercel ni Turso.
- **Piège** : une poignée élargie recouvre les boutons du bord (la palette du profil).

## 2026-12-23 — Cinquième essai de Luc : pages gardées, barre unique, YouTube ×8

- **Retours** : au doigt, la page de départ et les deux dernières fiches restent montées,
  endormies (`lib/mobile/gardees.ts`, `PagesGardees`). Revenir de la vidéo ne demande
  plus rien au réseau. Au-delà de deux fiches, elles se reconstruisent depuis la mémoire.
- **Barre du bas** : une seule, rendue par `_app` (`BarreOnglets`), jamais remontée.
- **Bouton pause de YouTube** : deux causes. Le lecteur repassait à sa taille réelle quand
  l'iPhone refusait le son, et ×4 laissait le bouton lisible. Maintenant ×8 dès le départ,
  petit flou au centre 5 s, et l'image fixe couvre tout retour à la taille réelle. Un
  trait d'un pixel (le bas du voile de YouTube) passe sous le même flou.
- **Assombrissement de la fiche** : calculé en JS. L'animation CSS liée au défilement se
  perdait quand la page changeait de hauteur.
- **Graphe** : se glisse au premier contact, images comprises. À son bord, le geste
  suivant fait défiler la page. Remplace « un appui le prend ».
- **Listes longues** : seules les lignes proches de l'écran existent (`listeFenetre.ts`,
  83 sur 800). Profil : tous les blocs se préparent, un par image, une fois la page calme.
- **Appui long** : contenu de la carte PC (`PreviewBody`, commun aux deux).
- **PC** : le carrousel prend l'affiche du téléphone, cadrée à 20 % du haut. Rien d'autre.
- **Piège** : la barre étant hors des pages, un plein écran (studio du profil) doit poser
  `as-scene-nav-hidden` pour la cacher.
- **Piège de banc** : plus de trois Chrome à la fois inventent des échecs.
- À confirmer sur l'iPhone : mémoire (×8 et pages gardées), son, bouton YouTube, fluidité.

## 2026-12-23 — Quatrième essai de Luc : pile de pages, bande-annonce, appui long

- **Pile** (`lib/mobile/pile.ts`) : chaque entrée d'historique porte un numéro
  (`__asIdx`), la dernière page principale est retenue. Bord gauche = une page ; croix
  et tirer = tout, par un seul `history.go(-n)`. Le PC garde sa croix d'avant.
- **Pochettes en 404 : notre faute.** On fabriquait l'adresse `/cover/large/` ; elle
  n'existe pas pour tous. N'utiliser que l'`extraLarge` donné par AniList.
- **Bande-annonce** : le doigt ne touche plus jamais YouTube, sinon son bouton pause
  s'affiche. Départ muet, son demandé dans le même appui, « Activer le son » si refusé.
- **Vidstack** : `player.muted = x` est différé et regroupé ; pour un effet immédiat,
  `player.provider.setMuted(x)`.
- **Volume** : Safari iPhone ignore `volume` (WebKit 241657). Curseur sur Android
  seulement ; le contournement Web Audio est écarté (WebKit 276813).
- **Appui long** = `PreviewSheet` (ouvrir, partager, copier, ajouter). Dans un `Sheet`,
  ouvrir une fiche par `router.push` : le clic d'un lien y est arrêté.
- **Menus du lecteur** : un `!important` empêchait l'animation de fermeture ; elle passe
  par `translate`.
- **Graphe** : un appui le prend, un appui dehors le rend. **Barre du profil** : mesures
  figées pendant qu'on la tient, la page change de hauteur en chargeant ses blocs.
- PC : « Épisodes » dans l'éditeur, carrousel en 1920 px, rien d'autre.
- **Pièges de banc** : `pc-regression` ment sous charge (la référence diffère d'elle-même) :
  le rejouer seul avec `TRANCHES=1`. Une capture juste avant un appui fait rater l'iframe.
- À confirmer sur l'iPhone : le son au premier appui, la fluidité de la sortie en tirant.

## 2026-12-23 — Troisième essai de Luc : retours, zoom, netteté, recherche

- **Bande-annonce ×4** (×2 laissait voir YouTube, ×200 et ×10 fermaient la page). À
  confirmer sur un vrai iPhone ; le filet `trailerSobre` reste. La « ligne noire »
  était UN pixel d'arrondi au bas de l'iframe, souligné par la lumière : 1 % de débord.
- **Revenir** : croix visible au téléphone, et tirer vers le bas marche aussi quand la
  fiche est une vraie page (ouverte depuis la lecture). La croix s'écarte de la barre
  d'onglets : `useColle` pose `data-onglets-colles` = `approche` ou `colle`.
- **La page derrière et le zoom** : `lib/mobile/dialogLock.ts`. `overflow` sur `<body>`
  ne suffisait pas, la fiche l'annule pour sa barre collante.
- **Bouton Enregistrer transparent** : `listEditor.css` est importé avant la remise à
  zéro de Tailwind, qui gagne à égalité. Corrigé au PC aussi.
- **Netteté** : carrousel du téléphone = affiche TMDB sans texte en 1280 px
  (`pickPoster`, gardée dans le cache d'images existant) ; `cardSrcSet` sert 460 px aux
  écrans denses. 460 px est le maximum d'AniList.
- **Image dans l'image en quittant l'app : abandonnée sur iPhone** (WebKit 303885).
  Bouton caché depuis l'écran d'accueil ; Android la garde.
- Fiche : tags en pastilles, titres de section blancs, statut seul, graphe en colonne.
- **Pièges de banc** : le geste du bord est à Safari, on le rejoue par `history.back()` ;
  trop de bancs de suite et AniList ne répond plus (« gave up waiting for token »), la
  recherche est alors vide.

## 2026-12-23 — Deuxième essai de Luc : bande-annonce qui plante, réglages, clavier

- **La bande-annonce fermait la page** au lancement : l'iframe passait d'un coup à dix
  fois le cadre pendant qu'une deuxième iframe (les lumières) démarrait. Désormais ×2
  au plus, copie des lumières de ~270 px montée 1,8 s APRÈS la vidéo. Cause
  probable, PAS prouvée : le simulateur de GitHub ne lit pas la vidéo (image noire),
  toutes les variantes y survivent, l'ancien ×10 compris. Seul un vrai iPhone tranche.
- **Filet** (`lib/player/trailerSobre.ts`) : un repère posé au lancement et retrouvé à
  l'ouverture suivante = page fermée. Pendant deux semaines, halo fixe et iframe à
  taille normale sur ce téléphone.
- L'interface de YouTube est couverte sur les DEUX chemins (appui direct, départ muet) :
  bouton pause plein pendant 4,6 s (`data-couvre`).
- **Réglages** : `data-panel` sur l'hôte des lignes, le CSS cache le reste du menu. Au
  PC, « Automatisation » et « Lumières » gardent la ligne de l'autre, c'est voulu.
- Plus de repère rond sur la barre de lecture ni de flèche à côté du titre.
- **Profil** : `PageScrollbar touch`, aussi montée sur le profil sans compte.
- **Clavier** (`Sheet`) : la recherche passe dessous (`underKeyboard`). À la fermeture, le
  panneau s'arrêtait au bord du clavier : sa course ne comptait pas `--as-kb`, et la
  saisie gardait le focus.
- **Couleurs de la fiche** : graphe et trait des onglets encore en dur ; boutons
  secondaires à 7 % / 12 % de blanc (`--btn`, `--btn-line`), comme le site de référence.
- **Piège de banc** : une notification de badge peut prendre un appui « sur le fond ». Et
  YouTube finit par ignorer les appuis d'un Chrome automatisé : passer par le clic de
  la vignette (départ muet) pour juger le rendu.

## 2026-12-23 — Essai iPhone de Luc : lecteur, lecture, fiche, profil, barres

- **Lecteur au doigt** : un seul montage, deux habillages (`TouchChrome.tsx`), et
  Vidstack toujours dans sa forme large. Commandes bornées à l'image
  (`--as-cote-*`). Pas d'avance = réglage `seekStep`. Réglages rares dans « Plus ».
- **Image dans l'image** (`lib/player/pip.ts`) : méthode Safari d'abord ; refusée aux
  sites de l'écran d'accueil d'après WebKit 303885, donc le bouton le dit.
- **Cadres VOSTFR décalés après rotation** : la pastille était mesurée une fois ; un
  `ResizeObserver` la suit.
- **Bande-annonce** : iframe ×10 en lecture (ramenée à ×2, entrée au-dessus ; à ×200 Safari fermait la page), mais à
  taille normale AVANT : YouTube ignore l'appui tombé dans une iframe réduite, et la
  vidéo partait sans le son. L'interface de YouTube reste ~4 s après l'appui : nos
  boutons la couvrent d'autant, le nôtre pile au centre.
- **Ma liste depuis le profil** : Next change le `#` par `pushState`, sans
  `hashchange`. `demandeListe` / `useVersListe` (`tabHash.ts`).
- **Avatar en double** : la photo n'avait pas sa propre boîte ronde.
- **Carte musique** : `position: sticky` dans un rail qui finit au pied de page ;
  recalculée au défilement, elle avait une image de retard. `overflow-x: hidden` sur
  `body` empêchait tout `sticky` : `clip` sur ces pages.
- **Bingo** : la hauteur du bloc suit sa largeur (`BINGO_TETE`), une case ouvre un
  panneau.
- **Barres de défilement** : un habillage commun à la souris (`*::-webkit-scrollbar`,
  14 px de prise, 6 dessinés). Chrome ignore cet habillage dès que
  `scrollbar-width` est posé : réservé à Firefox. Au doigt, iOS ne laisse pas saisir
  sa barre : `ScrollGrip` + classe `as-grip-host`.
- Tirer pour rafraîchir : retiré partout.
- **Halo de la bande-annonce invisible au doigt** : en `z-index: -1`, il passait
  sous le fond de la page. Sa section prend `isolation: isolate`.
- **Fluidité** : le bloc des statuts relisait la mise en page à chaque rendu, et
  l'ancre de rotation à chaque défilement (`viewport.ts`, désormais 260 ms après).
  Processeur ÷ 4, 95 % des images : Ma liste 366 → 200 ms au premier passage,
  16,8 au second. Reste le montage du contenu : Découvrir 117, fiche 117 à 150.
- **`pc-regression.mjs`** : sur la fiche, la capture pleine page perd parfois le
  bandeau ou le halo. Refaire une capture d'écran simple avant de conclure.

## 2026-12-23 — Interface d'application, lots 3 à 7 : rotation, graphe, bande-annonce, lumières

- **Rotation** (`lib/mobile/viewport.ts`) : iOS annonce sa taille en plusieurs fois
  et chaque composant mesurait au mauvais moment. Un seul module attend que
  largeur, hauteur et encoche soient stables 130 ms, envoie UN `resize`, puis remet
  la page où elle était. Banc `mobile-rotation.mjs` : 20 écrans, aller et retour.
- Couché : `--as-tab-h` (barre compacte de 44 px), images d'un bord à l'autre
  (`as-bord-a-bord`). Un ancêtre qui coupe prend `as-coupe-bord`.
- **Graphe au doigt** : seules les cartes proches de l'écran existent, un dessin par
  image sans rendu React. One Piece, processeur ÷ 4 : 95 % des images à 16,8 ms
  (`mobile-graphe.mjs`). Dans la fiche c'est un aperçu : un appui l'ouvre.
- **Bande-annonce** : Safari ne donne le son que si le doigt touche l'iframe
  elle-même. Le lecteur se prépare à l'approche (un seul, retiré loin), et la
  vignette laisse passer le doigt. Appui trop tôt : départ muet et « Activer le
  son ». Le démonter en plein chargement levait une exception dans Vidstack ;
  YouTube ne répond parfois jamais à un lecteur : relancé après 7 s.
- **Lumières** (`AmbiantLeger.tsx`) : la vidéo est copiée en 16 × 9 pixels et
  agrandie par la puce ; l'agrandissement EST le flou. Rien n'est dessiné en pause.
- **Arrivée de page** (`pageMotion.ts`).
- Retour d'appui : l'enfoncement pour les boutons, l'assombrissement pour les
  liens et cartes ; les deux ensemble faisaient double emploi.

## 2026-12-23 — Interface d'application, lot 1 : plus de barre du haut

Demande de Luc : « dans une vraie interface mobile, on n'a pas de navbar ».

- **Cinq onglets** : Accueil, Découvrir, Recherche, Ma liste, Profil. Le Programme
  passe dans le menu du profil avec notifications, saison, réglages et le reste.
- **`--as-nav-extra` devient négatif** (encoche − 64 px) : les pages restent écrites
  pour 64 px de barre et remontent par une *marge*, une marge interne ne pouvant
  pas être négative. PC et tablette couchée : rien ne change.
- Barre masquée en CSS (`max-lg:hidden`), pas en JS : aucun saut au chargement.
- Une barre collante laissait voir la page dans l'encoche : `useColle`.
- **Panneaux : un seul geste.** Le geste était attribué une fois pour toutes au
  contenu ou au panneau ; Safari faisait rebondir le contenu seul sur un fond
  immobile. Arrivé en haut, le même doigt emmène le panneau, et inversement.
- Partis avec : salon sous la barre d'onglets, croix du graphe, statuts traduits,
  notice de badge trop large, studio sous l'encoche, « Passer l'intro » couché.

## 2026-12-23 — Deuxième passe, lot G : la réponse à l'appui

Mesuré en local, 4G simulée, processeur ÷ 4, un passage par version : de l'appui
à l'écran suivant, Ma liste 262 → 83 ms, Programme 128 → 61, Découvrir 110 → 78,
lecture depuis la fiche 556 → 139.

- **Le squelette était dans le document, pas à l'écran.** Une page déjà en mémoire
  se montait dans la même tâche. `installPaintFirst` (RouteSkeleton) fait attendre
  une image au routeur, au doigt seulement ; les données partent sans attendre.
- **La fiche couvrait le squelette** (page figée dessous) : il se pose alors dans
  `<body>`, et la feuille ne se démonte qu'après.
- Au doigt : ni délai de 120 ms, ni fondu du squelette. Souris inchangée.
- `:active` assombrit liens et boutons au doigt (`:where`, donc sans priorité sur
  une opacité posée). Le doigt simulé de Chrome ne le déclenche pas : à voir sur
  un vrai téléphone.
- Vignette de la bande-annonce (~120 Ko) à 350 px de l'écran, au doigt.
- Icône de l'écran d'accueil : `start_url` `/en`, sans la redirection de `/`
  (`id` reste `/`, c'est la même application).

**Pas de gain** sur l'ouverture de la fiche en pop-up (~150 à 330 ms selon le
passage) : l'appui s'y voit par `:active`. Le contenu reste à 0,6-1,9 s.

## 2026-12-22 — Deuxième passe, lots B et C : le graphe et le tour des écrans

**`docs/mobile/SITE.md`** : 27 pages, 55 panneaux, leurs liens et leur statut. Il
est généré ; `site-map.mjs --check` (dans build-test) échoue sur un écran absent.
**`mobile-panneaux.mjs`** appuie sur chaque bouton et capture ce qui s'ouvre.

**Causes communes**
- `bg-action/15`, `ring-white/15`, `text-white/45`… : 22 teintes (~230 usages) ne
  produisaient **aucun style**. Tailwind 3.3 n'a ni ces paliers, ni d'opacité sur
  une variable CSS ; `ring-1` prenait son bleu par défaut. Rétablies sous 1024 px
  et au doigt pour fonds, bordures et anneaux. Textes et PC inchangés, en attente
  d'une décision de Luc.
- Les constantes d'AniList passaient en anglais : `lib/i18n/mediaLabel.ts`.
- Espaces insécables dans `fr.json` (« » » et « : » seuls en début de ligne).

**Écrans** : bannière du profil prolongée derrière la barre ; notice de badge sur
une plaque opaque ; Découvrir couché en deux colonnes ; barre de chargement sous
l'encoche ; reprise du profil, ruban d'épisode, « Serveur par défaut » remis en
boîte ; sortie sur « Contenu retiré » ; lien de mot de passe incomplet signalé.

**Poids** : le service worker téléchargeait 4,8 Mo à chaque version chez chaque
visiteur, dont 3,1 Mo de vidéos des nouveautés. Elles ne partent plus d'avance.

## 2026-12-22 — Deuxième passe, lot A : l'encoche

**Le trou dans les tests.** Luc ouvre le site depuis l'écran d'accueil : la barre
du haut fait alors 103 à 115 px. Tous les bancs simulaient 0 px d'encoche. Puces
des réglages, recherche, jours du programme, avatar du profil, bouton de la
bannière : sous la barre depuis des semaines, bancs au vert.

- Une seule hauteur, `--as-nav-h` ; la page descend d'elle-même, `as-bleed` pour
  les images qui montent jusqu'en haut. `check-mobile.mjs` refuse les px en dur.
- Accueil : la vitrine commençait sous la barre, d'où une bande noire en haut.
- La croix de la fiche disparaît sur téléphone (demande de Luc).
- Un dégradé derrière la barre : l'heure de l'iPhone, toujours blanche, était
  illisible sur une bannière claire.
- Téléphone couché : la page se range entre les deux zones sûres.
- `mobile-boites.mjs` voit ce que l'audit ne voyait pas. Vérifié sur l'ancienne
  version : il y retrouve les défauts signalés par Luc.

## 2026-12-22 — Lot 7 : poids, fluidité, tablette

**Mesuré** (`mobile-budget.mjs`, processeur ×4) : 16,8 ms par image au 95e
centile, appui sous 35 ms, aucun flou recalculé en direct. Les images ne dépassent
pas ce que l'écran affiche ; le poids restant est du code, dont le lecteur
préchargé exprès sur la fiche.

**Corrigé**
- Catalogues : cartes de largeur fixe, coupées à droite sur iPhone Pro Max et
  entourées de vide sur tablette.
- iPad couché (et fenêtre PC de 1024 à 1279 px) : les affiches de l'accueil
  recouvraient « Plus d'infos ». Deux affiches au lieu de cinq.
- iPad en hauteur : le pseudo du profil passait sous la barre du site.
- Programme : vignettes de 50 px servies en 460 px (PC compris).
- « Économie de données » n'empêchait pas la fiche de précharger le lecteur.

## 2026-12-22 — Lot 6 : réglages, pages restantes, synchronisation

**Fait :** lecteur par défaut et couleur en panneau, curseurs sur toute la largeur,
boutons de 44 px, champs de 16 px ; raccourcis clavier en liste ; contact, contenu
retiré, hors ligne (« Réessayer », et rechargement seul au retour du réseau) ;
date et fiche d'un compte en panneau dans l'admin. Banc : `mobile-reglages.mjs`.
La synchronisation est dans `comptes.md`.

**Bugs trouvés**
- **Réglages entre 768 et 1279 px (tablette, petite fenêtre PC) : le sommaire de
  gauche était posé sur le texte.** La barre horizontale le remplace sous 1280 px.
- L'éditeur de raccourcis était illisible sur téléphone : quarante touches de 8 px.
- Interrupteurs éteints sans fond au doigt.

**Plantage de la fiche sur iPhone (bd1d4673), vu dans Safari iOS :** un essai de
chaque version au simulateur. L'ancienne ne répond plus au premier défilement ;
la nouvelle descend et remonte, mémoire stable (~295 Mo).

## 2026-12-22 — Lot 5 : profil et studio

**Fait :** glisser entre les onglets du profil ; badges, jour du calendrier et
réglages d'un bloc en panneau ; case de musique qui s'ouvre d'un appui ; studio
utilisable au doigt (menu extensible, clavier, listes en panneau, cadrage par
pincement). Banc : `tools/browser-check/mobile-profil.mjs`.

**Bugs trouvés**
- Le pseudo et l'avatar passaient sous la barre du site quand la bannière est un
  bandeau.
- **Studio sur tablette en hauteur : le menu recouvrait le profil ; téléphone
  couché : la barre des menus n'avait plus de hauteur**, on ne pouvait plus en
  changer. `sceneGeometry` empile désormais tout écran en hauteur sous 1024 px, et
  prend la colonne du bureau en largeur.
- Studio sur téléphone : le cadrage de l'avatar et les places des badges
  mangeaient la liste à choisir.
- Curseurs (`.as-range`) : au doigt, le bouton tombait 8 px sous son rail, à cause
  de la hauteur minimale de 32 px ajoutée plus tôt.
- Les croix visibles au survol seulement (avatars importés) ne l'étaient jamais.

**Leçon :** un écouteur « appui ailleurs » sur `window` ferme aussi quand on
touche l'intérieur d'un panneau, qui est porté par `body` : le couper au doigt.

## 2026-12-22 — Lot 4 : navigation et listes

**Fait :** filtres de recherche en panneau, avec les filtres actifs retirables sous
le champ ; réglages et « Pour toi » de Découvrir ; programme à jours collés sous la
barre et glissables ; suppression dans l'historique ; Ma liste entière (statut,
listes, trier et filtrer, gestionnaire, couleur, tirage). Banc :
`tools/browser-check/mobile-listes.mjs`.

**Bugs trouvés**
- Découvrir : « Info » et « Regarder » étaient sous la barre d'onglets. La page
  prenait tout l'écran sans la compter.
- **Le bandeau « AniList en panne » couvrait la barre d'onglets et le bas des
  panneaux**, sans jamais partir. Il se pose au-dessus de la barre, passe derrière
  un panneau ouvert et se chasse d'un glissement.
- Historique : la croix n'apparaissait qu'au survol, donc jamais au doigt.
- Recherche : le filtre d'année s'arrêtait à 2024 (PC compris).

**Leçons**
- `overflow-x: hidden` sur `<body>` empêche tout `position: sticky` : `clip` sur la
  page concernée (`body:has(.as-sched-bar)`).
- Captures du simulateur iOS : 120 px vides sous un panneau. C'est la zone que la
  barre de Safari recouvre, pas un défaut.
- Un banc doit imposer l'état d'AniList (`anilist-health`), sinon son bandeau
  avale des appuis selon l'heure.

## 2026-12-22 — Lot 3 : le lecteur

**Fait :** gestes du lecteur (table dans `docs/mobile/GESTES.md`), plein écran en
tournant le téléphone, menus de Vidstack, sous-titres, saisons, emojis, menu d'un
membre et chat plein écran en panneau du bas ; serveurs, langues et barre des
épisodes à 44 px. Banc : `tools/browser-check/mobile-lecteur.mjs` (vraie page,
vidéo de mire, salon simulé).

**Bugs trouvés**
- **Le menu Paramètres du téléphone ne montrait que « Vitesse »** : lumières, sauts
  d'opening, sous-titres, téléchargement et capture n'y étaient jamais ajoutés. Le test de
  visibilité lisait `offsetParent`, toujours nul pour un élément `fixed`.
- Un double appui sautait ET changeait de plein écran (gestes de Vidstack + dblclick).
- Chat plein écran : il ne s'ouvrait qu'au survol, donc jamais proprement au doigt.
- `handleClose` de la page de lecture laissait `overflow: auto` en dur sur `<body>`.
- Gros bouton de démarrage posé sur les deux petits.

**Leçons**
- Sans carte graphique, les lumières d'ambiance retardent chaque appui de 800 ms :
  le banc les éteint, sinon un geste juste passe pour un bug.
- Un menu dans une couche `isolate` sans position passe sous la barre du bas quel
  que soit son `z-index` (tablette) : `data-menu-up` hisse ses parents.
- Le clic dans un `Sheet` remonte l'arbre **React**, pas le DOM : `closest()` ne
  voit pas le parent qui l'a ouvert, il faut `stopPropagation`.
- Une ligne de menu qui ouvre un panneau : l'action de la ligne, puis la fermeture
  du menu, puis le panneau. Fermer d'abord démonte la ligne avant son `onClick` ;
  ouvrir d'abord donne au panneau l'Échap destiné au menu.

## 2026-12-22 — La fiche plantait sur iPhone en descendant

**Signalé par Luc :** on ouvre la fiche, on descend, rien ne charge, la page se ferme.

**Trouvé :** `TrailerTile` (17/12) devait ne jamais précharger au doigt. Son état
`touch` partait de `false` et l'effet de préchargement passait avant la réponse : le
lecteur YouTube se montait sur chaque fiche. Son iframe, agrandi ×200, mesurait
71 600 × 40 275 px. L'aperçu par appui long avait le même iframe.

**Fait :** rien ne se monte avant un vrai appui (un doigt posé en défilant ne compte
plus) ; au doigt, l'iframe fait la largeur du cadre et trois fois sa hauteur. PC
inchangé. Scénario `bandeAnnonce` dans `mobile-fiche.mjs`.

**Pas prouvé :** le plantage lui-même n'a été reproduit ni dans Chrome ni dans
WebKitGTK. Seul un iPhone (ou le simulateur, branche `ios-essai`) le confirmera.

## 2026-12-22 — Lot 2 : la fiche anime

**Fait :** barre d'onglets collante, glisser entre onglets, tirer pour fermer,
graphe cadré sur l'anime ouvert (filtres en panneau, élan, double appui), OP/ED et
saisons en panneau, notes et images en plein écran avec pincement, appui sur le
logo pour le suivant comme sur PC. Banc : `tools/browser-check/mobile-fiche.mjs`.

**Bugs trouvés**
- **Graphe sans affiches sur téléphone** quand la fiche était ouverte directement :
  `coversOk` manquait aux dépendances du plateau mémorisé. Avec un cadrage trop
  petit pour être lu, c'est l'explication probable du « graphe absent » de Luc.
- **Défaut du lot 1 :** fermer un panneau par le geste retour remontait la fiche en
  haut. Pour un événement émis sur `window`, les écouteurs partent dans l'ordre
  d'inscription, `capture` ou non : Next passait avant nous. Le banc vérifie
  maintenant que Next ne voit pas ce retour.
- `position: sticky` ne prenait pas : `<body>` défilait à cause de son
  `overflow-x: hidden`, et `handleClose` lui posait `overflow: auto` en dur.
- iPad vertical : colonne Détails écrasée à quelques pixels. iPad couché :
  recherche par-dessus les liens du menu. Les deux existaient avant ; une fenêtre
  PC de ces largeurs change donc aussi.

**Leçons**
- Tailwind 3.3 n'a pas les opacités `/15`, `/45`, `/55`, et `action` (variable CSS)
  n'en accepte aucune : la classe ne peint rien, sans erreur. Écrire `/[0.15]`,
  ou `color-mix`. `BannerStudio` en contient beaucoup : à voir au lot 5.

## 2026-12-22 — Lot 1 : kit, panneaux du bas, geste retour

**Demande de Luc :** refonte complète téléphone + tablette. Toute pop-up monte du
bas, gestes d'une vraie app, rendu identique au PC, et surtout ne rien casser.

**Décisions**
- Le balayage depuis le bord appartient à Safari. On ne le réécrit pas : chaque
  couche a son entrée d'historique (`lib/mobile/backStack.ts`).
- Ressort maison en Web Animations plutôt qu'une dépendance : il tourne sur le
  compositeur et repart avec la vitesse du doigt. `linear()` ne sait pas le faire.
- `useTouchUI` (interaction) est distinct de `useIsMobile` (mise en page), pour
  l'iPad couché.
- Le PC garde son JSX d'origine dans chaque fenêtre migrée. Vérifié au pixel :
  seuls écarts, le numéro d'invité tiré au hasard et une vidéo en lecture.

**Leçons**
- `Sheet` monte son contenu un rendu après `open` : un effet sur `[open]` qui lit
  `ref.current` y trouve `null` (cartes de langue invisibles, vu avant livraison).
- Une sortie sur ressort finit bien après avoir quitté l'écran. `until` la coupe
  là, sinon le démontage attend pour rien.
- Mesurer avec trois Chrome en parallèle fait croire à des blocages de plusieurs
  secondes. Seul : 0,7 s. Toujours refaire seul avant de conclure.
- AniList (30 requêtes par minute) fait passer les fiches locales en 404 pendant
  45 s : une panne du banc, pas du site.
- `next-pwa` lit `/` à l'installation du service worker. Changer de page à ce
  moment donne un « Failed to fetch » sans conséquence.

**Vu, pas corrigé :** sur PC, le badge « Read to the end » peut tomber à
l'ouverture du changelog, avant l'arrivée du texte (panneau encore court).
