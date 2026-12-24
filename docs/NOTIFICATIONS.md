# Notifications

Une notification = un fait nouveau, sur un animé qui concerne la personne, avec quelque chose à
faire. État : **socle et cloche faits** ; l'envoi automatique, site fermé, est le lot suivant.

## Ce qui prévient

Règles pures dans [regles.ts](../lib/notifications/regles.ts), testées par
`tools/checks/check-notifs.ts` ; l'envoi automatique reprendra le même module. Réglages :
[notifPrefs.ts](../lib/prefs/notifPrefs.ts).

| Alerte | D'office |
| --- | --- |
| Nouvel épisode d'une série regardée depuis moins d'un mois (1 sem., 2 sem., 1 mois, 3 mois, toujours) | oui |
| Suite **sortie** d'un animé terminé, depuis moins de 60 jours | oui |
| Un animé « À voir » commence | oui |
| Saison complète, il reste des épisodes | oui |
| Demande d'ami reçue ou acceptée | oui |
| Suite annoncée, ancienne suite, « À reprendre » | non |

« Regardée » = la date du dernier épisode vu, pas celle d'un import ou d'une synchro.

## La cloche

- **La boîte** ([boite.ts](../lib/notifications/boite.ts)) vit sur l'appareil ; avec un compte, elle est
  recopiée dans la table `boite` ([lib/db/boite.ts](../lib/db/boite.ts)). Lu ou enlevé ici = pareil partout.
- **Lecture** jointe à `GET /api/v2/account/sync` : seulement ce qui a bougé. **Écriture** groupée. Aucun
  appel de plus par page ; plafond mesuré dans `tools/turso/query-cost.mjs`.
- 60 jours et 200 lignes par compte. Une clé enlevée ne revient jamais d'elle-même.
- **Un navigateur ne range que ses propres sorties** : ni ami, ni lien. Un ami est rangé par son
  identifiant interne, son nom relu dans la base des comptes à l'affichage.
- La carte **Bienvenue** (le « 1 » de la première visite) appartient à l'appareil, jamais au compte.
- `/en/notifications` : tout, par famille, et l'historique avec « Remettre ».
- **Toute clé `aniscroll:ici:*` reste sur l'appareil** : la synchro du compte l'ignore.
- L'appui sur une alerte : le service worker note l'adresse (`aniscroll-appui`), la page la lit à son
  réveil. iOS peut geler l'app avant que le message n'arrive.
- Remplir la cloche du seul compte inscrit : `tools/notifs/remplis.ts cloche`, ou `alertes 5`.

## Reste à faire (envoi automatique)

Épisode réellement disponible dans la langue choisie, heures calmes 23 h – 8 h, 5 alertes par jour au
plus, résumé du soir, réglage par animé, invitations d'amis, VF, reports.

## Le chemin d'un push

1. [PanneauPush](../components/notifications/PanneauPush.tsx) (réglages) : l'appui sur « Activer »
   demande l'autorisation, puis [push.ts](../lib/notifications/push.ts) abonne l'appareil.
2. [/api/v2/account/push](../pages/api/v2/account/push.ts) range l'abonnement dans la base
   `aniscroll-notifs` ([turso-notifs.ts](../lib/db/turso-notifs.ts)).
3. [envoi.ts](../lib/notifications/envoi.ts) chiffre et envoie (`web-push`).
4. [sw/index.js](../sw/index.js) affiche l'alerte, même site fermé, et ouvre la bonne page.
   Site ouvert sous les yeux : [PushRuntime](../components/notifications/PushRuntime.tsx) montre la
   carte à la place (sauf Safari, qui exige une alerte pour chaque push).

Les textes sont tous dans [textes.ts](../lib/notifications/textes.ts), les types dans
[types.ts](../lib/notifications/types.ts), la carte dans
[CarteNotif](../components/notifications/CarteNotif.tsx), et la même en image pour Android et
Windows dans [image.ts](../lib/notifications/image.ts). Toutes les formes : `/en/lab/notifs`.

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
| Icône de l'alerte | celle de l'app | `/notifs/badge.png`, blanche sur transparent | affiche |

## Vérifier

`tools/browser-check/notifs.mjs` contre un serveur local et des bases `file:` : droits entre deux
comptes, vrai abonnement et vrai push par Google, site ouvert, déconnexion, guides, cartes.
`tools/browser-check/boite.mjs` : la cloche (appuis, gestes, deux
appareils, accueil, badges, droits). Redessiner l'image de l'essai : `tools/notifs/dessine.ts`.
