# Notifications

Une notification = un fait nouveau, sur un animé qui concerne la personne, avec quelque chose à
faire. État : **socle, cloche, rappels et envoi automatique faits**.

## Ce qui prévient

Règles pures dans [regles.ts](../lib/notifications/regles.ts), testées par
`tools/checks/check-notifs.ts` ; l'envoi automatique applique le même module. Réglages :
[notifPrefs.ts](../lib/prefs/notifPrefs.ts).

| Alerte | D'office |
| --- | --- |
| Nouvel épisode d'une série regardée depuis moins de 30 jours (de 1 à 365, ou toujours) | oui |
| Suite **sortie** d'un animé terminé, depuis moins de 60 jours | oui |
| Un animé « À voir » commence | oui |
| Saison complète, il reste des épisodes | oui |
| Demande d'ami reçue ou acceptée | oui |
| Suite annoncée, ancienne suite, « À reprendre » | non |

« Regardée » = la date du dernier épisode vu, pas celle d'un import ou d'une synchro.

## La cloche

- **Un seul menu** ([Cloche.tsx](../components/notifications/Cloche.tsx)) : « Filtrer » et « Tout
  effacer », rien d'autre. Au doigt, il prend la place du menu du profil (`ouvreCloche`).
- **Filtrer** (Épisodes, Suites, À voir, Amis, À reprendre) s'applique aussi à « Tout
  effacer », qui n'efface alors que ce qui est affiché (`FILTRES`, types.ts).
- **Une carte = une chose.** Un animé n'a qu'une carte, la plus récente (`doublons`, dans regles.ts) ; les
  autres disparaissent. Le retard se lit sur le bouton : « Reprendre à l'épisode 1158 ».
- **Les boutons font ce qu'ils disent** ([BoutonsNotif](../components/notifications/BoutonsNotif.tsx)) :
  accepter, refuser et ajouter à sa liste se font dans la carte. Le reste de la carte ouvre l'animé ou le profil.
- **Sur une carte d’essai (clé `test:`), ils ne font rien pour de vrai** : elle peut montrer un vrai ami (`UN_AMI`).
- La carte d'un ami a **la bannière de son profil** (`parure`, lib/db/boite.ts), sauf profil privé ou réservé aux amis.
- **La boîte** ([boite.ts](../lib/notifications/boite.ts)) vit sur l'appareil ; avec un compte, elle est
  recopiée dans la table `boite` ([lib/db/boite.ts](../lib/db/boite.ts)). Lu ou enlevé ici = pareil partout.
- **Lecture** jointe à `GET /api/v2/account/sync` : seulement ce qui a bougé. **Écriture** groupée. Aucun
  appel de plus par page ; plafond mesuré dans `tools/turso/query-cost.mjs`.
- 60 jours et 200 lignes par compte. Une clé enlevée ne revient jamais d'elle-même.
- **Supprimée = supprimée**, sur tous les appareils, sans historique (25/12/2026). La base garde la clé
  (`retire`) pour qu'elle ne revienne pas. « Annuler » est dans la notice du site (`notify`), 5 s.
- **Un navigateur ne range que ses propres sorties** : ni ami, ni lien. Un ami est rangé par son
  identifiant interne, son nom relu dans la base des comptes à l'affichage.
- La carte **Bienvenue** (le « 1 » de la première visite) appartient à l'appareil, jamais au compte.
- **Toute clé `aniscroll:ici:*` reste sur l'appareil** : la synchro du compte l'ignore.
- Remplir la cloche du seul compte inscrit : `tools/notifs/remplis.ts cloche`, `alertes 8` ou `images`.

## Le panneau de droite (PC)

- [panneau.ts](../lib/notifications/panneau.ts) tient l'état et pose `data-dock` sur `<html>` ;
  [PanneauPC](../components/notifications/PanneauPC.tsx) vit dans `_app` et survit aux pages.
- **Il est toujours monté, dessiné hors de l'écran** : le clic ne fait que le glisser
  (`data-panneau-la`), la page se remet en forme deux images plus tard. Ouvert = `[data-ouvert]`.
- **`--as-dock` n'est jamais hérité** : posé sur `<html>`, il recalculait 15 000 éléments sur One Piece
  (0,7 s, et à chaque image de la poignée). Il n'est posé que sur la liste `LISENT` et sur tout
  élément qui le lit dans son `style`. Même raison : aucun `html[data-dock…] … > *` ni balise nue.
- La page se remet **vraiment** en forme : `body` prend une marge. Fermé, aucune règle ne s'applique.
- **Tout nouvel élément fixe calé à droite, ou large de tout l'écran, doit suivre `--as-dock`** : la liste
  est dans `styles/globals.css` et dans `LISENT`, ou `right: var(--as-dock, 0px)` dans son `style`. En JS : `largeurPage()`.
- `lg:` et `xl:` regardent la fenêtre, pas la place restante : `data-dock-moyen` (moins de 1280 px) et
  `data-dock-serre` (moins de 1180 px) font le relais.
- Sous 1280 px de fenêtre il passe par-dessus la page ; plein écran et studio l'effacent.
- **Pas de bande-annonce ni de carte qui se déplie** (essayé, retiré le 25/12/2026) : cliquer la carte
  ouvre la page.
- **L'ouverture doit se voir** : 0,44 s, courbe douce, les cartes arrivent l'une après l'autre. La barre du
  haut et la croix de la fiche glissent avec la page (`GLISSENT`, panneau.ts).
- **La recherche** se resserre puis devient une loupe quand la barre est étroite (`as-nav`, globals.css).

- **Les réglages s'ouvrent dans ce même panneau** ([lienReglages.ts](../lib/notifications/lienReglages.ts)), un seul
  contenu à la fois. `/settings` reste pour le téléphone et les liens directs, avec le même composant
  ([Reglages](../components/settings/Reglages.tsx)).
- **La molette n'y fait jamais défiler la page**, même quand la liste tient sans barre.

- **Plein écran** ([plein.ts](../lib/notifications/plein.ts)) : le contenu bouge **avec** le panneau, sur la même courbe ;
  la dernière image est déjà le panneau posé, donc ni saut ni fondu (25/12/2026, Luc). Cartes ×1,5 (`GROSSI`, la
  même valeur que le `zoom` de globals.css), **deux par ligne au plus**.

## Toute notification part aussi aux appareils

- **Un seul chemin : `alerte()`** ([alerte.ts](../lib/notifications/alerte.ts)). Ne jamais appeler `pousseA` pour une
  notification rangée dans la boîte. `boite.pousse_le` est pris d'abord : jamais deux alertes pour la même.
- Pas d'alerte : déjà lue, enlevée, genre éteint, vieille de 36 h, ou appareil qui vient de la montrer (`sauf`).
  Plus de 3 à la fois : une seule alerte les groupe.
- **Site ouvert** : la page range la sortie, l'API alerte les autres appareils. **Amis et essais** : aussitôt.
- **Site fermé** : la page dépose un résumé de la liste ([suivi.ts](../lib/db/suivi.ts) : statut, vus, date, réglages ;
  ni nom, ni titre), si un appareil du compte reçoit des alertes. La tâche `rappels.yml` lui applique les règles de
  la cloche ([envoiSuivis.ts](../lib/notifications/envoiSuivis.ts)). AniList muet : on attend le passage suivant.
- Premier résumé : tout ce que la cloche contient est « déjà dit ». D'où l'ordre, dans la page : la boîte, puis le résumé.
- Tests : `tools/checks/check-alertes.ts`, et `SEUL=alertes` dans `boite.mjs`.

## L'appui sur une alerte

- **Il ouvre la cloche sur cette carte**, éclairée un instant, par-dessus la page en cours (`ouvreSur`,
  [cloche.ts](../lib/notifications/cloche.ts)). Seul le **bouton** de l'alerte mène à l'épisode, sur Android et PC ;
  l'iPhone n'en a pas.
- **`Charge.lien` est l'adresse de la cloche**, `page` celle de l'épisode. Ne pas les inverser : un ancien service
  worker, encore sur un appareil, ne lit que `lien`. Il est mis à jour au retour dans l'app, une fois par heure au plus.
- Traité dès l'hydratation ([appui.ts](../lib/notifications/appui.ts), pas dans `PushRuntime`). L'alerte apporte sa carte.
- Trois chemins, car iOS gèle l'app : le message du service worker, sa note (`aniscroll-appui`), l'adresse `/en?notif=<clé>`.
  Le même appui dit deux fois ne compte qu'une fois.

### L'iPhone ne dit pas toujours qu'on a touché l'alerte

App en sommeil, iOS la remet à l'écran **sans prévenir le service worker**
([WebKit 268797](https://bugs.webkit.org/show_bug.cgi?id=268797), ouvert depuis 2024). Aucun des trois chemins ne part.
Deux moyens s'y ajoutent, sur iPhone et iPad seulement :

| Moyen | Où |
| --- | --- |
| **iOS ouvre l'adresse lui-même** (« Declarative Web Push », iOS 18.4) : `web_push: 8030`, `mutable`, `navigate` complète ; notre contenu est dans `data` | `corpsDe`, [envoi.ts](../lib/notifications/envoi.ts) |
| **L'alerte qui manque** : le service worker note ce qu'il affiche (`/__affichees`) ; au retour, s'il en manque **une**, c'est elle | [arbitre.ts](../lib/notifications/arbitre.ts) |

**Un seul arbitre, `cherche`.** iOS peut retirer l'alerte touchée avec des secondes de retard, ou livrer un appui à la
réouverture suivante (sa file d'attente : `WebPushDaemon.mm`). Chaque chemin ouvrait le menu de son côté, et l'app
montrait la notification **d'avant**. Règles, à garder ensemble :

- Un signal (adresse, note, message) qui vise une alerte **encore suivie** est le bon.
- Sinon il est en retard : l'alerte qui vient de partir passe devant. Rien ne manque : il vaut, sauf s'il a déjà servi.
- On regarde 8 s après le retour, et la liste est remise à jour en quittant l'app (sauf si iOS l'a gelée en plein compte : la réponse, arrivée au retour, effacerait l'alerte qu'on vient de toucher). Toucher la page arrête la recherche.
- C'est la **page** qui oublie une alerte suivie, jamais le service worker : l'arbitre a besoin de savoir qu'elle l'était.
- iOS ne distingue pas une alerte touchée d'une alerte balayée. Une seule balayée puis l'app ouverte : le menu s'ouvre
  aussi. Plusieurs parties d'un coup : rien ne s'ouvre.
- App ouverte de zéro sans adresse : on ne devine rien.
- Android et PC n'y passent pas : leur signal est fiable.
- **Menu gris dès la première image** quand l'app s'ouvre par une alerte : `PREMIERE_IMAGE`
  ([Attente](../components/notifications/Attente.tsx)), posé par `_document`, enlevé par `BarreOnglets`.
- Tests : `SEUL=retard` dans `boite.mjs`.
- **Avec le format d'Apple, `event.data` est vide** : tout est dans `event.notification`. Un service worker d'avant le
  25/12/2026 afficherait une alerte sans texte. Il ne part donc qu'aux appareils vus depuis `APPLE_DEPUIS`
  ([types.ts](../lib/notifications/types.ts)) ; l'app se redéclare à sa première ouverture.
- **Diagnostic** : Réglages, Notifications, « Copier le diagnostic » (iPhone seulement,
  [diagnostic.ts](../lib/notifications/diagnostic.ts)). Les derniers appuis vus par la page et par le service worker.
  Rien n'est envoyé.
- La carte n'est pas encore là : on l'attend, et on relit le compte. Remplacée par une plus récente : on montre celle-ci.
- Tests : `tools/checks/check-sw.mjs`, et `SEUL=vise` dans `boite.mjs`.

## L'ouverture du menu

- **Déjà rempli à la première image** (25/12/2026, Luc : « une boîte noire complètement vide »). Aucune carte invisible au
  départ, aucun délai entre elles : elles glissent, c'est tout.
- Téléphone : dessiné d'avance et caché (`garde` de `Sheet`, `.as-sheet-garde`). « Ouvert » = `.as-sheet-root[data-open]`.
- Le premier écran d'abord, le reste par 8 après l'arrivée (`useCombien`). Rien ne travaille pendant `OUVRE_MS`,
  « lues » compris. Une carte ne se redessine que si elle change (`Rangee`).
- Test : `SEUL=vitesse` dans `boite.mjs`, 40 notifications, téléphone 4 fois plus lent.

## « Ajouter un rappel »

- Vaut pour **l'épisode affiché**, puis s'éteint. Part même si « Nouveaux épisodes » est coupé, et pour le
  dernier épisode d'une saison.
- **Une seule notification** : rappel et alerte calculée portent la même clé, `episode:<animé>:<épisode>`.
- **Site ouvert** : la cloche se recalcule à l'heure de sortie (`reveille`, useNotifications.ts), avec l'animation.
- **Site fermé** : table `rappels`, tâche [rappels.yml](../.github/workflows/rappels.yml) lancée toutes les
  10 min par l'horloger. Elle **relit l'heure chez AniList** avant d'envoyer : repoussé, le rappel attend.
- L'appareil qui a déjà montré la carte n'est pas alerté (`dits`), les autres si.
- Sans compte, le rappel reste dans la cloche de l'appareil. Test : `tools/checks/check-rappels.ts`.

## L'arrivée et les essais

- **Pas de pop-up** (25/12/2026, Luc). Quand le nombre augmente, la cloche se balance et sa pastille rebondit
  ([useSonne.ts](../lib/notifications/useSonne.ts)) ; au doigt, la pastille de l'onglet Profil.
- **Un essai a l'air d'une vraie** : ni étiquette, ni barre à gauche. Seule la clé `test:` le trahit, pour « Effacer ».
- **« Envoyer une vraie alerte »** : l'API rend la notification et la page la range tout de suite (`essaieAlerte`).
  Une alerte reçue pendant que la page dormait est gardée par le service worker (`/__recues`) et lue au réveil :
  l'iPhone gèle la page, le message ne lui parvenait jamais.
- Réglages → Notifications → « Tester » : genre, une ou trois, remplir, effacer. Sans compte ni alerte allumée. Une ou
  trois partent aussi aux appareils allumés, celui-ci compris.
- **Images** : AniList en direct (wsrv.nl le refuse, jusqu'à 8 s perdues par image), affiche moyenne de 40 Ko.

## La fenêtre « Activer »

- **PC : une seule fois par compte et par appareil**, à la première ouverture des notifications
  (`pc:<uid>` dans `aniscroll:ici:proposee`), page floutée. Ensuite, tout est dans les réglages.
- **Téléphone** : dès qu'un compte se connecte, ou lie AniList.
- La question du navigateur part du clic, jamais avant : sans geste, Chrome la réduit à une pastille.
- **Mes appareils** : 12 au plus, chacun son nom (`surnom`) et son interrupteur.
- Un appareil **déconnecté de force** (Réglages → Compte) ne reçoit plus rien : `sessions.push_id` relie
  la connexion à son abonnement ([lib/auth/sessions.ts](../lib/auth/sessions.ts)).

## Reste à faire

Épisode réellement disponible dans la langue choisie, heures calmes 23 h – 8 h, 5 alertes par jour au
plus, résumé du soir, réglage par animé, invitations d'amis, VF, reports.

## Le chemin d'un push

1. [PanneauPush](../components/notifications/PanneauPush.tsx) (réglages) : l'appui sur « Activer »
   demande l'autorisation, puis [push.ts](../lib/notifications/push.ts) abonne l'appareil. Bloqué sur PC :
   une consigne, et tout s'allume dès l'autorisation ([useActivation](../lib/notifications/useActivation.ts)).
2. [/api/v2/account/push](../pages/api/v2/account/push.ts) range l'abonnement dans la base
   `aniscroll-notifs` ([turso-notifs.ts](../lib/db/turso-notifs.ts)).
3. [envoi.ts](../lib/notifications/envoi.ts) chiffre et envoie (`web-push`).
4. [sw/index.js](../sw/index.js) affiche l'alerte, même site fermé, et ouvre la bonne page.
   Site ouvert sous les yeux : [PushRuntime](../components/notifications/PushRuntime.tsx) montre la
   carte à la place (sauf Safari, qui exige une alerte pour chaque push).

Les textes sont tous dans [textes.ts](../lib/notifications/textes.ts), les types dans
[types.ts](../lib/notifications/types.ts), la carte dans
[CarteNotif](../components/notifications/CarteNotif.tsx). Pour Android et Windows,
[image.ts](../lib/notifications/image.ts) la dessine, affiche à droite. Toutes les formes : `/en/lab/notifs`.

## Réglages du serveur

| Variable | Rôle |
| --- | --- |
| `TURSO_NOTIFS_URL`, `TURSO_NOTIFS_TOKEN` | la base ; absentes, le panneau dit « pas encore disponibles » |
| `NEXT_PUBLIC_VAPID_KEY` | clé publique, lue **à la compilation** |
| `VAPID_PRIVATE_KEY` | clé privée ; **la changer désabonne tout le monde** |

Les quatre sont sur le projet Vercel **dev** (Production) et dans les secrets GitHub depuis le
24/12/2026. **La prod n'en a aucune** : y passer = les ajouter au projet prod, avec les mêmes clés.
Les tables se créent seules au premier appel.

## Règles à ne pas casser

- **La base des comptes n'est jamais lue par la tâche GitHub.** `aniscroll-notifs` ne contient ni
  nom, ni e-mail. Les journaux GitHub sont publics : des nombres seulement.
- **L'adresse d'envoi d'un appareil ne sort pas du serveur** : elle suffit à lui écrire.
- **Seuls les services des navigateurs** sont acceptés comme adresse (`adresseValable`), sinon le
  serveur deviendrait un relais.
- **Un appareil retiré depuis un autre** garde une ligne sans adresse (`actif = -1`), pour ne pas se
  réinscrire tout seul à sa prochaine ouverture.
- **Se déconnecter coupe l'abonnement** ; le même compte qui revient le rallume, un autre non.
- `customWorkerDir: "sw"`, jamais `worker/` : ce dossier est le proxy vidéo.

## Ce que chaque système permet

| | iPhone, iPad | Android | PC |
| --- | --- | --- | --- |
| Où | app de l'écran d'accueil, iOS 16.4+ | Chrome ou app installée | navigateur ouvert, même réduit |
| Image, boutons | non | oui | Chrome et Edge |
| Ligne « from … » | imposée, avec le nom donné à l'icône | non | non |
| Icône de l'alerte | celle de l'app | `/notifs/badge.png`, blanche sur transparent | affiche |

## Vérifier

`tools/browser-check/notifs.mjs` contre un serveur local et des bases `file:` : droits entre deux
comptes, vrai abonnement et vrai push par Google, site ouvert, déconnexion, guides, cartes.
`tools/browser-check/boite.mjs` : la cloche (appuis, gestes, deux
appareils, accueil, badges, droits, amis, activation, `SEUL=panneau`). La clé `NEXT_PUBLIC_VAPID_KEY` doit être là
**à la compilation**. Redessiner les images d'essai : `tools/notifs/dessine.ts`.

## Animations coupées sur l'appareil

Le panneau, les cartes et la feuille mobile des notifications s'animent **toujours**, même si l'appareil demande
`prefers-reduced-motion: reduce` (choix de Luc, 25/12/2026 : KDE réglé sur « sans animation »). Le reste du site
suit le réglage. `boite.mjs` tourne donc en `reduce` ; `REDUIT=0` pour l'autre cas.
