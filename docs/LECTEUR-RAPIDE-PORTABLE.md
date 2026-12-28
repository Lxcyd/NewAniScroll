# Rendre un lecteur vidéo instantané — méthode portable

Écrit pour : un agent (Claude) qui doit faire la même chose sur un autre site de
streaming (HLS, lecteurs tiers, plusieurs hébergeurs par épisode). Tiré du chantier
AniScroll de décembre 2026 (détail local : docs/LECTURE-RAPIDE-PLAN.md,
devlog/player.md). Les chiffres sont ceux d'AniScroll ; refais les tiens.

**Résultat obtenu :** 1re image après le clic passée de 1,5-4,6 s à **0,2-0,5 s**
(survol de 300 ms avant le clic), **même qualité (1080p)**, sans charge
supplémentaire notable pour les hébergeurs.

---

## 0. Règles non négociables (à poser avant de toucher au code)

1. **Zéro perte de qualité.** Pas de démarrage en basse définition, pas d'image floue,
   pas de plancher de qualité abaissé. On sert la même qualité, plus tôt. Mesure la
   qualité à chaque essai (hauteur de la variante choisie).
2. **Respecter les hébergeurs.** Pas de rotation d'IP, pas de faux en-têtes pour passer
   un blocage, lire les 429 (`Retry-After`). Un hébergeur qui se fâche rend des faux
   404 (vu : ~150 requêtes par IP en quelques minutes → « vidéo introuvable » partout).
3. **Un seul épisode préchargé à la fois**, et seulement le début.
4. **Rien sur le site avant le banc.** Tout se met au point sur une page de test isolée,
   puis passe au site avec l'accord du propriétaire.
5. **Coût serveur borné.** Chaque appel à ta fonction serverless se paie (CPU, quota).
   L'objectif est d'en faire MOINS, pas plus.

## 1. Mesurer d'abord : construire un banc

Sans banc, tu optimises des impressions. Il te faut :

- **Une page de test** (`/lab/lecture` chez nous) qui joue un épisode par lecteur avec
  plusieurs « étages » : 0 = lecteur nu, … , N = toute la chaîne optimisée. Chaque étage
  affiche une chronologie : clic → carte → source → master → playlist → 1er segment →
  1re image, et la qualité obtenue.
- **Un pilote CDP** (Chrome DevTools Protocol, sans dépendance : WebSocket vers
  `--remote-debugging-port`) qui :
  - ouvre un **profil neuf** à chaque essai (sinon le cache HTTP ment) ;
  - lit `Network.responseReceived` → `timing` (DNS, TCP, TLS, TTFB, téléchargement,
    protocole HTTP/1.1-2-3) : il voit ces temps même quand l'hôte n'envoie pas
    `Timing-Allow-Origin` ;
  - **réécrit l'User-Agent** (« HeadlessChrome » est bloqué par les WAF) ;
  - simule survol, appui, clic ; mesure la 1re image par `requestVideoFrameCallback`
    ou `currentTime > 0` + `readyState ≥ 2` ;
  - **chauffe le GPU** sur une page neutre avant de mesurer (sinon +600 ms de shaders
    au 1er affichage d'un profil neuf).
- **Épisodes jamais ouverts** pour la mesure « à froid » : les caches côté serveur et
  CDN ne se vident pas depuis la page.
- **Médiane de 5 essais**, par lecteur. Une moyenne mélange des populations
  (CDN rapide / lent) et ne veut rien dire.
- `Server-Timing` détaillé sur ta route serveur (cache, base, chaque appel externe) :
  tu sauras si 600 ms sont du réseau, un démarrage à froid ou du calcul.

**Question à trancher pour chaque lecteur : latence ou débit ?**
- Lent par latence (beaucoup d'allers-retours, TTFB) → paralléliser, deviner,
  précharger.
- Lent par débit (gros 1er segment, ex. 6-15 Mo en fMP4 1080p) → seul « partir plus
  tôt » aide ; découper en plages ou passer en progressif ne gagne rien si la ligne
  est saturée (vérifié).

## 2. La chaîne type et où part le temps

```
clic → carte des lecteurs (qui a l'épisode ?) → /source (extraction de l'adresse)
     → master.m3u8 → playlist de la variante → 1er segment → décodage → 1re image
```

Tout est **en série** au départ. Mesuré chez nous : 1,4-2,7 s, dont 0,6-1,8 s de
`/source` (fonction serverless à froid + extraction chez l'hébergeur). Le lecteur
(Vidstack, hls.js) ne coûte rien de mesurable.

## 3. Les gestes, du plus rentable au plus délicat

### 3.1 Supprimer l'appel serveur : l'adresse est déjà connue

Le gain le plus gros, et il **réduit** le coût serveur.

- Tiens une **carte des lecteurs en base** : (titre, épisode, lecteur, langue) →
  `ok`/`absent` + **adresse** quand elle est stable (CDN avec jeton long, uuid).
- Remplis-la **hors du site** : des copies nocturnes du catalogue des sources (leurs
  index, sitemaps, pages catalogue), plus une veille qui sonde les épisodes un à un
  (voir §5). Jamais depuis le trafic des visiteurs.
- La page de l'épisode reçoit la carte (un seul aller-retour, en cache au bord) ; si
  l'adresse y est, **pas de `/source`**. Sinon, attendre la carte en vol **150 ms au
  plus** avant de lancer `/source` (sinon on paie les deux).
- Mets le **master lui-même** (≤ 4 Ko) dans la carte quand il est stable : un
  aller-retour de moins.

Mesuré : anizone 700 → 428 ms, ansembed 1 722-2 620 → 675 ms, frembed 1 752 → 1 071 ms,
zéro `/source`.

### 3.2 Précharger à l'intention, pas au chargement de la page

- **Survol 80 ms** d'un bouton « regarder » / d'une vignette d'épisode → on commence.
  Appui (pointerdown, ~100 ms avant le clic) et toucher sur mobile comptent aussi.
- Un nouveau survol **annule** le précédent ; sortie sans clic → annulation après
  1,5 s ; onglet caché → annulation. Toujours un seul épisode en vol.
- Le préchargement s'arrête au **début du 1er segment** (voir 3.5).

### 3.3 Tout ce qui est indépendant part ensemble

- `preconnect` + `dns-prefetch` vers le domaine du lecteur **dès le survol**, avant
  même de connaître l'adresse du flux. Mémorise les derniers CDN vus
  (`localStorage`) et ouvre-les à l'approche : sur un CDN en HTTP/1.1 chaque
  connexion neuve coûte ~180 ms (DNS+TCP+TLS).
- Ne casse jamais la réutilisation de connexion : mêmes `credentials`, même mode CORS
  que le lecteur, sinon Chrome ouvre une seconde connexion.
- Carte et `/source` en parallèle quand l'adresse n'est pas dans la carte.

### 3.4 Deviner les adresses au lieu de les lire

Beaucoup de CDN vidéo (nginx-vod et dérivés) dérivent playlist et segments du chemin
du master : même dossier, même jeton. Exemple :

```
master : https://cdn/hls/<jeton>/<id>/master.m3u8
devine : https://cdn/hls/<jeton>/<id>/index-v1-a1.m3u8      (1re variante listée)
         https://cdn/hls/<jeton>/<id>/seg-1-v1-a1.ts           (1er segment)
```

Lance master, playlist devinée et début du 1er segment **en même temps**. Deviner faux
= une petite requête perdue, jamais une panne : le lecteur suit ensuite le vrai master.
Mesuré : vidmoly 1 661 → 480 ms, ansembed 812 → 433 ms. N'essaie pas de deviner ce qui
dépend des pistes (`video-N`) : il faudrait sonder plusieurs adresses sur un CDN qui
limite.

### 3.5 Prendre seulement le début du 1er segment

- Requête `Range: bytes=0-N` sur le 1er segment, N = ~3 s de vidéo au débit annoncé
  par le master (`BANDWIDTH`). Chez nous : 10,3 Mo → 1,8 Mo avant le clic.
- Au clic, la suite du **même** segment part (`Range: bytes=N-`), recollée.
- Piège : `Content-Range` est souvent illisible en CORS. Fie-toi au statut **206**.
- Ne marche qu'en lecture progressive d'un TS/fMP4 découpable ; un fMP4 d'un bloc
  (image visible seulement au dernier octet) ne gagne rien.

### 3.6 Mémoire partagée entre chauffe et lecteur

- Ce que la chauffe a téléchargé est **réutilisé tel quel** par le vrai lecteur : un
  chargeur hls.js personnalisé (`loader`/`fLoader`) lit une mémoire
  `Map<url, Promise<ArrayBuffer>>` avant le réseau.
- Une requête **en cours** est partagée, pas relancée.
- Piège vécu : le lecteur n'attendait la chauffe que 6 s puis retéléchargeait le
  segment à côté (8,5 Mo ×2, 1re image à 28 s). Règle : **attendre tant que des octets
  arrivent**, abandonner seulement sur un vrai silence.
- Compte au banc « servi depuis la chauffe » par fichier.
- Chauffe à la **qualité que prendra le vrai lecteur** (même config hls.js, même
  plancher, même estimation de débit), sinon tu chauffes un segment inutile.

### 3.7 La vidéo cachée reprise telle quelle (le vrai « 0 ms »)

Idée : au survol (ou à l'ouverture de la fiche), monter un `<video>` **caché et muet**
avec son instance hls.js, le laisser décoder la 1re image et s'arrêter en pause. Au clic,
ce **même élément** (avec son tampon et son hls.js) est donné au lecteur de la page.

Comment, avec Vidstack (vérifié en 1.9.8, à revoir à chaque version) :
- React crée le `<video>` par `document.createElement('video')` : on intercepte cet
  appel une fois et on rend l'élément gardé ;
- `SourceSelection` ne recharge pas une source égale à `provider.currentSrc` : on la lui
  annonce, puis on **rejoue** les événements qu'il a manqués (`loadstart`,
  `loadedmetadata`, `canplay`…) ;
- **piège du « direct »** : si tu rejoues la reprise avant que la durée MSE soit posée,
  Vidstack lit `duration = Infinity`, se croit en direct et saute à « fin − 30 s ».
  Attendre `duration` finie **et** `seekable.length > 0` avant de rejouer. Vérifie au
  banc la **position** après le clic, pas seulement la 1re image.
- Une seule vidéo gardée à la fois, détruite après 10 min ou au survol d'un autre
  épisode ; un interrupteur `localStorage` rend l'ancien chemin.

Mesuré : 1re image 176-186 ms après le clic (ansembed, Frieren ép. 1), lecture continue
sur 10 s.

### 3.8 Choisir le lecteur intelligemment (mode auto)

- Ordre par la carte : lecteurs `ok` d'abord, la langue voulue, puis le plus rapide
  **pour ce visiteur** (TTFB réel mémorisé par hôte).
- Ne lance pas le candidat suivant quand un lecteur a déjà prouvé qu'il joue (bug vécu :
  un `/source` et un segment perdus à chaque lecture).
- Bascule au suivant après **1 s de silence réseau**, pas après un délai fixe long.
- Repli de langue quand la carte dit la langue voulue absente.

### 3.9 Côté serveur, ce qui reste

- Cache court au bord (CDN) de `/source` par épisode ; chemin chaud en Redis, pas en
  base SQL (une base distante qui ferme la connexion après 5 s coûte ~230 ms de
  reconnexion).
- Proxy vidéo (si un hébergeur exige un Referer ou bloque le CORS) : manifestes en cache
  court, segments en cache long (immuables). Vérifie si **seuls les manifestes** ont
  besoin du proxy : segments en direct = un saut de moins et moins de requêtes facturées.
- Un hébergeur qui refuse le CORS mais pas la lecture : `<video>` natif sans
  `crossorigin` (Safari/Chrome lisent le HLS natif), master en `blob:` — pas Firefox.

## 4. Ce qui n'a PAS marché (ne pas refaire)

| Essai | Pourquoi c'est inutile |
| --- | --- |
| hls.js `progressive: true` sur un fMP4 d'un bloc | l'image n'apparaît qu'au dernier octet du segment |
| 3 requêtes `Range` parallèles sur un gros segment | même temps : limité par la ligne, pas par connexion |
| Démarrer en basse qualité puis monter | interdit (règle 1), et l'œil le voit |
| Deviner une variante qui dépend des pistes | plusieurs sondes sur un CDN qui limite |
| Lire `navigator.connection.downlink` pour choisir la qualité | estimation grossière au chargement : partait en 720p à tort ; utiliser le débit réellement mesuré |
| Précharger tous les épisodes visibles | quota des hébergeurs, débit du visiteur, faux 404 |

## 5. Tenir la carte des lecteurs à jour sans coût serveur

C'est ce qui rend 3.1 possible ; à construire en même temps.

- **Copies** depuis les index des sources : sitemaps avec `lastmod` (ne relire que ce qui
  a changé), pages catalogue paginées, index A-Z (souvent un composant qui charge par
  curseur : 24 titres et leur nombre d'épisodes par appel). Partir de l'index plutôt que
  chercher titre par titre : on ne cherche plus ce qui n'existe pas.
- **Veille** qui sonde chaque épisode **un à un** sur des machines gratuites (runners
  CI), jamais à travers ton site. Verdicts :
  - `ok` : le flux répond (master + playlist + 1er octet du segment) ;
  - `absent` : 404 **confirmé** : avant d'écrire un absent, un **témoin** (épisode
    connu vivant du même lecteur) doit répondre ; s'il ne répond pas, c'est le lecteur
    qui est en panne ou qui te bloque → rien n'est écrit, le lecteur passe en pause
    (5 min, 20 min, 1 h, 3 h), les autres continuent ;
  - rien : lent, 5xx, 429, ambigu.
- **Recontrôle** proportionnel à l'âge : un épisode récent change (lecteurs qui
  arrivent), un vieux non. Intervalle ≈ âge/4, borné entre 6 h et 30 jours.
- **Débit par hébergeur** (concurrence + délai) et plafond d'appels par passage. Une
  machine = une tranche du catalogue (`id % N`), jamais deux sur le même titre.
- **Horloge** : les planificateurs gratuits (cron GitHub Actions) partent avec des
  heures de retard ; un cron Cloudflare Worker qui lance les tâches par
  `workflow_dispatch` est ponctuel.

## 6. Ordre de travail recommandé

1. Banc + pilote CDP, chiffres de départ par lecteur (médianes, qualité).
2. Server-Timing sur la route serveur ; latence ou débit, lecteur par lecteur.
3. 3.1 (carte avec adresses) et 3.2-3.3 (intention, parallèle) : le plus gros gain.
4. 3.4-3.6 (adresses devinées, début de segment, mémoire partagée).
5. 3.7 (vidéo cachée reprise) : le plus délicat, dépend du lecteur.
6. Report sur le site, un geste à la fois, chacun mesuré seul, avec un interrupteur
   `localStorage` pour revenir à l'ancien chemin.

## 7. Critères de réussite

- Survol ≥ 300 ms puis clic : 1re image < 300 ms (médiane) sur chaque lecteur.
- Clic sec, sans survol : −40 % par rapport au départ.
- Qualité ≥ départ sur 100 % des essais.
- Survol sans clic : au plus 1 épisode chargé, au plus 1 début de segment par piste.
- Appels serveur par lecture : en baisse, pas en hausse.
