# Durée de chaque épisode, par lecteur, remplie par la veille

Plan du 19/12/2026 (demande de Luc).

> **État au 19/12/2026 au soir : lots 1 et 2 faits, lot 3 fait au fil de l'eau.** Idée de Luc : la sonde
> qui vérifie qu'un lecteur est présent lit déjà de quoi connaître la durée. Elle l'écrit au passage.
>
> | Lecteur | Qui relève la durée | Essai |
> | --- | --- | --- |
> | frembed | la sonde, sans requête de plus | 7 / 7 |
> | ansembed, vidmoly-va | la sonde (page lue au lieu du seul en-tête) et les copies de nuit | 51 / 51 |
> | megaplay | la sonde, plus une liste de segments sur leur CDN | 13 / 13 par la route ; 60 / 60 à 1,5 page/s |
> | anizone | `seed.mjs` pour les nouveaux, `tools/anizone/durees.mjs` pour les anciens | 782 / 782 |
>
> - Le CDN de megaplay refuse au-delà d'environ 2,5 requêtes par seconde. Les durées ont donc leur propre
>   file (1,4 requête/s) : à pleine vitesse, celles qui n'entrent pas sont reportées, jamais ratées.
> - Une durée megaplay déjà relevée n'est pas relue : un fichier remplacé chez eux garderait l'ancienne
>   (lot 4, point 2, pas fait).
> - Le seuil d'écriture est d'une seconde, pas de 0,5 (troncature des pages).
> - **25/12, accord donné** : la veille repasse tout ce qui est vérifié sans durée (megaplay, frembed), et relit
>   les durées megaplay de plus de 30 jours (`tools/sondes/veille.mts`, `sansDuree`). `-f mode=tour` force un tour.
> - **Reste, sur accord de Luc** : rattrapage megaplay
>   (sinon au fil des passages de la veille), purge des anciens lecteurs et de
>   `episode_runtimes_avant_1219`, lots 4 et 5.
>
> - anizone, anciens épisodes : le cron GitHub `anizone-seed` en lit environ 420 par passage (8 par jour), et un
>   rattrapage complet tourne depuis le PC le 19/12.
>
> La suite est le plan d'origine, avec ses estimations d'avant mesure.

## 1. Ce qui existe déjà

| Brique | État |
| --- | --- |
| Table `episode_runtimes` (`mal_id`, `episode`, `lang`, `host`, `seconds`, `source`) | existe, environ 6 000 lignes : un relevé ponctuel d'août + les visiteurs |
| Route `/api/v2/runtimes/[malId]` (la saison en un appel, 6 h au CDN) | existe, en prod |
| Affichage dans la liste d'épisodes | existe : base, puis AniSkip, puis « ~24 min » d'AniList |
| Remontée par le lecteur d'un visiteur | existe, mais n'écrase pas une durée posée par nos outils |
| Remplissage automatique | **manque : c'est ce chantier** |

Pas de nouvelle table visible ni de nouvelle route : la prod profite des durées dès qu'elles sont en
base, sans release, puisqu'elle lit la même.

## 2. Ce que donne chaque lecteur (mesuré le 19/12, 2 à 4 épisodes par lecteur, depuis le PC)

| Lecteur | Où est la durée | Requêtes en plus | Précision |
| --- | --- | --: | --- |
| frembed | dans la réponse de la sonde (`manifestes`, 1re variante) | **0** | exacte |
| ansembed | dans la page d'embed (`duration`), que la copie de nuit télécharge déjà | **0** | à la seconde, tronquée |
| vidmoly-va | pareil (voembed) | **0** | à la seconde, tronquée |
| anizone | master déjà en base (`anizone_ep`), lire une variante | 1 | exacte |
| megaplay | page, `getSources`, puis `index-f1-v1-a1.m3u8` | 2 | exacte |

Aucune vidéo n'est téléchargée : on additionne les durées des segments (`#EXTINF`), du texte.

Les durées diffèrent vraiment d'un lecteur à l'autre. L'Attaque des Titans ép. 3 : 24:14 sur ansembed,
vidmoly et frembed, 24:27 sur megaplay. One Piece 1100 : 23:51 contre 24:03.

## 3. Volume et quotas

| | Épisodes disponibles en base | Requêtes à faire |
| --- | --: | --: |
| megaplay | ~134 600 | ~404 000 (page + `getSources` + manifeste) |
| frembed | ~16 000 (VF et VO = même fichier) | ~16 000 sondes |
| anizone | ~20 500 | ~20 500 |
| ansembed | ~24 400 liens vivants | 0 (copie de nuit) |
| vidmoly-va | ~91 300 liens vivants | 0 (copie de nuit) |

- **Vercel, Upstash** : aucun appel ajouté. **Worker Cloudflare** : seulement le secours déjà plafonné de la
  veille, avec le même plafond.
- **Turso, écritures** : 3,37 M sur 10 M ce mois-ci au 19/12. Au plus ~320 000 durées + ~116 000 liens,
  une seule fois. Ensuite, seules les nouveautés et les durées qui changent.
- **Turso, lectures** : la clé actuelle met `episode` avant `host`. Une saison lit donc les lignes de TOUS
  les lecteurs : 57 pour L'Attaque des Titans, ~8 000 pour One Piece une fois la table pleine. À corriger
  AVANT de remplir (lot 1).

## 4. Les lots

### Lot 1 — Préparer la table

1. Recréer `episode_runtimes` avec la clé `(mal_id, lang, host, episode)`, `WITHOUT ROWID`. Mêmes colonnes,
   donc même SQL côté prod (à vérifier sur une base de test, upsert compris). Copie, contrôle du nombre de
   lignes, puis échange des noms dans UNE transaction ; l'ancienne table est gardée sous un autre nom.
2. Nouvelle source `veille`, la plus fiable : elle écrase `oped`, `probe` et `player`. Elle n'écrit que si la
   durée change de plus de 0,5 s.
3. Ajouter la requête saison à `tools/turso/query-cost.mjs`, avec un plafond.
4. Un seul module de lecture, `tools/sondes/duree.mts` : page d'embed, manifeste, somme des segments.
   Il refuse une liste sans `#EXT-X-ENDLIST`, moins de 60 s ou plus de 4 h. Test sur des manifestes
   enregistrés, dans build-test.

### Lot 2 — Les durées gratuites

1. **frembed** : `veille.mts` lit la durée dans la réponse et écrit les deux lignes, VF et VOSTFR.
2. **ansembed, vidmoly** : les deux `copie.mjs` gardent la durée de chaque page lue dans une table
   `lien_duree (url, secondes, vu)`. Les JSON `as_panneau` et `va_page` ne changent pas de format.
3. Une projection après la copie relie lien → épisode avec les MÊMES règles que la page (`player_map`
   vérifié + décalage, `lib/db/carteLecteurs.ts`), épisodes en deux parties compris (somme).
4. Durée de page tronquée : enregistrée à +0,5 s. Sinon la moitié des visiteurs enverraient une
   « correction » inutile (seuil du site : 0,5 s).

Les copies relisent chaque lien tous les 14 jours : ces deux lecteurs se remplissent donc en deux semaines
environ, sans une requête de plus.

### Lot 3 — megaplay et anizone

1. **Au fil de l'eau** : quand la veille trouve un épisode « ok », elle lit aussi sa durée. Un échec de
   durée ne change jamais le verdict du lecteur.
2. **Rattrapage** : `tools/sondes/durees.mts`, par popularité, avec curseur, arrêt et reprise. Il prend les
   épisodes « ok » sans durée.
   - megaplay depuis le PC, avec le cadenceur existant (6 requêtes/s, ralentit au premier refus) : deux
     requêtes par épisode chez eux, soit **~12 h 30**. Une nuit et demie, ou les titres populaires d'abord.
   - Le CDN de megaplay est un autre domaine : sa limite est inconnue, on démarre doucement.
   - anizone, 1 requête par épisode. À vérifier d'abord : si son CDN accepte les machines GitHub.
3. Pas en même temps qu'une autre file du même lecteur (veille locale, lot OP/ED) : même adresse IP, même limite.

### Lot 4 — Tenir à jour

1. La durée est relue quand le verdict de l'épisode est revu (6 h à 30 jours selon son âge).
2. Un visiteur dont le lecteur annonce plus de 2 s d'écart marque la ligne « à revoir » ; la veille tranche.
   Un faux envoi ne coûte qu'une relecture.
3. Côté site, seuil d'envoi porté de 0,5 à 1,5 s.

### Lot 5 — Ce que les durées permettent ensuite

- **Mauvaise vidéo** : rapport des épisodes de moins de 60 s (le leurre de 5 s de sendvid) ou à plus de
  3 min des autres lecteurs. Une liste à relire, jamais un masquage automatique.
- **OP/ED** : le site ignore déjà un minutage mesuré sur une vidéo dont la durée a changé de plus de 10 s.
  Cette garde fonctionnera enfin partout.
- **Couverture** : pourcentage d'épisodes avec durée, par lecteur, dans les statistiques.

## 5. Ordre et contrôles

Lot 1 → lot 2 → essai du lot 3 sur 50 titres → rattrapage complet → lots 4 et 5.

| Contrôle | Attendu |
| --- | --- |
| 100 épisodes pris au hasard, durée en base contre durée du vrai lecteur dans Chrome | écart ≤ 1,5 s |
| Coût d'une saison (`queryCost`), One Piece compris | une ligne lue par épisode du lecteur choisi |
| Verdicts de la veille avant / après, mêmes titres | identiques |
| Nombre de refus megaplay pendant l'essai | pas plus qu'aujourd'hui |

Si megaplay refuse plus qu'avant, le rattrapage s'arrête et seul le fil de l'eau reste.

## 6. Limites

- Clé = identifiant MAL : un titre sans MAL n'aura pas de durée (4 des 3 000 plus populaires).
- Un lien que nos copies ne relient à aucun titre vérifié reste sans durée.
- Les lignes d'anciens lecteurs (sendvid…) et de megaplay « vf » ne sont lues par personne : à purger au
  lot 1, avec l'accord de Luc.
