# Lecture rapide — plan (15/12/2026)

But : la 1re image **sans attente perceptible** après le clic, **sans perdre en
qualité**, sur tous les lecteurs. Tout se met au point dans le banc
(`/fr/lab/lecture`, nouvel **étage 5**) ; rien ne touche le site avant que les
mesures le justifient et que Luc dise oui.

## Règles du chantier

1. **Zéro perte de qualité.** La variante choisie à l'étage 5 doit être au moins
   celle de l'étage 3 (le banc la note : « qualité : 1080p »). Pas de départ en
   basse qualité, pas d'image floue, pas de plancher abaissé. On rend la MÊME
   qualité plus vite.
2. Survol → préchargement **d'un seul épisode à la fois**, après 80 ms de survol.
3. Toutes les requêtes indépendantes partent **ensemble**.
4. Ce qui est chargé est gardé **en mémoire** et **réutilisé tel quel** au clic
   (le banc compte « servi depuis la chauffe » par fichier).
5. Préchargement **annulé** dès qu'il devient inutile ; il s'arrête au 1er segment.
6. Mesures **par lecteur** (frembed, megaplay, ansembed, anizone, vidmoly),
   épisodes jamais ouverts, médiane de plusieurs essais.
7. **On respecte les limites des hébergeurs** : on réduit et on étale nos
   requêtes, on lit leurs 429 (`Retry-After`). Pas de rotation d'IP ni de faux
   en-têtes pour passer sous un blocage. C'est ce qui garde les lecteurs vivants
   (ansembed : faux 404 après ~150 requêtes par IP).

## Où part le temps aujourd'hui (étage 3, à froid, ms depuis le clic)

| Lecteur | carte | /source | ensuite | 1re image | goulot |
| --- | --: | --: | --- | --: | --- |
| frembed | 546 | 889 | 1er segment 1 508 ms à lui seul | 2 744 | débit de l'hôte sur un gros segment 1080p |
| megaplay | 221 | 774 | playlist via notre proxy 696, segment 586 | 2 121 | /source + proxy |
| ansembed | 164 | 611 | extraction 200, manifeste lu 2 fois | 1 458 | série |
| anizone | 176 | (carte) | son puis image, l'un après l'autre | 1 708 | série |

Tout est **en série** : carte → /source → extraction → manifeste → playlist →
segment. Le lecteur lui-même (Vidstack, configHls) ne coûte rien de mesurable.

## Phase 0 — Mesurer ce qu'on ne voit pas encore (avant toute optimisation)

- **Latence ou débit ?** Pour chaque requête : DNS, connexion TCP/QUIC, TLS,
  attente de la 1re réponse (TTFB), téléchargement, taille et protocole
  (HTTP/1.1, 2 ou 3). Lus par le pilote CDP (`Network.responseReceived` →
  `timing`), qui les voit même quand l'hôte ne les expose pas à la page
  (`Timing-Allow-Origin`). Un segment lent par latence se soigne par
  le parallèle ; un segment lent par débit, par le streaming progressif ou le
  découpage.
- **Server-Timing sur `/source`** : Redis, Turso, extraction, région de la
  fonction. On saura si les 300-600 ms sont du réseau, un démarrage à froid ou
  du calcul.
- **Qualité choisie** et **segment de test de débit** : vérifier si hls.js
  télécharge un segment basse qualité juste pour mesurer le débit (`testBandwidth`).
  Si oui, c'est un téléchargement perdu à chaque lecture, sur le site aussi.
- **Comportement des hôtes** : acceptent-ils les requêtes par plage (`Range`) ?
  Combien de connexions parallèles ? Où sont leurs serveurs (TTFB depuis Paris) ?
  frembed a-t-il plusieurs miroirs ? Mesure ponctuelle, quelques requêtes.

## Phase 1 — Étage 5 : tout avant le clic, tout en parallèle (banc)

1. **Intention** : survol de 80 ms, puis appui (≈100 ms avant le clic) ; sur
   téléphone, le toucher. Un nouveau survol annule le précédent ; sortie sans
   clic → annulation après 1,5 s ; onglet caché → annulation.
2. **Préconnexion au survol** (`preconnect` + `dns-prefetch`) vers le domaine
   du lecteur survolé (ansembed, anizone, proxy, domaine frembed du moment),
   avant même que /source réponde. Aujourd'hui le site ne la pose qu'une fois
   l'adresse du flux connue (`preconnectOrigin` dans warmStream). Aucun
   téléchargement. Le navigateur garde ensuite la connexion (HTTP/2-3) pour
   manifeste et segments : ne jamais casser cette réutilisation (même
   `credentials`, même mode CORS que le lecteur, sinon Chrome ouvre une
   seconde connexion).
3. **Carte et `/source` en même temps.**
4. **Adresses devinées en parallèle du manifeste** (une erreur = une petite
   requête perdue, jamais une panne) :
   - frembed : `video/index.m3u8`, `init.mp4`, `00001.m4s`, piste audio — tout
     se lit dans le chemin du master : 4 allers-retours → 1 ;
   - ansembed/vidmoly : la playlist `…_n/index-v1-a1.m3u8` se lit dans le master ;
   - anizone : `playlist.m3u8` + `00000.ts` son ET image (le script de tête du site).
5. **Chauffe hls.js** (`startFragPrefetch`) pour ce qui ne se devine pas, **à la
   qualité que prendra le vrai lecteur** (même config, même plancher).
6. **Mémoire partagée** : une requête en cours est partagée, pas relancée ; le
   vrai lecteur lit la mémoire d'abord (le site a déjà `loaderMemoire` pour les
   manifestes, on l'étend aux segments).
7. **vidmoly : un seul manifeste** (celui de l'extraction).
8. **Repli VF** quand la carte dit la VO absente.

## Phase 2 — La même qualité, plus vite (banc)

9. **Streaming progressif** (`progressive: true` d'hls.js, avec le chargeur
   fetch) : la vidéo se décode PENDANT le téléchargement du segment, pas après.
   frembed : la 1re image après le premier morceau au lieu des 1,5 s du segment
   entier. Même fichier, même qualité. Option dite expérimentale chez hls.js :
   à mesurer et à éprouver (sous-titres, pistes audio).
10. **Segment découpé en plages parallèles** si l'hôte accepte `Range` et bride
    par connexion : 2-3 morceaux à la fois, recollés. Même octets, plus vite.
    Seulement si la phase 0 montre un bridage par connexion.
11. **Tampon court jusqu'à la 1re image** : le 2e segment ne part qu'après, il
    ne vole pas la bande passante du 1er. Le tampon normal revient ensuite.
12. **Course au manifeste** : quand plusieurs lecteurs ont l'épisode dans la
    langue voulue, demander leurs manifestes (quelques Ko) et prendre le plus
    rapide à répondre. Aucun segment en double.
13. **Relance d'un segment trop lent** : si le 1er segment n'a pas commencé
    après X ms (CDN rotatif de megaplay), une seconde requête part ; la première
    arrivée gagne, l'autre est annulée.
14. **Adopter l'instance de chauffe** : Vidstack reprend l'instance hls.js déjà
    chaude (rien à relire, débit déjà estimé).
15. **Image décodée avant le clic** : une `<video>` cachée décode la 1re image
    au survol ; au clic elle est déplacée dans la page (son tampon suit). Seule
    voie vers un vrai 0 ms. Dépend de ce que Vidstack accepte.

## Phase 3 — Accès plus rapide aux serveurs (côté serveur)

16. **Plus de `/source`** : les copies des lecteurs (ep_hosts, player_map) mettent
    l'adresse dans la carte pour plus de lecteurs. megaplay en tête si son
    adresse est stable assez longtemps.
17. **`/source` au plus près** : cache court au bord (Cloudflare) par épisode, et
    lecture directe de Redis sans passer par Turso sur le chemin chaud.
18. **Proxy megaplay** : playlists en cache au bord (TTL court), segments en
    cache longue durée (immuables). Vérifier si seuls les manifestes ont besoin
    du proxy (CORS) : segments en direct = un saut de moins et moins de
    requêtes Worker.
19. **Bord chauffé pour les nouveautés** : quand la veille voit sortir un épisode
    populaire, elle demande une fois son 1er segment par le proxy ; le premier
    visiteur le trouve déjà au bord. Budget borné (quota Worker).
20. **Early Hints (103)** sur la page de lecture : préconnexion aux hôtes vidéo
    avant même le HTML.
21. **Hôte le plus rapide pour CE visiteur** : la mémoire de performances
    (`aniscroll:serverPerf`) retient le TTFB réel par hôte et départage les
    lecteurs de même langue.

## Rester sous les limites (et donc rester servis)

| Qui | Limite connue | Ce que le plan fait |
| --- | --- | --- |
| ansembed | ~150 req/qq min par IP → faux 404 | extraction dans le navigateur du visiteur (sa propre IP) ; un survol = 1 épisode ; plafond de chauffes par minute |
| megaplay | 429 si on insiste | lire `Retry-After`, cache au bord, aucune relance en rafale |
| Worker Cloudflare | requêtes par jour | segments direct si possible, cache au bord, chauffe des nouveautés bornée |
| Vercel (/source) | Fluid CPU par mois | plus d'adresses dans la carte, cache au bord ; un survol annulé ne relance rien |
| Upstash / Turso | commandes / lignes lues | aucune nouvelle requête de masse ; les ajouts passent par query-cost.mjs |

## Critères de réussite

- Survol ≥ 300 ms puis clic : 1re image **< 300 ms** (médiane) sur chaque lecteur.
- Clic sec, sans survol : **−40 %** par rapport à l'étage 3.
- Qualité ≥ étage 3 sur 100 % des essais.
- Survol sans clic : au plus 1 épisode chargé, ≤ 1 segment par piste.

## État au 15/12/2026 (soir)

- Phase 0 faite (pilote CDP) ; phase 1 faite au banc (étage 5, chaîne du site au survol) :
  survol 1 s → 0,86-1,2 s, survol 300 ms → 1,06-1,54 s, en 1080p (étage 3 : 1,5-4,6 s).
  Détail et chiffres : devlog/player.md.
- Constats qui réorientent : frembed est limité par le DÉBIT (segment de 15,5 Mo), pas par
  son serveur ; /source à froid (0,7-2 s) est le premier poste dès que le survol est court ;
  ansembed est en HTTP/1.1.
- **22. anizone part en 720p** quand `natifHaut()` lit une estimation de connexion basse
  (`navigator.connection.downlink`, une fois par page, grossière au chargement). Proposition :
  décider sur le débit RÉELLEMENT mesuré (`aniscroll:hlsBandwidth`) et ne lire `downlink`
  qu'à défaut. Touche au site : décision de Luc.
- 22 tranché par Luc (« prend la meilleure qualité ») : anizone toujours en haut, sauf
  économie de données (814612dd).
- Phase 3 (« prends le plus rapide ») : Server-Timing détaillé par étape dans /source
  (cache, limiteur, verrou, chaque appel des résolveurs), puis :
  - catalogue frembed : 3 allers-retours Turso en série → 1 (plus de CREATE TABLE) :
    199 → 25 ms ;
  - ansembed : un repère « inconnu:lien » de la copie (69 % des panneaux en ont) dont
    l'adresse est déjà dans `as_lien` prend le chemin rapide (HEAD, comme un vivant) au
    lieu de panneau + lien.php par le Worker (217 + 347 ms) ;
  - écarté : deviner la variante frembed pour la sonder en parallèle (`video-N`, N dépend
    des pistes : il faudrait sonder plusieurs adresses sur un CDN qui limite) ;
  - restent incompressibles côté serveur : api-frembed + sonde du master (~200-300 ms),
    page + extraction megaplay (~500 ms).
- Banc : « vidéo à froid » ouvre désormais un épisode JAMAIS ouvert avec ce lecteur (le
  cache HTTP des CDN et /source côté serveur ne se vident pas depuis une page).

## Diagnostic du 15/12/2026 (nuit) — clic sec, profil neuf, épisodes jamais ouverts

1re image affichée, ms après le clic (étage 5 sans survol = pire cas) : frembed 1616-2174,
ansembed 1722-2620, vidmoly 1423 (900p), megaplay 1696-3105 (une fois rien en 30 s),
anizone 700. Fichiers bruts : scratchpad de session (diag-sec.txt, diag-mega.txt).

| # | Problème | Lecteurs | Coût mesuré | Piste |
| --- | --- | --- | --- | --- |
| D1 | /source sur le chemin critique | frembed, ansembed, megaplay | 600-1830 ms | voir D1a-c |
| D1a | frembed : API + sonde master + sonde variante en série | frembed | ~370 ms serveur | l'adresse est STABLE (premium-m9wj07 identique à des heures d'écart) : la garder en base et la mettre dans la carte → 0 |
| D1b | ansembed : repère non résolu → panneau + lien.php par le Worker | ansembed | 300-1400 ms | remplir as_lien (Worker, accord de Luc) |
| D1c | coût fixe d'un appel : Cloudflare → Vercel (cdg1) → fonction (dub1) | tous | ~200 ms (HIT Cloudflare : 58 ms) | rien de simple |
| D2 | /source part EN PLUS de la carte qui a déjà l'adresse | anizone, vidmoly, ansembed | 0 ms gagné, 1 invocation perdue | attendre la carte ≤ 150 ms (déjà fait par lanceLecture, pas par resolveSource) |
| D3 | carte froide (bord vide) | tous | 40-540 ms | — |
| D4 | CDN vmpx/vmptp en HTTP/1.1 : chaque connexion neuve DNS+TCP+TLS | ansembed, vidmoly | ~180 ms par connexion, master 200-450 ms | les mêmes hôtes reviennent (prx-1566-ant-r.vmpx.online ×3) : les mémoriser et les ouvrir à l'approche |
| D5 | 1er segment frembed : 5,7 Mo d'un bloc (1080p), non progressif | frembed | 0,8-1,3 s | aucun sans perte de qualité : seulement partir plus tôt (survol) |
| D6 | segment megaplay par notre Worker (nekotube) | megaplay | 200-1970 ms | — |
| D7 | 400 ms entre « flux prêt » et le lecteur (frembed Frieren 12) | banc | 50-400 ms | à instrumenter |
| D8 | warmChain lançait le candidat suivant après un lecteur prouvé | site | 1 /source + 1 segment | corrigé (d72d8282) |
| D9 | la fiche préchauffait anizone sans HLS natif | site | chauffe perdue | corrigé (64dbced2) |

### Suites (15/12/2026, après-midi) — Luc : « vasy » pour A, C, D, E ; B attend son accord

- **A (D1a)** : table `frembed_ep` (lib/db/frembedEp.ts) — la réponse /source
  frembed SANS les manifestes, gardée 2 jours (le domaine du CDN tourne),
  écrite par /source, lue par la carte (une ligne, clé primaire) et ajoutée à
  la carte déjà en Redis. `ep_hosts` ne gardait que des verdicts, jamais
  d'adresse. Un flux direct de la carte qui ne joue pas redemande /source une
  fois. Banc étage 5, survol 300 ms : Frieren ép. 18 sans adresse 1752 ms
  (/source 807 ms), ép. 19 avec 1517 ms, **aucun /source** ; le reste est le
  1er segment vidéo (3,5-6 Mo, ~1 s), D5.
- **D (D2)** : `resolveSource` et la page de lecture attendent la carte en
  vol 150 ms au plus avant /source. anizone ép. 20 : 428 ms (700 avant),
  ansembed Death Note ép. 6 : 675 ms (1722-2620 au diagnostic), zéro /source.
- **C (D4)** : les 4 derniers CDN ansembed/vidmoly vus (localStorage
  `aniscroll:cdn-vus`) préconnectés à la fiche et au survol. Invisible au banc
  (profil neuf à chaque essai) : ne sert qu'au visiteur qui revient.
- **D1b, partie sans Worker** (972c1345) : la carte lit aussi as_lien pour
  les repères « inconnu » (même batch, 7-11 lignes). Frieren ép. 1 auto, survol
  ~60 ms : 1581 → 596-873 ms, aucun /source. Couverture faible : seuls les
  épisodes déjà ouverts ont leur adresse (Frieren 1, 7, 9 ; AoT 10) — le reste
  est B. Les cartes déjà en Redis ne la voient qu'à leur relecture (≤ 6 h).
- **Début de segment seul** (Luc : « réduit un max la taille du segment
  récupéré en amont », 347a3697 + 84ed402d + e7ca90c7) : en lecture
  progressive d'un CDN direct (ansembed, vidmoly), la fiche ne prend que 3 s
  (débit du master, requête Range) et la vidéo cachée garde 3 s de tampon ; la
  suite du même segment part au clic. Frieren ép. 1 : 10,3 Mo → 1,8 Mo avant le
  clic, 1re image 176-186 ms, lecture continue sur 10 s sans arrêt
  (`APRES=10000` de clic-video.mjs). Piège : `Content-Range` n'est pas lisible
  en CORS chez vmptp, se fier au 206. frembed (fMP4 d'un bloc) et megaplay
  (Worker) inchangés.
- **B** : le cron existe (`apprendre.mjs`, job `adresses` d'anime-sama-parite,
  2 800 adresses par nuit, les plus populaires d'abord), posé le 14/12 et jamais
  encore exécuté au 15/12 ; 39 433 repères sans adresse, ~14 nuits.
- **B lancé à la main le 15/12** (Luc : « procède à B ») : 479 adresses
  apprises sur 484 demandes (titres populaires d'abord), puis arrêt seul sur
  5 refus d'anime-sama ; reste ~43 000, le passage de la nuit reprend.
- **frembed : master dans la carte** (44cb6fdc + b33daffb) : frembed_ep garde
  les manifestes ≤ 4 Ko (le master), semés dans hlsPreload par sourceCarte ; et
  une ligne frembed_ep suffit même hors frembed_catalog (Frieren passe par les
  sondes). Frieren VO, survol 300 ms : 1752 (sans adresse) → 1517 (adresse) →
  **1071 ms** ; le segment part dès le survol. Reste le 1er segment fMP4 (6 Mo,
  ~1,1 s, non progressif).
- **Carte froide** : Server-Timing sur availability. Fonction froide : app
  125 ms (redis 55, base 64) mais 1 015 ms reçus ; chaude 225 ms. Les 1,3 s vues
  au geste réel = démarrage à froid sur dev (peu de trafic), pas notre code.
- **E (D7)** : c'était le code de BancVidstack, chargé seulement au rendu.
  Demandé dès l'ouverture de la page : « flux prêt » → « vidstack : prêt »
  = 7-9 ms. Le site précharge déjà le sien (preloadPlayerCode).

## Ordre

Phase 0 → Phase 1 (mesure) → Phase 2 point par point (une case à cocher
chacun, gain mesuré seul) → Phase 3 (avec Luc : touche au serveur et aux
quotas) → report sur le site, à part, avec son accord.

## Suite du 16/12/2026 — frembed, vidmoly, ansembed (Luc : « optimise encore bcp »)

Base remplie d'abord (veille des lecteurs sur les ép. 1-3 des 15 titres du banc :
ep_hosts, frembed_ep, as_lien). Banc étage 5, survol 300 ms, profil neuf, 1re image en ms
après le clic, médiane sur 5 titres :

| Lecteur | avant | après | quoi |
| --- | --: | --: | --- |
| vidmoly | 1 661 (847-2 446) | 480 (222-812) | adresses devinées |
| ansembed | 812 (608-858) | 433 (344-1 002) | adresses devinées |
| frembed | ~1 380 (881-1 484, hors CDN lent) | 1 043 (688-1 373) | inchangé : débit |

- **Adresses devinées** (`devineVmpx`, sourcePrefetch) : sur vmpx, vmptp et vmbox
  (nginx-vod), master, playlist et segments partagent dossier et jeton ; la playlist de la
  1re qualité de la liste et 1 Mo du 1er segment partent AVEC le master. Deviner faux =
  une petite requête perdue.
- **frembed** : le mode progressif n'avance pas l'image (segment fMP4 d'un bloc, image
  après le dernier octet, vérifié au banc avec `LS='{"aniscroll:hlsProgressive":"1"}'`) ;
  3 plages parallèles = même temps (840-1 460 contre 840-970 ms) : limité par le débit de
  la ligne. Reste à partir plus tôt. Le CDN (free.finepulfe.xyz) a parfois 2,5-4,6 s
  d'attente par requête : rien à faire côté client, sinon un autre lecteur en auto.
- **Segment tiré deux fois** : hors progressif, le lecteur n'attendait la chauffe que 6 s
  puis retéléchargeait le segment à côté d'elle (8,5 Mo ×2, 1re image à 28 s). Il attend
  désormais tant que des octets arrivent.
- **Auto, étage 5** : le suivant part après 1 s de silence (2,5 s) ; pas encore sur le site.
- Ouvert : vidmoly, la vidéo cachée n'a parfois pas décodé ses ~750 Ko de début (3,7 s de
  vidéo, image-clé comprise, vérifié à ffprobe) et attendait la suite au clic ; non
  reproduit depuis les adresses devinées. Avec le lecteur imposé et la piste son : la
  chauffe frembed a pris audio_1, le lecteur sans vidéo cachée audio_0.

## Suite du 19/12/2026 — l'étage 5 est sur le site (dev)

Porté : moteur commun, doute à 1 s, intention à 80 ms, abandon, page de lecture qui suit la chaîne,
épisode suivant avec replis. Chiffres et essais retirés : `devlog/player.md`, 19/12/2026.

Ouvert :
- liste des épisodes de la fiche : 0,75 à 1,1 s, encore au-dessus de l'accueil certains jours ;
- megaplay : le 429 de son CDN à notre Worker ; on bascule plus vite, on ne le répare pas ;
- à mesurer une fois leurs copies locales finies : ansembed, anizone.
- non testés : watch party, Firefox.
- reprise à une position gardée : causes et corrections dans `devlog/player.md`, 19/12/2026 (soir).
