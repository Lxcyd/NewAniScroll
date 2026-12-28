# anime-sama et voir-anime : ce qui n'est pas rattaché, et pourquoi

Relevé du 28/12/2026, fait sur nos copies des deux sites. Pour le refaire :
workflow `bilan-vitesse.yml`, `quoi=lecteurs` (lecture seule, artefact `trous`).
Un panneau « non rattaché » n'est pas forcément perdu : le site le retrouve
souvent autrement (par le titre, ou par l'ancre AniList de la page).

## Voulu : ne pas « corriger »

| Cas | Raison |
| --- | --- |
| Versions « kai » et hors-série (`kai`, `saison1hs`) | Remontages de fans et bonus : aucune fiche AniList ne leur correspond. |
| Séries absentes d'AniList (Arcane, RWBY, Castlevania, Invincible…) | Pas des animes pour AniList : le site n'a pas de page pour elles. |
| Éditions doubles de voir-anime (`-nc`, `-cn`, `-jap`, `-hd`, `-mini`) | La page ordinaire est servie. |
| anime-sama : épisodes sans Vidmoly | Leurs autres lecteurs sont retirés dans `lib/lecteurs.json`. |
| Plusieurs films dans un même dossier dont le compte ne tombe pas juste | Un film absent chez eux décalerait tous les suivants : on ne devine pas. |

## Un anime AniList en plusieurs dossiers anime-sama

La table `as_suite` ([asSuiteSchema.js](../lib/db/asSuiteSchema.js)) range un morceau par ligne :
D.Gray-man 1-51 dans `saison1`, 52-103 dans `saison2`. Elle passe avant `player_map` et la parité de
nuit la refait en entier. On n'enchaîne que si les comptes tombent **exactement** juste, ou si le
libellé donne les numéros (« Episode 62 à 143 ») et que le nombre de liens suit.

Enchaînés : D.Gray-man, JoJo 2012, Kilari VF, Sonic X, Card Captor Sakura, One Piece, Détective
Conan, Gintama (à la main, `tools/anime-sama/suites-manuelles.json`).

| Laissé de côté | Raison |
| --- | --- |
| One Piece VOSTFR 878-1155 | 222 liens pour 211 épisodes, puis 74 pour 67 : la numérotation glisse. |
| Détective Conan VOSTFR 263-344, VF 174-218 | Un ou plusieurs liens en trop ou en moins. |
| Pokémon VF | 269 épisodes chez eux pour 276 sur AniList, sans rien qui dise lesquels manquent. |
| Saiki Kusuo | AniList compte des mini-épisodes, anime-sama des épisodes regroupés. |

## Pages voir-anime reliées à la main

42 pages (films One Piece et Precure, `karneval`, `terra-e`…) portent un autre titre qu'AniList.
Elles sont dans `tools/voir-anime/ancres-manuelles.json`, avec leurs preuves. Une entrée cesse de
valoir si le titre ou la date de la page change.

Critère : même œuvre, au moins deux preuves (date, studio, nombre d'épisodes, durée à 3 min près),
aucune contradiction. Laissées de côté malgré un titre reconnaissable :

| Page | Ce qui contredit |
| --- | --- |
| `mobile-police-patlabor-wxiii` (et VF), `neo-tokyo` (et VF), `hack-intermezzo`, `d_cide-traumerei`, `kaguya-sama-wa-kokurasetai-first-kiss-wa-owaranai`, `saga-ken-wo-meguru-animation`, `watashi-no-coffee-samurai…`, `uchuu-no-kishi-tekkaman-blade-ova-twin-blood` | L'année n'est pas la même. |
| `is-infinite-stratos-world-purge-hen`, `hashire-melos`, `harukanaru-toki…` | La durée n'est pas la même. |
| `blame`, `pui-pui-molcar-2-driving-school`, `to-be-heroine` | Le nombre d'épisodes n'est pas le même. |
| `yo-kai-watch-s1-vf`, `yo-kai-watch-s2-vf` | Une page mélange deux animes, ou n'en couvre qu'une partie. |
| Les autres | Aucune fiche AniList trouvée. |

Une page qui réunit plusieurs animes (Demon Slayer saison 2, Gintama) va dans
`tools/voir-anime/correspondances-manuelles.json`, avec son décalage.

## Correspondances anime-sama prouvées à la main

`tools/anime-sama/correspondances-manuelles.json`, réappliquées chaque nuit par `parite.mjs`.

- `vers` : le dossier et le décalage. Preuve attendue : titre du dossier, durée du fichier ou génériques reconnus.
- `vers: null` : anime-sama n'a pas cet anime, ou rien ne dit où il est. Le lecteur reste éteint, c'est voulu.
- `episodes` : un dossier qui mélange plusieurs animes (Danganronpa 3 alterne Futur et Désespoir) ou dont une partie
  seulement est sûre (Mushoku Tensei partie 2, épisodes 1 à 9).
- Un dossier dont le nombre d'épisodes change suspend sa ligne ; le rapport de nuit le dit.
