# Performance

**Budgets**, processeur ralenti ×4 : 95 % des images sous 16,7 ms au défilement,
réaction à l'appui sous 100 ms, aucun débordement horizontal.

`node tools/browser-check/mobile-budget.mjs <base>` les mesure page par page
(`PASSE=2` : une fois tout monté). Relevé du 22/12/2026 : 16,8 ms partout ; au
premier passage, « Ma liste » monte à 33 ms, le temps de monter ses blocs un par
un. Le halo flou de sa bannière n'y est pour rien (mesuré avec et sans).

## Mesurer sur un vrai iPhone

Aucun simulateur ne reproduit son lag. Ouvrir n'importe quelle page avec
`?mesure=1` : un panneau donne les images par seconde, la pire image et la part
d'images lentes des 5 dernières secondes. Une capture suffit.

## Les flous

`backdrop-filter` se recalcule à **chaque image** : c'est la première cause de
lag sur iPhone. `filter: blur` sur une image fixe n'est calculé qu'une fois.

| Cas | Remplacement, même rendu |
| --- | --- |
| Voile derrière une fenêtre | Teinte plus dense, sans flou |
| Pastille sur une image | Fond sombre à 60 %, déjà le cas |
| Verre sur une image fixe | Copie déjà floutée de l'image, découpée |
| Fond d'ambiance | Image minuscule floutée par wsrv, agrandie |

Les remplacements vivent dans `styles/mobile.css`, sous `(pointer: coarse)`.

## Ce que le téléphone garde

| Quoi | Où | Combien, combien de temps |
| --- | --- | --- |
| Son profil et Ma liste | `as-profil` ([copieProfil.ts](../../lib/profile/copieProfil.ts)) | 1 copie, 60 jours, effacée à la déconnexion ou si `FORME` change |
| Rangées de l'accueil | `localStorage` ([homeStore.ts](../../lib/home/homeStore.ts)) | relues après 5 min, effacées à la déconnexion |
| Statuts et épisodes AniList | `localStorage` ([userListCache.ts](../../lib/anilist/userListCache.ts)) | 5 min |
| Petites affiches de Ma liste (13 Ko) | `affiches-liste` | 2 000, 60 jours |
| Affiches moyennes et grandes déjà vues (48 et 165 Ko) | `affiches-vues` | 400, 60 jours |
| Bannières déjà vues (238 Ko) | `bannieres-vues` | 100, 60 jours |
| Fiches déjà ouvertes | `fiches` | 200, 24 h, mises à jour derrière |

Fermer l'app ne perd rien : tout est sur le disque. Une mise à jour du site non plus. L'app installée demande aussi au
téléphone de ne pas faire le ménage dedans ([stockage.ts](../../lib/mobile/stockage.ts)). L'app et l'onglet Safari ont chacun leur stockage.

Les quatre dernières lignes sont dans le service worker ([next.config.js](../../next.config.js)), donc valables sur PC
aussi. Rien n'est téléchargé d'avance. Tout garder en grand pèserait environ 130 Mo pour 800 titres.
Contrôle : `check-copie-profil.ts`. Banc : `mobile-copie.mjs`, sur un build.

## Le reste

- N'animer que `transform`, `scale` et `opacity`.
- Fenêtres chargées à la première ouverture (`dynamic` + `useMountedOnce`).
- Images à la taille affichée, via `lib/images/imgProxy.ts`.
- **Lumières d'ambiance** : au doigt, `AmbiantLeger` copie la vidéo en 16×9 pixels dix fois par
  seconde, et l'agrandissement fait le flou. En plein écran couché, `AmbiantBandes` copie à chaque
  image de la vidéo et s'arrête en pause ou quand l'image remplit l'écran. Il repeint aussi l'image
  elle-même, pour qu'elle change avec les bandes ; si le téléphone ne suit pas (12 ms par image, ou une
  sur cinq manquée), il ne garde que les bandes. Coût : `SEUL=cadence node tools/browser-check/mobile-lecteur.mjs`.
- **Lumières sur Android** ([lumieresDouces.ts](../../lib/player/lumieresDouces.ts)) : la vidéo est lue cinq fois par
  seconde au plus, une fois pour toutes les lumières. Page morte pendant une lecture : 30 jours de lumières tirées de
  l'image de l'épisode, sans lire la vidéo. Ça n'a pas suffi pour la Lenovo : essais `?essai=0..5` en cours
  ([essaiLecteur.ts](../../lib/player/essaiLecteur.ts)). Toute nouvelle lecture de la vidéo passe par `pixels()`.
- **Pendant un geste, écrire sur les éléments qui bougent**, jamais une variable CSS sur leur conteneur :
  tout ce qui est dedans serait recalculé (`lib/player/zoomPlein.ts`).
- **Pas d'iframe agrandi puis réduit** (le ×200 qui cache l'interface de YouTube sur
  PC) : 70 000 px de large, et Safari ferme la page. Au doigt : largeur normale,
  trois fois la hauteur, centré dans un cadre qui coupe.
- **Un état « au doigt » part de `null`, pas de `false`** : sinon les effets du
  premier rendu se croient sur PC et lancent ce qu'on voulait éviter.
- Pas de `:has()` sur `body` : Safari revalide toute la page à chaque mutation.
