# DEVLOG — Comptes, identite & sauvegarde des donnees

Les comptes AniScroll : identite invitee, compte propre, lien AniList, et la
sauvegarde serveur des donnees du visiteur. Couvre `lib/auth/*`,
`lib/db/turso-users.ts`, `lib/prefs/guestIdentity.ts`, `lib/list/cloudSync.ts`,
`pages/api/v2/account/*`, `components/auth/*` et l'onglet Users de l'admin.

Le plus recent en premier. L'index general est dans `README.md`.

## 2026-12-31 (2) — Moins de CPU par visite : session et synchro

- **Session** : next-auth previent tous les onglets a chaque page ouverte, et chacun relancait `/api/auth/session`.
  `lib/auth/sessionOnglets.ts` ne laisse passer ce signal que si l'empreinte de la session a change. Connexion,
  deconnexion et compte modifie se voient toujours partout (`check-onglets.ts`, `tools/browser-check/onglets.mjs`).
- **Synchro** : une categorie identique a la derniere copie acceptee ne repart plus (`ENVOYE_KEY`), sauf `badges`. Une page
  fermee avant la reponse ne fait plus tout renvoyer par la suivante. 30 s entre deux envois, sauf en quittant ou en cachant
  la page. Contrepartie : un autre appareil peut voir un changement 30 s plus tard.
- `siDeconnecte` : une demande par navigateur ouvert, plus une par page. Gouts des amis : plus demandes sans compte.
- **Laisse** : le demarrage a froid du profil. Son poids est next-auth et des blocs visibles d'emblee.

## 2026-12-31 — Audit de securite des routes publiques

`check-securite.ts` : 26 cas, 22 echouaient avant.

- **Resume injecte en HTML** sur la page de lecture : `stripHtml` y recreait des balises. Du texte maintenant.
- **`/source`** : un en-tete `x-warmer` supprimait le limiteur ; un lecteur invente creait des cles Redis. Tout est valide
  avant Redis (`lib/http/entrees.ts`).
- **`/availability`** : n'importe qui declarait des lecteurs absents pour tous. Lecteurs du registre, 60 envois par 10 min.
  Limite, pas supprime : l'empecher vraiment demanderait de tout reverifier au serveur.
- **Connexion** : 60 essais par adresse et par quart d'heure ; meme duree avec ou sans compte (`HASH_FACTICE`).
- `/episode` : `refresh` effacait la copie de tout le monde. Parti. Le cache passe avant le limiteur.
- Langue, page et volume bornes sur traduction, Wallhaven et recherche. Plus de message d'erreur interne au visiteur.
- **Ecarte** : l'alerte critique de Next (optimiseur d'images) ne nous touche pas, `unoptimized` le ferme (404 en ligne).
  `sharp` 0.32 a des alertes SVG et HEIF : le Worker d'import n'accepte aucun des deux.

## 2026-12-30 (2) — Une demande d'ami envoyée depuis la prod ne sonnait jamais

- **Cause** : la carte est déposée par le serveur de celui qui demande, et la prod n'a pas la base des notifications.
  La demande s'enregistrait (base des comptes, commune), la cloche restait vide. Une panne faisait pareil.
- `rattrapeDemandes` (lib/auth/friends.ts), à chaque lecture de la cloche : `friends` fait foi. Demande sans carte = une
  carte et son alerte ; carte sans demande = enlevée ; carte enlevée à la main = ne revient pas.
- **Reste muet** : « a accepté ta demande », quand l'acceptation se fait sur la prod. Rien en base ne dit qui avait demandé.
- `check-demandes.ts`.
- **Le premier essai ratait encore** (même jour) : l'onglet Amis se relit toutes les 20 s, la cloche au chargement ou toutes
  les 5 min, et une demande de moins d'une minute était ignorée. La cloche se relit maintenant (`rafraichis`) quand les
  demandes reçues changent, quand on l'ouvre (10 s) et au retour sur l'onglet (1 min). Plus d'attente : deux dépôts de la
  même demande n'en font qu'un (`siNouvelle`). Essai : `SEUL=prod` dans `boite.mjs`.

## 2026-12-30 — Un compte neuf ne pouvait rien enregistrer sur son profil

- **Cause** : le studio n'envoyait l'habillage que s'il avait un fond. Un compte neuf a une liste vide, donc pas de fond
  automatique : « Enregistrer » fermait l'édition sans rien envoyer ni rien dire. `normalizeDressing` jetait la même
  chose à l'écriture et à la relecture. L'invité sans liste avait le même défaut.
- Un habillage sans fond est maintenant valable dès qu'un réglage est posé (`aDesReglages`) ; `poseSurAuto` remet
  dessous le fond automatique quand la liste en donne un.
- Un fond envoyé mais refusé reste un 400. Une coupure de réseau remet l'ancien profil et le dit (elle était muette).
- `check-habillage.ts` : la vraie route, un compte qui vient de naître, base jetable.

## 2026-12-26 — Réglages communs, ou propres à l'appareil

- Éteint, l'appareil n'envoie ni ne reçoit plus ses réglages d'affichage et de lecteur (`cloudSync.ts`, `D_APPAREIL`).
  Liste, progression, badges, profil et notifications restent communs.
- **Il partage quand même la ligne `prefs`** avec les notifications : ses envois reprennent les réglages du compte tels
  quels, sinon il les effacerait chez les autres. Une écriture refusée fait relire puis renvoyer.
- Séparer envoie d'abord ce qui attendait ; rejoindre prend les valeurs du compte. Hors ligne, aucun des deux ne se fait.
- Choix rangé sous `aniscroll:ici:`, donc jamais copié. `check-sync.ts`, cas 10.

## 2026-12-25 — Où le compte est connecté, et le mot de passe avant une action sensible

**Avant**, un cookie volé ou un PC resté ouvert donnait tout le compte, et rien ne permettait de le voir
ni de le couper (sauf changer de mot de passe).

**Les sessions** ([lib/auth/sessions.ts](../lib/auth/sessions.ts), table `sessions` de la base des comptes) :
- le jeton porte `sid` ; un jeton d'avant en reçoit un **dérivé de son `jti`**, donc le même pour deux
  appels simultanés, et la même coupure pour une copie du cookie ;
- `pose` dans le jeton = « la ligne a existé » : si le ménage l'efface ensuite, le jeton reste refusé ;
- la ligne est lue par le callback `session`, donc à chaque lecture côté serveur (API, SSR, admin) : une
  ligne lue par appel, `seen_at` écrit une fois par heure au plus (`query-cost.mjs`) ;
- couper une session coupe aussi ses notifications (`push_id`). Changer de mot de passe coupe les autres.

**La confirmation** (`requireConfirmed`, 403 `confirmationRequise`) : `sessions.confirmed_at`, 1 h, par
appareil ; 5 essais par quart d'heure. Côté écran : `exige()` et `appelConfirme()`
([Confirme.tsx](../components/auth/Confirme.tsx)).
- **Serveur** : pseudo, mot de passe, export, suppression, AniList (lier, remplacer, délier), appareils, e-mail.
- **Écran seulement** : importer, vider, effacer, réinitialiser. Pour le serveur, un import est une synchro.
- Sans mot de passe : repasser par AniList confirme. Avec un mot de passe, AniList **ne** le remplace **pas**.

**Deux trous trouvés en route, fermés** : sur un compte AniList seul, une session ouverte pouvait poser un
mot de passe, donc prendre le compte ; et se connecter avec un autre AniList remplaçait l'identité du
compte ouvert (il ouvre maintenant le sien).

**E-mail** : le lien part à la nouvelle adresse et ne s'accepte que dans une session du même compte ;
l'ancienne est prévenue. L'adresse est dans le jeton, dont on garde le hachage : trafiquée, il ne vaut rien.

**Vérifier** : `tools/browser-check/comptes.mjs` (serveur local et bases `file:` seulement).

## 2026-12-22 — Deux appareils ne s'effacent plus l'un l'autre

**Le bug.** Le serveur lit une ligne absente comme une suppression. Un onglet
resté ouvert, qui n'avait relu le compte qu'à son chargement, renvoyait sa vieille
liste entière : **les ajouts faits entre-temps sur l'autre appareil étaient
effacés**. Et une relecture remplaçait la liste locale, modifications pas encore
envoyées comprises.

**Ce qui change** (`lib/list/cloudSync.ts` seul, ni serveur ni base) :
- fusion ligne par ligne de `list` et `recent`, avec le dernier état commun
  (`aniscroll:cloudBase`) : c'est lui qui distingue « supprimé ici » de « ajouté
  là-bas » ;
- relecture au retour au premier plan et du réseau, au plus toutes les 5 min, et
  juste avant d'envoyer la liste ;
- ce qui n'a pas pu partir (hors ligne, onglet fermé) est noté
  (`aniscroll:cloudDirty`) et repart ; compte illisible = la liste attend.

`tools/checks/check-sync.ts` joue neuf scénarios à deux appareils contre la vraie
fusion du serveur ; l'ancien code échoue au premier. Lancé par `build-test.yml`.

## 2026-10-23 — Une panne d'AniList ne fait plus rien perdre

**La simulation** (`ANILIST_SIMULATE_DOWN=1` ou `=long` dans l'env du serveur
local, cf. `lib/anilist/anilistFetch.ts`). Profil `Lucyd-952364`, AniList coupé :
**686 animés → 11**, stats 383/5 185 → 11/18, minutes, personnages (12 → 0),
genres et bandes-annonces perdus. La copie Upstash de 24 h était illisible
(quota local/dev à 500 000/500 000) et, en prod, ne couvre de toute façon pas une
panne de plus d'un jour. Le profil tombait sur la sauvegarde `list` du compte,
qui ne portait que **11 titres** (ceux vus sur le site).

**Pourquoi 11.** En navigateur propre, le miroir AniList → local se remplit bien
(686, rejoué au CDP, `/api/v2/account/sync` bloqué). Mais une entrée enrichie par
le rattrapage des badges pèse ~1,1 Ko, dont ~500 o de tags : la liste complète
frôle le plafond d'1 Mo de `putData`, et un envoi de plusieurs catégories passait
la limite de corps de Next (1 Mo). Refus silencieux → la sauvegarde restait sur
une vieille liste. Cause la plus probable, pas prouvée sur le navigateur de Luc.

**Ce qui change.**
- **Copie durable** : la `MediaListCollection` complète, gzip, rangée dans
  `user_data` (`kind = anilist_snapshot`, HORS de `DATA_KINDS` : invisible de la
  synchro des appareils) à chaque réponse neuve d'AniList, réécrite seulement si
  elle change (178 Ko, rev 1 inchangée au second rendu). Lue quand AniList ET
  Upstash n'ont rien : profil **identique** à la référence en panne longue.
- **`putData` ne réécrit plus un contenu identique** (`WHERE payload IS NOT`) :
  les favoris étaient à 834 révisions pour 16 favoris.
- **Sauvegarde `list` allégée** : `tags`, `relIds`, `popularity` ne partent plus
  (cache d'œuvre que l'appareil retrouve) et sont gardés à la réception ;
  `sizeLimit` 4 Mo sur la route ; les catégories refusées laissent une trace.
- **File d'envoi** (`lib/list/anilistOutbox.ts`) : toute écriture AniList qui
  échoue pour une raison passagère (réseau, 5xx, 403 de panne, 429, jeton à
  relier) y est rangée — éditeur de liste, épisode fini, pause auto, fusion,
  suppression, favori (un ÉTAT, pas une bascule). Rejouée par
  `fullSyncFromAniList` AVANT le miroir, puis toutes les 2 min / au retour du
  réseau tant qu'elle n'est pas vide. Priorités : l'avancée d'épisodes monte dès
  qu'AniList est derrière (avec son « En cours »/« Terminé », jamais de
  rétrogradation) ; le reste ne monte que si AniList n'a pas bougé APRÈS le
  geste ; ce qu'AniList a gagné redescend par le miroir ; les gestes de liste
  suivent l'interrupteur maître. Le miroir ne touche pas une entrée en attente.
  Testé au CDP avec mutations interceptées (8 cas, tous conformes), et AniList
  qui refuse encore (file intacte, local protégé).
- **Cache client** (`userListCache`, `favouritesCache`) en `localStorage`, et la
  dernière copie (sinon le miroir local) servie si AniList ne répond pas, au lieu
  d'une liste vide qui affichait « Ajouter à la liste » partout. Un 200 sans
  collection n'écrase plus la copie.

## 2026-09-02 — « AniList ne synchronise plus » : le vide etait ecrit par-dessus la liste

**Le signalement**, une capture des Parametres : toast VERT « 0 entrees
synchronisees depuis AniList », et juste au-dessus « Votre liste locale est sur
cet appareil (**0 entrees**) ». Le meme jour, `graphql.anilist.co` repondait
**403 a tout** — « The AniList API has been temporarily disabled due to severe
stability issues » — et `/api/v2/anilist-health` disait bien `{"up":false}`.

**La panne n'etait pas la nouveaute ; le toast vert l'etait.** `runPull` teste
`r.ok` et affiche une erreur quand il vaut faux. Un succes annonce veut donc dire
que la requete a REUSSI et rapporte zero entree — pas qu'elle a echoue.

**Ce que faisait ce zero.** `fullSyncFromAniList` finit, dans ses deux branches,
par `importEntries(…, "replace")`. Ce mode part d'un objet **vide** et reecrit
tout (`lib/list/localList.ts`) : avec zero entree en main, il **efface la liste
locale**. Le garde-fou en place — « si le fetch echoue, on ne touche pas au
local » — ne couvrait que l'echec FRANC : refus HTTP, `json.errors`, reseau
coupe. Une API qui vacille ne tombe pas toujours ainsi. Elle repond 200 avec une
collection vide, et ce chemin-la ecrivait ce vide par-dessus la liste.

**Et sans le moindre geste de l'utilisateur.** Ce pull ne vit pas seulement
derriere le bouton « Resynchroniser maintenant » : `pages/_app.tsx` le lance a
CHAQUE chargement de page, en tache de fond, des que le sens de synchro a ete
choisi une fois. Le commentaire qui l'accompagne promet « leaves local untouched
on failure, so the list survives an outage » — vrai pour la panne franche, faux
pour celle-ci, qui est la forme que prend une panne reelle une fois sur deux.

**Le correctif tient en une ligne, et c'est son emplacement qui compte** :
le garde est pose la ou la destruction a lieu — dans `fullSyncFromAniList`, juste
avant les deux `replace` — et pas dans `fetchAniListListMap`, que le PUSH
(`fullSyncToAniList`) utilise aussi et pour qui une liste distante vide est une
reponse legitime (c'est meme le cas normal d'un premier envoi).

**On ne peut PAS distinguer les deux cas.** « AniList est en panne » et « cette
liste est reellement vide » produisent la meme reponse, au bit pres. Le doute
profite donc aux donnees : un compte sincerement vide lira « echec de la
synchronisation » au lieu de ne rien faire — et n'avait, par definition, rien a
synchroniser. En echange, une liste de plusieurs centaines de titres ne disparait
plus pour une seconde de faiblesse chez un tiers.

**La lecon, la meme qu'en aout et qu'a la page profil le meme jour** : une source
externe en panne ne repond pas toujours une erreur. Elle repond du HTML la ou on
attend du JSON (30/08, la connexion), un 403 (02/09, la page profil), ou **200
avec rien dedans** (ici). Un code qui ne se protege que du premier cas se croit
protege. La question a se poser n'est pas « et si l'appel echoue ? » mais « et
s'il REUSSIT en ne rapportant rien ? ».

## 2026-08-30 — Une panne AniList ne casse plus la connexion en silence

**Le signalement** : « j'ai un compte sur le PC (pas lie a AniList), je me suis
deconnecte puis j'ai essaye de me connecter avec AniList » — resultat, la page
Parametres reaffiche le compte AniScroll precedent, AniList « Non lie », et
aucun message.

**La cause, lue dans les logs Vercel** (`vercel logs <deployment> --json`) :

```
[next-auth][error][OAUTH_CALLBACK_ERROR]
Unexpected token '<', "<!DOCTYPE "... is not valid JSON
providerId: 'AniListProvider'
```

AniList etait en panne — `/api/v2/anilist-health` repondait `{"up":false}` a la
meme minute — et repondait une page HTML d'erreur la ou le code attendait du
JSON. Le `userinfo.request` du provider faisait `fetch(...).then(r => r.json())`
sans rien verifier : la connexion cassait net, NextAuth renvoyait le visiteur
d'ou il venait, sa session precedente toujours en place. Rien dans l'interface
ne distinguait ca d'un bouton qui n'aurait rien fait.

**Ce n'etait donc pas une histoire de comptes**, malgre les apparences : ni
double compte, ni lien refuse. La lecon est sur le diagnostic — un ecran qui
montre l'ancien etat apres une action ressemble a une regression de la logique
metier, alors que c'est une dependance tierce qui est tombee. Les logs runtime
ont donne la reponse en une ligne la ou la lecture du code aurait tourne
longtemps autour du bon endroit.

### Corrige
- `viewerOf()` verifie le statut HTTP **et** le corps (une page HTML n'est pas
  du JSON), reessaie une fois — ces coupures durent quelques secondes — puis
  leve `anilist-unavailable`.
- La creation de la custom list AniList passe en `try/catch` : c'est une
  courtoisie, pas une condition pour se connecter. Elle s'executait sans garde
  et pouvait emporter tout le login alors que l'identite etait deja etablie.
- `pages.signIn` **et** `pages.error` pointent vers `/en/auth/anilist`. Les deux
  pages hebergees par NextAuth sont ecartees pour la meme raison : elles
  proposent la mauvaise chose. Celle d'erreur renvoyait le visiteur avec un
  `?error=` dans une URL que personne ne lit ; celle de connexion liste **tous**
  les fournisseurs — formulaire mot de passe et champ de jeton e-mail compris —
  et surgit des qu'un `signIn()` echoue, si bien que cliquer « lier mon compte
  AniList » pouvait aboutir a un formulaire de mot de passe. Le site a sa propre
  interface de connexion (`components/auth/AuthModal.tsx`) ; cette route-la,
  c'est AniList et rien d'autre, plus la raison quand il y en a une.

Verifie sur dev : `/fr/auth/anilist?error=anilist-unavailable` rend « La
connexion n'a pas abouti » suivi de la raison, avec pour seule action « Se
connecter avec AniList ».

## 2026-08-30 — Trois etats d'identite, et l'invite qui n'existe pas en base

**Le point de depart** : AniScroll n'avait aucun compte propre. La seule
identite etait la session NextAuth AniList (JWT, sans adaptateur), et *toutes*
les donnees du visiteur vivaient en `localStorage` — liste, progression, file
d'attente, une vingtaine de cles de reglages, plus les cles heritees du lecteur.
Vider le cache = tout perdre. Un `UserProfile` Postgres/Prisma survivait de
Moopa, utilise par trois fichiers, avec deux trous de securite dedans.

**Ce qui est en place** — trois etats, une hierarchie explicite :

| Etat | Identite | Donnees |
| --- | --- | --- |
| Invite | UUID local, **aucune ligne en base** | localStorage seul |
| Compte AniScroll | `users.id` + `tag`, pseudo, e-mail, mot de passe scrypt | sauvegardees |
| AniList seul | `users.id` + `tag` + `anilist_id`, **sans e-mail** | sauvegardees |
| AniScroll + AniList | le compte AniScroll prime ; AniList = synchro de liste | idem |

### Les trois decisions qui portent le reste

**1. L'invite n'a pas de ligne en base.** La question posee etait « comment
savoir qu'un compte invite ne sert plus, sans supprimer le compte de
quelqu'un ». La reponse n'est pas une politique de purge plus fine : c'est de
ne rien ecrire du tout. Un invite est un UUID dans son propre navigateur
(`lib/prefs/guestIdentity.ts`), et le probleme de la purge disparait au lieu
d'etre resolu. Corollaire pose en commentaire dans le fichier : l'unicite de cet
id n'a aucune importance, puisqu'il n'atteint jamais la base — a l'inscription
il est jete et le serveur frappe le sien (ULID + tag, `lib/auth/ids.ts`),
l'unicite venant de `PRIMARY KEY` / `UNIQUE` et **jamais** du client.

**2. Le `tag` est l'identite, le pseudo n'est qu'un affichage.** Six hex
publics par compte. C'est ce qui rend le cas « AniList seul » sur : quelqu'un
qui se connecte uniquement par AniList ne peut pas entrer en collision avec un
compte AniScroll qui aurait deja pris ce pseudo, parce que ce n'est pas le
pseudo qui l'identifie.

**3. Contrainte decouverte : l'API AniList n'expose pas d'e-mail.**
Introspection du type `User` : `id, name, about, avatar, bannerImage, options,
mediaListOptions, favourites, statistics, siteUrl, donatorTier, moderatorRoles,
createdAt, updatedAt, previousNames`. Le plan initial disait « on recupere
l'adresse mail d'AniList » — elle n'existe pas. Un compte AniList seul reste
donc sans e-mail jusqu'au jour ou son proprietaire cree un compte AniScroll
par-dessus, ce qui tombe exactement sur la hierarchie voulue.

### Ce qui a ete refuse

- **bcrypt / argon2** : binaire natif a compiler pour la lambda. `scrypt` de
  `node:crypto` (N=16384, r=8, p=1), parametres stockes dans le hash pour
  pouvoir les monter plus tard sans invalider l'existant. Zero dependance.
- **Upstash pour la limitation de debit** : le plafond gratuit (~500 k
  commandes/mois) est deja le budget le plus tendu du site, et les tentatives
  de connexion sont precisement le trafic non borne qui le ferait sauter. La
  table `auth_throttle` vit en Turso, et elle echoue **ouverte** : une
  fonctionnalite de compte qui n'atteint plus sa base est deja cassee, enfermer
  tout le monde dehors par-dessus n'aide personne.
- **Une route POST de liaison AniList** : elle prendrait un `anilist_id` dans
  le corps, donc n'importe qui reclamerait le compte AniList d'un autre. La
  liaison se fait dans le callback OAuth, la ou l'identite est prouvee ; la
  route ne garde que le `DELETE`.
- **Sauvegarder les favoris** : ils vivent sur AniList, qui les persiste deja.
  La categorie `favourites` est declaree mais sans cle locale a lire — la
  sauvegarder serait dupliquer une donnee qui n'est pas perdue au nettoyage du
  cache.

### Le conflit est arbitre PAR CATEGORIE

`user_data` porte une ligne par (utilisateur, categorie) avec une revision.
Un appareil qui n'a touche que les reglages du lecteur pousse `player` sans
rien dire de la liste qu'il n'a pas vue. `cloudSync.pullAll()` applique tout ce
qui est sans ambiguite (rien en local, ou revision serveur qui a avance pendant
que le local ne bougeait pas) et ne demande d'arbitrage que sur les categories
qui ont bouge **des deux cotes** — c'est le seul cas ou `CloudMergeModal`
s'ouvre. La fonction n'ecrase jamais silencieusement.

`cloudSync` est un **abonne**, pas une reecriture : chaque store emettait deja
son CustomEvent, donc aucun store existant n'a ete modifie. Et il est
independant de `lib/list/syncEngine.ts` : AniList possede la liste, nous
possedons la sauvegarde de l'appareil, les deux tournent sans se connaitre.

### Les deux trous de securite fermes au passage

`pages/api/user/profile.js` et `pages/api/user/update/episode.js` (heritage
Moopa) lisaient `name` depuis le corps ou la requete **sans le comparer a
`session.user.name`** sur les branches GET et PUT : tout utilisateur connecte
pouvait lire ou ecraser le profil et la progression d'un autre. Pire, un
`GET /api/user/profile` **sans** `name` tombait sur un `findMany` et renvoyait
*tous* les profils avec leur historique. Les deux routes prennent desormais
leur identite de la session et de nulle part ailleurs, et `getUser(null)`
renvoie `null` au lieu de tout deballer.

### Notes d'exploitation

- Nouvelle base Turso `aniscroll-users`, troisieme du site. `ensureUsersSchema()`
  cree les tables au premier appel : pas d'etape de migration.
- Tout degrade proprement quand `TURSO_USERS_URL` manque : les comptes sont
  simplement inactifs, le site continue en local seul. Idem pour
  `RESEND_API_KEY` : les liens partent dans les logs au lieu de la boite mail,
  ce qui permet de derouler l'inscription complete sur un deploiement preview.
- `isAdminSession` accepte maintenant `role === 'admin'` en base **en plus** de
  `NEXT_PUBLIC_ADMIN_USERNAMES` : rien de ce qui marchait ne s'arrete.

## 01/09/2026 — Lier AniList a un compte n'est plus un cul-de-sac

### Le symptome ment sur la cause

« Je n'arrive plus a me connecter a AniList », et anilist.co affiche en meme
temps une panne sur downforeveryoneorjustme. Mesure faite avant de toucher au
code : `anilist.co` repond en 150-330 ms, `graphql.anilist.co` repond, et
`/api/v2/oauth/token` aussi. **AniList allait bien.** Le detecteur de panne
tiers n'est pas une mesure, c'est une rumeur.

Les logs runtime de `dev.aniscroll.com` (`vercel logs dev.aniscroll.com --json`)
donnent la vraie ligne, deux fois de suite sur
`/api/auth/callback/AniListProvider` :

    [next-auth][error][OAUTH_CALLBACK_HANDLER_ERROR] anilist-already-linked
      at jwt (...)

Le code `Callback` que NextAuth pose dans l'URL ecrase le notre : c'est
pourquoi la page d'erreur nommait deux causes possibles. La bonne etait la
seconde.

### Pourquoi ce refus se declenchait sur la meme personne

Le site n'a connu QUE la connexion AniList pendant longtemps. Beaucoup de gens
ont donc deja une ligne `users` creee par `createAnilistAccount` — sans e-mail
et sans mot de passe, joignable par cette seule identite AniList. Quand la meme
personne se cree ensuite un compte AniScroll et clique « lier AniList »,
`attachAniList` trouve l'ancienne ligne, voit `owner.id !== userId`, et jette
`anilist-already-linked`. La seule issue proposee etait « deconnectez-vous et
passez par AniList » : autrement dit, abandonnez le compte ou vous venez
d'entrer, et les donnees qu'il porte.

### Ce qui a change : `attachOrAbsorbAniList`

Le refus avait raison sur un point et tort sur l'autre.

- **Raison** : une ligne qu'on peut encore ouvrir seule — mot de passe ou
  e-mail — est un deuxieme vrai compte. On ne la supprime pas. Elle jette
  toujours `anilist-already-linked`. Une ligne `disabled` est refusee aussi,
  plutot que blanchie en compte actif.
- **Tort** : une ligne dont la SEULE porte d'entree est cette identite AniList
  ne protege plus personne des lors que l'identite bouge — elle emprisonne ses
  donnees. Elle est absorbee, puis supprimee.

L'absorption reutilise l'arbitrage deja en place : par categorie, le
`updated_at` le plus recent gagne — la meme regle que `userData.ts` applique
entre deux appareils, appliquee ici entre deux lignes de la meme personne. Ce
que la cible n'a pas et que la source a (pseudo, avatar, banniere) est repris,
`admin` survit des deux cotes (une fusion ne doit retrograder personne), et
`created_at` garde le plus ancien des deux.

Un seul `batch(..., "write")` : `anilist_id` est UNIQUE, la source doit avoir
disparu avant que la cible le reclame, et la moitie de cet etat ne vaut pas la
peine d'exister.

### Verification

15 assertions passees contre un libSQL `:memory:` (script jetable) : cible qui
garde son id, admin conserve, banniere reprise, `created_at` le plus ancien,
ligne source disparue, categorie propre a la source reprise, categorie plus
recente cote cible preservee, zero ligne orpheline dans `user_data`, deuxieme
vrai compte refuse, relink idempotent, ligne desactivee refusee.

### Le message d'erreur, lui aussi

`auth.errors.callbackBody` disait « ce compte AniList est deja lie a un autre
compte AniScroll — deconnectez-vous d'abord ». Ce conseil ne s'applique plus
qu'au cas residuel, celui du vrai deuxieme compte : le texte le dit maintenant
(« celui-la protege par son propre mot de passe ») au lieu d'envoyer tout le
monde se deconnecter.
