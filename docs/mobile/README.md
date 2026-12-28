# Mobile : point d'entrée

Téléphone et tablette. À lire avant toute modification visible au doigt ;
les autres fichiers se lisent à la demande.

| Fichier | Quand |
| --- | --- |
| [PORTER-UNE-FEATURE.md](PORTER-UNE-FEATURE.md) | Une fonction existe sur PC, il la faut sur mobile |
| [KIT.md](KIT.md) | Choisir un composant |
| [GESTES.md](GESTES.md) | Toucher à un geste ou au bouton retour |
| [PERFORMANCE.md](PERFORMANCE.md) | Ça rame, un flou, une image, une mesure |
| [PARITE.md](PARITE.md) | Savoir ce qui est fait et ce qui reste |

## Règle d'or : ne rien casser, ne rien bâcler

Demande explicite de Luc (décembre 2026) : prendre le temps, minutie et détail
sont la clé.

- Lire le composant, ses usages et son devlog **avant** de le modifier. Beaucoup
  de choix étranges corrigent un vrai bug.
- Lister tout ce que l'écran sait faire (états vides, erreurs, invité, connecté,
  français), puis tout recocher après.
- Le PC ne bouge pas d'un pixel. Une régression arrête le travail.
- Regarder chaque capture. Un audit vert ne suffit pas.
- Dire ce qui n'a pas été vérifié.

## Les cinq règles

1. **Même site, autre présentation.** Mêmes adresses, mêmes données. La logique
   commune va dans `lib/`, jamais en double.
2. **La largeur choisit la mise en page, le pointeur choisit l'interaction.**
   `useIsMobile()` pour la première, `useTouchUI()` pour la seconde. Un iPad
   couché garde la mise en page large avec les gestes.
3. **Toute fenêtre monte du bas** : `Sheet` ou `AdaptiveDialog`.
4. **Aucune fonction PC absente.** Survol → appui ou appui long ; clic droit →
   panneau ; clavier → geste ou bouton.
5. **Visuellement identique, techniquement allégé.** On change la technique d'un
   effet, pas son apparence.

## Navigation et encoche

**Pas de barre du haut sous 1024 px** (23/12/2026). Tout est en bas : Accueil,
Découvrir, Recherche, Ma liste, Profil. Le dernier onglet ouvre le menu du profil
(`AccountSheet`), qui porte notifications, signalement, langue… La barre est unique :
`BarreOnglets`, rendue par `_app` hors des pages. Un plein écran la cache avec
`as-scene-nav-hidden`. Une page
secondaire reçoit sa flèche de retour de `MobileNav` (`SOUS_PAGE`). Une tablette
couchée (≥ 1024 px) garde la barre du PC.

Luc ouvre le site depuis l'écran d'accueil de l'iPhone : la page passe sous
l'encoche. **Un test sans encoche ne vaut rien.**

- `var(--as-nav-h)` : ce qui est pris en haut. L'encoche seule sous 1024 px, 64 px
  sur PC. Jamais `64px` ni `top-16` en dur.
- `var(--as-nav-extra)` : l'écart avec 64 px. **Négatif sous 1024 px**, donc
  toujours dans un `calc()` et jamais seul dans un `padding` ou une hauteur.
- La page se décale toute seule de cet écart. Si son image doit monter jusqu'en
  haut de l'écran : classe `as-bleed`, et décaler le texte soi-même.
- Une barre qui colle en haut : `useColle` remplit l'encoche de sa couleur.
- En bas : `env(safe-area-inset-bottom)`, plus 56 px de barre d'onglets (`--as-tab-h`).
- Dans les bancs : `ENCOCHE=59` (14 Pro et suivants), `47` (13 et 14), `0`
  (onglet Safari).

## Tous les écrans

[SITE.md](SITE.md) : chaque page et panneau, avec son statut. Une nouvelle page ou
un nouveau panneau s'ajoute dans `tools/browser-check/site-map.mjs`, sinon la CI échoue.

## Où vit quoi

- `components/mobile/` : le kit et ce qui n'existe que sur mobile
- `lib/mobile/` : ressort, pile de retours, détection, retour d'appui
- `styles/mobile.css` : tout le CSS mobile, sous une media query
- `tools/browser-check/` : bancs de test

## Vérifier

Sur un build de production (`next build && next start -p 3124`) : le serveur de
dev recompile et recharge, il invente des échecs.

```sh
node tools/browser-check/mobile-boites.mjs http://localhost:3124 captures /en /en/settings # textes hors de leur boîte, boutons recouverts, icônes décentrées ; captures à regarder
node tools/browser-check/mobile-panneaux.mjs http://localhost:3124 captures /en/settings # appuie sur tout, capture chaque panneau
node tools/browser-check/site-map.mjs # regénère SITE.md, la liste de tous les écrans
node tools/browser-check/mobile-gestes.mjs http://localhost:3124 captures  # gestes, ~50 s
node tools/browser-check/mobile-fiche.mjs http://localhost:3124 captures   # fiche anime, ~50 s
node tools/browser-check/mobile-retours.mjs http://localhost:3124 captures # retours, page figée, zoom, 16:9, ~60 s
node tools/browser-check/mobile-matrice.mjs …                              # six tailles
node tools/browser-check/pc-fenetres.mjs  <référence> <branche> sortie     # fenêtres PC
node tools/browser-check/pc-regression.mjs <référence> <branche> sortie    # pages PC
node tools/browser-check/mobile-lecteur.mjs http://localhost:3124 captures # lecteur, ~90 s (ffmpeg requis)
node tools/browser-check/mobile-listes.mjs http://localhost:3124 captures  # accueil, recherche, programme, listes, ~70 s
node tools/browser-check/mobile-profil.mjs http://localhost:3124 captures  # profil, badges, studio (3 formats), ~90 s
node tools/browser-check/mobile-reglages.mjs http://localhost:3124 captures # réglages, compte, pages fixes, ~90 s
node tools/browser-check/mobile-rotation.mjs http://localhost:3124 captures  # portrait, paysage, portrait : mêmes mesures ; par groupes de 8
node tools/browser-check/mobile-graphe.mjs http://localhost:3124 captures    # graphe plein écran, processeur ×4, rotation
node tools/browser-check/mobile-retouches.mjs http://localhost:3124 captures # aperçu, épisodes, illustrations, affiche, langue du compte
node tools/browser-check/mobile-appuis.mjs http://localhost:3124 captures    # appui long, accueil, pochettes, bande-annonce
node tools/browser-check/mobile-budget.mjs http://localhost:3124            # fluidité, flous, appui, processeur ×4
node tools/checks/check-mobile.mjs                                         # garde-fou
```

**Mémoire.** Une construction, deux serveurs et plusieurs Chrome ont déjà saturé
et fait redémarrer la machine. Un seul lot à la fois : `POOL=1`, `TMPDIR` sur le
disque (`/tmp` est en RAM), et un plafond :
`systemd-run --user --scope -p MemoryMax=4G node …`.

**Vrai Safari iOS.** Pousser sur la branche `ios-essai` lance
`tools/ios/fiche.mjs` dans le simulateur d'Apple, sur GitHub (~30 min) : ouvrir
la fiche, défiler, mesurer la mémoire. Captures publiques, donc jamais de compte.
Il ne dit rien de la fluidité, mais il voit les blocages. `tools/ios/apercu.mjs` fait de même
pour l'aperçu à l'appui long. Pour comparer à une ancienne version : `ref` avec l'identifiant
**complet** du commit.

`SEUL=recherche,editeur` ne rejoue que ces scénarios. La référence est un
`git worktree` d'`origin/dev`, construit et servi sur un autre port.

**Piège :** en local, les données viennent d'AniList (30 requêtes par minute).
Au-delà, les pages arrivent vides ou en 404 : ce n'est pas un bug du site. Servir
avec `NODE_OPTIONS="--require ./tools/browser-check/cache-anilist.cjs"`, qui garde
les réponses sur le disque et attend au lieu d'échouer.
