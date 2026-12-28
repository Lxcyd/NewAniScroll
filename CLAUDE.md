# AniScroll — regles de travail

## ⛔ LE QUOTA VERCEL EST LA CONTRAINTE DURE DE CE PROJET

Le 11/09/2026 le compte Vercel est passe **en pause** et `aniscroll.com` a
repondu **402 Payment Required** a tous ses visiteurs. Ce n'etait pas un bug de
code : c'etait l'accumulation de deploiements.

| Compteur | Etat ce jour-la | Plafond Hobby |
| --- | --: | --: |
| Functions Storage | 35,85 Go | 10 Go |
| Deployment Storage | 15,23 Go | 10 Go |
| Fluid Active CPU | 12 h 05 | 4 h / mois |

Il a fallu supprimer **plus de 380 deploiements** a la main. Deux causes :
aucune politique de retention n'avait jamais ete reglee (correctif dans le
dashboard), et **12 commits pousses en deux jours dont 10 dans la meme
journee**, sur une serie d'allers-retours d'affinage.

### Les trois regles qui en decoulent

**1. UN PUSH = UN DEPLOIEMENT. Grouper quand c'est naturel.**
Il n'y a plus de budget de pushs (retire le 13/09/2026 a la demande de
l'utilisateur) : pousser sur dev des que l'utilisateur a besoin de voir le
resultat. Un aller-retour sur une constante reste mieux servi par plusieurs
commits et un push.

Ce qui borne le stockage a la place d'un compteur :
- dev vit sur **son propre compte Vercel** (`aniscroll-dev`, cf.
  [tools/vercel/](tools/vercel/)) : ses deploiements ne touchent pas le quota
  de la prod ;
- retention du projet dev a **1 jour** pour tous les types (reglee le 13/09 via
  `vc.mjs dev api /v9/projects/<id>/deployment-expiration`), plus les 10
  derniers gardes d'office — soit ~1 Go + les pushs du jour ;
- [should-build.sh](tools/quota-guard/should-build.sh) annule les previews et
  les commits sans effet sur le site.

Verifier `node tools/vercel/vc.mjs dev ls` si les pushs s'enchainent.

**2. JAMAIS de boucle de sondage contre le site.**
Chaque iteration d'un `for`/`while` qui curl `aniscroll.com` ou
`dev.aniscroll.com` est une invocation de fonction facturee, et le compteur
Fluid Active CPU ne se reinitialise que le 1er du mois (le hook `PreToolUse`
de [guard.mjs](tools/quota-guard/guard.mjs) refuse ces boucles). Un curl unique pour lire un en-tete reste parfaitement legitime ; quarante ne
le sont pas. Pour attendre un deploiement : demander, ou revenir plus tard dans
la conversation.

**3. Les allocations Hobby sont par COMPTE, pas par projet.**
4 h de CPU, 1 M d'invocations, 1 M d'edge requests : tous projets d'un compte
confondus. Depuis le 12/09/2026 la prod (`aniscroll`) et la dev
(`aniscroll-dev`) sont sur **deux comptes distincts**, donc deux pots ; mais
`dev.aniscroll.com` a toujours 4 h de CPU a lui seul, et un nouveau
deploiement repart avec un cache d'edge vide.

### Ce qui reste a la main de l'utilisateur

- **Deployment Retention** : prod = Canceled 1 j, Errored 7 j, Pre-Production
  7 j, Production 30 j ; dev = 1 j partout. Sans elle, tout ce qui a ete
  supprime se reconstitue.
- L'upgrade Pro, seule action qui relance un compte deja en pause : le Fluid
  CPU deja consomme ne redescend qu'au 1er du mois.

## Turso : 500 M de lignes lues par mois, pour TOUT le monde

Plan `starter` : 500 M de lignes lues par periode (du 1er au 1er), toutes bases
confondues — prod, dev ET local lisent les memes bases. Du 14 au 21/10/2026 une
seule requete qui avait perdu son index (`anime_fanarts`, cf. le `+` de
[lib/db/fanarts.ts](lib/db/fanarts.ts)) a lu 283 M de lignes : 80 % du mois.

- **Script ponctuel sur tout le catalogue** (audit, verification, backfill) :
  mesurer d'abord son cout sur ~10 titres avec `queryCost` de
  [tools/turso/lib.mjs](tools/turso/lib.mjs) (le `rows_read` exact que Turso
  facture), extrapoler. **Au-dessus de 20 M, ne pas le lancer** sans l'accord
  de l'utilisateur — ou le decouper sur plusieurs jours. (Le 03/10 un controle
  de player_map a lu 93 M de lignes en une journee.)
- **Nouvelle requete chaude** : l'ajouter a
  [tools/turso/query-cost.mjs](tools/turso/query-cost.mjs) avec un plafond. Le
  workflow `query-cost.yml` la mesure a chaque push sur dev qui touche aux
  requetes. Un plan « juste » ne suffit pas : `EXPLAIN QUERY PLAN` peut dire
  le bon index et la requete en prendre un autre avec d'autres arguments.
- **Usage par base et par jour** : `TURSO_API_TOKEN` (dans `.env`) +
  `databaseUsage` de tools/turso/lib.mjs ; la tache `stats-site`
  (tools/stats/instantane.mjs) ouvre un ticket au-dessus de 10 M/jour pour une base.

## Lecteurs : une seule source, `lib/lecteurs.json`

Une decision de l'utilisateur sur un lecteur (mort, retire, rallume) s'ecrit
**tout de suite** dans [lib/lecteurs.json](lib/lecteurs.json), avec la date et
la raison — pas seulement dans la conversation ou la memoire. Un lecteur absent
du registre n'existe pas. Le detecteur OP/ED en derive ses listes
([lecteurs.py](tools/opening-detector-v2/lecteurs.py)) et refuse de partir sur un
lecteur interdit (code 5) ; le site leve au build si un chip pointe un lecteur
`site: false` ([hostRegistry.js](lib/hostRegistry.js)) ;
[check-lecteurs.mjs](tools/checks/check-lecteurs.mjs) tourne dans build-test.
Ne jamais ecrire une liste de lecteurs a la main. (Pose le 07/10/2026 : sibnet,
dit mort, et uqload, dit retire, tournaient encore au lot et s'affichaient.)

## Mobile : tout ce qui se voit doit marcher au doigt

Avant d'ajouter ou de modifier une fonction visible, lire
[docs/mobile/README.md](docs/mobile/README.md). L'essentiel : toute fenetre passe
par `AdaptiveDialog` ou `Sheet` (elle monte du bas au doigt), aucune fonction PC
absente du mobile, aucun nouveau `backdrop-filter` au doigt, et le PC ne bouge pas
d'un pixel. Le skill `/porter-mobile` deroule la marche a suivre ;
[check-mobile.mjs](tools/checks/check-mobile.mjs) tourne dans build-test.

## Tests : selon le risque (Luc, 25/12/2026)

- **Couleur, taille, texte, position** : pas de test ni de banc, Luc juge.
- **Geste, animation, fluidite, lecture video** : UN essai cible sur ce point.
- **Compte, securite, base de donnees** : test complet.

Types, compilation et controles CI restent, une fois, avant le push.

## Un element nomme = un fichier : docs/COMPOSANTS.md

Des que Luc nomme un element (barre de defilement, curseur, interrupteur, croix, fenetre,
panneau, notice, animation d'arrivee…) ou qu'on s'apprete a en ecrire un : lire
**d'abord** [docs/COMPOSANTS.md](docs/COMPOSANTS.md), reutiliser le fichier indique et
suivre ses regles. Une regle nouvelle donnee par Luc s'y ecrit tout de suite.
[check-composants.mjs](tools/checks/check-composants.mjs) (build-test) refuse une barre
de defilement habillee ailleurs.

## Le reste

- **Prod = `main`**, dev = `dev`. Mesurer l'ecart sur le REMOTE
  (`origin/main..origin/dev`) : le `main` local ment.
- **Tout test navigateur se fait sur dev.aniscroll.com**, jamais sur localhost
  (pas de Redis, pas de CDN, compilations froides) — ca coute un deploiement,
  voir la regle 1.
- **Sites, API et outils externes** (utilises ou en reserve, jusqu'aux plus
  niches) : [docs/RESSOURCES.md](docs/RESSOURCES.md). Y chercher avant le web,
  et y ajouter toute nouvelle source adoptee ou analysee.
- Le devlog est decoupe par sous-systeme sous `devlog/`. Lire seulement
  l'index `devlog/README.md` en debut de session.
