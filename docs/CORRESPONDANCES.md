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

## À trancher : limite de notre table

`player_map` ne retient qu'un dossier par anime. Une série qu'AniList compte
d'un bloc et qu'anime-sama coupe en saisons n'a donc pas ce lecteur :
Pokémon VF (24 saisons), JoJo 2012 (9 + 17), D.Gray-man (51 + 52), Saiki Kusuo,
Card Captor Sakura. Il faudrait enchaîner plusieurs dossiers, comme les sagas
de One Piece.

## À améliorer : pages voir-anime sans ancre AniList

147 pages, dont environ 70 sont de vrais animes (films One Piece et Precure,
`kimetsu-no-yaiba-yuukaku-hen`, `blame`…). La recherche par titre peut encore
les trouver. La copie retente l'ancre tous les 7 jours.
