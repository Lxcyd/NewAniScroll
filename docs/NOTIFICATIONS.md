# Notifications

Une notification = un fait nouveau, sur un animé qui concerne la personne, avec quelque chose à
faire. Le reste va dans la cloche ou n'existe pas. État : **lot 1 (socle) fait** ; l'envoi
automatique arrive au lot 2.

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
Redessiner l'image de l'essai : `tools/notifs/dessine.ts`.
