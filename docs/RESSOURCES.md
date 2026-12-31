# Ressources externes d'AniScroll

Le carnet d'adresses du projet : tout ce qu'on utilise, et tout ce qu'on POURRAIT
utiliser un jour — bases de donnees, API, lecteurs, outils, jusqu'aux plus niches.
But : quand un besoin arrive (« d'ou viennent les horaires VF ? », « qui a les
chapitres des releases ? »), chercher ici avant de chercher sur le web.

Lancee le 09/10/2026 a partir de [wotaku.wiki/misc](https://wotaku.wiki/misc),
de l'analyse de reanime.to et ani.pm, et du code du site.

**Legende** — ✅ utilise (fichier entre crochets) · 🧪 essaye / partiel ·
⏳ pas encore utilise · ☠️ mort ou retire · ⚖️ risque juridique (contenu sous
droits, DMCA deja vu) · 🔑 cle / compte requis · 🐢 limite de debit severe.

> L'etat des LECTEURS (frembed, megaplay…) ne se lit PAS ici : la seule source
> est [lib/lecteurs.json](../lib/lecteurs.json). Ce fichier ne fait que les citer.

> Les URLs marquees « a verifier » sont citees de memoire et n'ont pas ete
> ouvertes au moment de l'ecriture. Corriger la ligne quand on s'en sert.

---

## 1. Bases de donnees anime / manga

| Site | Ce qu'il apporte | Acces | Chez nous |
| --- | --- | --- | --- |
| [AniList](https://anilist.co) | Base principale : titres, genres, tags, relations, saisons, listes utilisateurs, trailers | API GraphQL `graphql.anilist.co`, 30 points/min (en-tête mesuré le 24/11/2026) ; depuis le 23/11/2026 chaque champ racine, alias compris, coûte 1 point, plus une limite par jeton 🐢 | ✅ partout [lib/anilist/] |
| [MyAnimeList](https://myanimelist.net) | Notes, classement, notes PAR EPISODE | Via Jikan (non officiel) ; API officielle v2 🔑 | ✅ via Jikan [onglet Scores] |
| [Jikan](https://jikan.moe) | API REST non officielle de MAL, sans cle | `api.jikan.moe/v4`, 3 req/s, 60/min 🐢 | ✅ [lib/…, score-grid] |
| [AniDB](https://anidb.net) | La base la plus fine sur les EPISODES : specials, recaps, ep 0, types « credits » (OP/ED), fichiers par release (hash ed2k) | API HTTP/UDP 🔑, bannit vite 🐢 | ⏳ — cf. anime-lists ci-dessous |
| [Kitsu](https://kitsu.app) | Base alternative, episodes avec vignettes | API JSON:API publique | ⏳ |
| [Anime-Planet](https://www.anime-planet.com) | Recos, tags, base doubleurs | Pas d'API (scrape) | ⏳ |
| [aniSearch](https://www.anisearch.com) | Base allemande tres complete, titres DE/FR | Scrape | ⏳ |
| [Anime News Network Encyclopedia](https://www.animenewsnetwork.com/encyclopedia/) | Staff, casting, sorties, licences | API XML publique (`cdn.animenewsnetwork.com/encyclopedia/api.xml`) | ⏳ |
| [Shikimori](https://shikimori.one) | Base russe, API complete, ids MAL | API REST publique | ⏳ (a verifier) |
| [Bangumi](https://bgm.tv) | Base chinoise, ids utilises par anitabi | API publique `api.bgm.tv` | ⏳ |
| [Annict](https://annict.com) | Base japonaise, episodes, horaires TV JP | API GraphQL 🔑 | ⏳ |
| [Kurozora](https://kurozora.app), [NeoApo](https://neoapo.com) | Bases alternatives (iOS / communautaire) | — | ⏳ |
| [MangaBaka](https://mangabaka.org), [MangaUpdates](https://www.mangaupdates.com) | Manga : groupes de scan, sorties, series liees | API MangaUpdates publique | ⏳ |
| [MangaDex](https://mangadex.org) | Manga : chapitres, covers | API publique | ⏳ ⚖️ (contenu) |
| [VNDB](https://vndb.org) | Visual novels (sources d'animes) | API publique | ⏳ |
| [Nautiljon](https://www.nautiljon.com) | Base FRANCAISE : licences FR, editeurs, VF, dates de sortie FR | Scrape | ⏳ — la meilleure source pour « licencie en France par… » |
| [Wikipedia](https://www.wikipedia.org) / [NamuWiki](https://namu.wiki) | Listes d'episodes avec dates, titres JP, diffusions | API MediaWiki | ⏳ |
| [Bookmeter](https://bookmeter.com), [Goodreads](https://www.goodreads.com), [Hardcover](https://hardcover.app), [Hanmoto](https://www.hanmoto.com) | Light novels / romans sources | Hardcover : API GraphQL | ⏳ |

### Correspondances d'identifiants (le nerf de la guerre)

| Projet | Ce qu'il fait | Chez nous |
| --- | --- | --- |
| [ani.zip](https://api.ani.zip) | AniList -> MAL/AniDB/TVDB/TMDB/Kitsu + episodes avec titres, vignettes, dates | ✅ [lib/anizip/] |
| [Anime-Lists/anime-lists](https://github.com/Anime-Lists/anime-lists) | Mapping AniDB -> TVDB/TMDB **avec decalages d'episodes par saison** (XML) | ⏳ — fiabiliserait la numerotation (Mushoku Tensei ep 0, SAO II 14.5, Fairy Tail) |
| [Fribb/anime-lists](https://github.com/Fribb/anime-lists) | JSON qui fusionne ids AniList/MAL/AniDB/Kitsu/TVDB/TMDB/IMDb | ⏳ |
| [manami-project/anime-offline-database](https://github.com/manami-project/anime-offline-database) | Toute la base anime en un JSON (sources croisees de 10 sites), mis a jour chaque semaine | ⏳ — ideal pour un import hors ligne |
| [arm-server](https://github.com/BeeeQueue/arm-server) | API qui convertit un id d'un site vers un autre | ⏳ (a verifier) |
| [Simkl](https://simkl.com) | Mapping + episodes + images (stills) | ✅ [lib/anizip/episodes.ts, schema.sql] 🔑 |

---

## 2. Images et artwork

| Site | Ce qu'il apporte | Chez nous |
| --- | --- | --- |
| AniList (`s4.anilist.co`) | Covers (JPEG, `extraLarge` ~460x652), bannieres | ✅ |
| [TMDB](https://www.themoviedb.org) | Backdrops 4K, LOGOS de titre (PNG transparents), stills d'episodes | ✅ backdrops/logos ; ☠️ stills bannis (03/08) 🔑 |
| [fanart.tv](https://fanart.tv) | Logos HD, clearart, backgrounds | ✅ [lib/db/fanarts.ts] 🔑 |
| [wallhaven](https://wallhaven.cc) | Fonds d'ecran HD par recherche | ✅ [lib/db/wallhavenImages.ts] |
| [TheTVDB](https://thetvdb.com) | Artwork + ordres d'episodes alternatifs (aired/DVD/absolute) | ⏳ 🔑 (payant pour l'API v4) |
| [Zerochan](https://www.zerochan.net), [Safebooru](https://safebooru.org), [Danbooru](https://danbooru.donmai.us), [Konachan](https://konachan.net), [yande.re](https://yande.re), [Anime-Pictures](https://anime-pictures.net) | Fanarts tagues par personnage / serie, API booru | ⏳ ⚖️ (droits des artistes) |
| [Pixiv](https://www.pixiv.net) | Fanarts originaux | ⏳ ⚖️ |
| [Anime Characters Database](https://www.animecharactersdatabase.com) | Personnages, images, traits | ⏳ |
| [wsrv.nl](https://wsrv.nl) | Proxy de redimensionnement / conversion WebP gratuit | ✅ [lib/images/imgProxy.ts] — **refuse les images d'AniList** (25/12/2026, réponse après 1 à 8 s) : `imgProxy.ts` les sert en direct |
| [Material Symbols](https://fonts.google.com/icons) (`@material-symbols/svg-400`, Apache 2.0) | Icones Google, variante Rounded, en SVG | ✅ copiees dans [components/watch/primary/icones.tsx], pas de paquet installe |
| [imgproxy](https://imgproxy.net), Cloudflare Images | Alternatives auto-hebergees / payantes | ⏳ |

**Comment font les autres** (analyse du 08-09/10/2026) :
- **ani.pm** : banniere = backdrop TMDB reencode en WebP 3 tailles (`/banners/t/<id>.webp`, `-1600`, `-p` recadrage portrait mobile), cache Cloudflare 1 mois ; cover = fichier AniList identique a l'octet, resservi via `/api/anime/cover?key=<sha256>` (`x-artwork-store: owned-origin`).
- **reanime.to** : cadres d'avatar Discord (372, 42 categories) servis par `static.anicdn.cc/avatar-decorations/<slug>.avif|webp` ; catalogue `/api/v1/frames`.

### Extraits video par episode (apercu au survol, cherche le 19/12/2026)

| Source | Ce qu'elle apporte | Chez nous |
| --- | --- | --- |
| anizone `teaser.webp` (meme dossier que le master) | 10 s muettes par episode, 320x180 a 8 i/s, moment au hasard, ~450 Ko | ❌ 27 % de nos episodes lisibles, 80 % du top 500 ; qualite faible |
| [Sakugabooru](https://www.sakugabooru.com) | Scenes d'animation choisies a la main, mp4 ; API `post.json?tags=` sans cle, numero d'episode dans `source` (`#19`) | ⏳ inegal : Frieren 26/28 episodes, Death Note 7/37, Blue Lock 6/24 ; ~5 Mo le fichier, spoils possibles |
| TMDB `/tv/{id}/season/{s}/episode/{e}/videos` | Videos officielles (YouTube) par episode | ❌ presque vide : 0 sur 10 pour 4 titres sur 6 |
| trace.moe | Extrait de la scene trouvee a partir d'une image | ❌ 100 recherches par IP, une a la fois : pas fait pour un catalogue |
| Fabrication maison (ffmpeg, megaplay) | 97 % de nos episodes lisibles ; essai : 640x360 a 24 i/s, 100 a 310 Ko les 10 s | ⏳ pas decide |

### Cadres d'avatar (decorations)
| Source | Contenu | Note |
| --- | --- | --- |
| [itemshop.gg/discord](https://itemshop.gg/discord) | Toute la boutique Discord republiee chaque jour (688 decorations, 90 collections au 08/10/2026), donnees dans le flux Next.js de la page | ✅ source du catalogue `avatar_frames` (tools/discord-frames/sync-frames.mjs, GH Action nocturne) ; images hotlinkees sur le CDN Discord |
| Versions legeres maison | AVIF anime avec transparence, 160 et 256 px (~55 Ko au lieu de ~800 Ko d'APNG Discord ; le WebP anime ne descend pas sous ~530 Ko), dans KV `frame:<asset>:<taille>` | ✅ tools/discord-frames/encode-frames.mjs (450/nuit, quota KV 1 000 ecritures/jour) ; servi par le Worker `/w/frame/<asset>/<taille>.avif` |
| [Kadantte/discord-fake-avatar-decorations](https://github.com/Kadantte/discord-fake-avatar-decorations) | 640 PNG animes `public/decorations/<slug>.png`, miniatures WebP, catalogue `src/data/decorations.js` | ⚖️ fork d'un depot retire par DMCA (ItsPi3141) |
| CDN Discord `cdn.discordapp.com/avatar-decoration-presets/<asset>.png?passthrough=true` | Les originaux | ⚖️ il faut l'`asset` (API boutique 🔑) |
| [Vencord « Decor »](https://github.com/Vendicated/Vencord) | Decorations creees par les utilisateurs | ⚖️ variable |

---

## 3. Calendriers et horaires de diffusion

| Site | Ce qu'il apporte | Chez nous |
| --- | --- | --- |
| AniList `airingSchedule` | Heure de diffusion JP par episode | ✅ [/schedule] |
| [AnimeSchedule.net](https://animeschedule.net) | Heures de sortie REELLES : raw, sous-titre, DUB ; reports | ⏳ — API publique 🔑 ; la meilleure source pour « quand sort la VOSTFR / VF » |
| [LiveChart](https://www.livechart.me) | Horaires, reports, pauses, streams | ⏳ (scrape) |
| [AniChart](https://anichart.net) | Saison en grille (meme donnees qu'AniList) | — doublon |
| [Anime Countdown](https://animecountdown.com), [Anisaki](https://anisaki.vercel.app) | Comptes a rebours | ⏳ |
| [Anica](https://anica.jp), [aniSearch Calendar](https://www.anisearch.com/anime/calendar) | Calendriers mensuels | ⏳ |
| [Syoboi Calendar](https://cal.syoboi.jp) | Horaires TV JAPONAIS chaine par chaine, titres d'episodes JP | ⏳ — API publique (`cal.syoboi.jp/db.php`) |
| [Bangumi List](https://bgmlist.com), [Kansou](https://www.kansou.me), [Moon Phase](https://m-p.sakura.ne.jp), [Anime Hack](https://anime.eiga.com), [CoolJapan](https://cooljapanportal.com) | Calendriers japonais | ⏳ |
| [Anime Dubs Release Calendar](https://teamup.com/ksdhpfjcouprnauwda), [English Dubbed Anime Lovers](https://english-dubbed.com) | Sorties des DUB anglais | ⏳ |
| [Blu-ray.com](https://www.blu-ray.com), [Yatta-Tachi](https://yattatachi.com) | Sorties BD / films en salle | ⏳ |
| [TVmaze](https://www.tvmaze.com) | Episodes et horaires, API gratuite sans cle | ⏳ |

---

## 4. Doublage (VF / VA)

| Site | Ce qu'il apporte | Chez nous |
| --- | --- | --- |
| [MyDubList](https://mydublist.com) | Quels animes ont un dub, dans quelles langues | ✅ [lib/db/dubCatalog.ts] |
| [RS Doublage](https://www.rsdoublage.com) | Base des castings VF (comediens par role) | ⏳ (scrape) |
| [Doublage Quebec](https://doublage.qc.ca) | VF quebecoise | ⏳ |
| [La Tour des Heros](https://www.latourdesheros.com) | Fiches doublage VF animes (a verifier) | ⏳ |
| Kenny Stryker's English dublist (forum MAL) | Liste des dubs EN | ⏳ |

---

## 5. Musique, OP/ED

| Site | Ce qu'il apporte | Chez nous |
| --- | --- | --- |
| [AnimeThemes](https://animethemes.moe) | OP/ED en video/audio (WebM/OGG), sequences, versions ; references du detecteur | ✅ [lib/animethemes/, tools/opening-detector-v2/refs/] — **GraphQL** `POST https://graphql.animethemes.moe/` (`filterAnimeByExternalSite(site: MAL|ANILIST, id: [...])`, `anime(slug:)`, `animeConnection(pagination: {first, after}, filter: {titleLike})` ; champs `themes { entries { videos { nodes } } song { staff { role artist } } }`, `resourcesV2`). **Schema renomme par eux, constate le 30/12/2026** (avant : `findAnimeByExternalSite`, `animethemes`, `animethemeentries`, `performances`, `animePagination`) : il peut rebouger, le relire par introspection, doc https://api-docs.animethemes.moe/. Le JSON:API `api.animethemes.moe` est « deprecated and it will be removed » et repond 503 partout (17/11 puis 02/12/2026) : plus utilise nulle part. Enums en capitales (`overlap` NONE/TRANS/OVER, ramenes a None/Transition/Over) |
| [AniSkip](https://aniskip.com) | Bornes OP/ED communautaires par MAL id + episode | ❌ retiré le 29/12/2026 : bornes prises sur un autre fichier (SnK ép. 1 : 0:47 pour 2:04) |
| [anime-skip](https://anime-skip.com) | Bornes communautaires (GraphQL, 🔑 client id) | ❌ retiré le 29/12/2026 : seulement nos mesures |
| [AnisongDB](https://anisongdb.com) | Base AMQ : chaque OP/ED/insert, artistes, liens audio | ✅ [pages/api/v2/theme-covers/[id].ts] — `POST /api/mal_ids_request {mal_ids:[…]}` en 0,2 s, sans cle (liste complete : /openapi.json) ; comble les artistes absents d'AnimeThemes (la moitie de Naruto). Depuis le 18/10/2026 aussi la source des INSERTS du studio [pages/api/v2/anisongs/[id].ts] : filtre strict sur `linked_ids.anilist`, doublages/rediffusions ecartes ; audio = coupe diffusee, servie par naedist.animemusicquiz.com (CORS ouvert) |
| [AnimeSongs.org](https://www.animesongs.org) | Paroles, credits | ⏳ |
| [Aniplaylist](https://aniplaylist.com) | Inserts, OP/ED, liens Spotify / Apple / Deezer / YouTube, extrait Apple 30 s | ✅ 24/10/2026 [tools/music/aniplaylist-sync.mjs] : pas d'API et cle Algolia restreinte par referer, donc lu dans un Chrome headless comme un visiteur (robots.txt tout autorise), releve quotidien dans `aniplaylist_songs` (workflow sync-aniplaylist), fusionne par /api/v2/anisongs. A les nouveautes des leur sortie (Cyberpunk: Edgerunners 2 : 26 morceaux, AnisongDB 0). La saison d'un morceau est celle de SA sortie, pas du debut de l'anime. Odesli (song.link) : API publique fermee (401 PUBLIC_API_ACCESS_DEPRECATED) |
| [anison.info](http://anison.info) | Base japonaise exhaustive des anisongs | ⏳ |
| [VGMdb](https://vgmdb.net) | OST, albums, catalogues | ⏳ (API non officielle vgmdb.info) |
| [Spotify Web API](https://developer.spotify.com) | Lecture d'extraits, pochettes | ⏳ 🔑 |
| [Deezer API](https://developers.deezer.com/api) | Pochettes des OP/ED (recherche libre « titre artiste », `album.cover_medium` 250 px) ; sans cle, 50 req / 5 s | ✅ [pages/api/v2/theme-covers/[id].ts] — le filtre strict `artist:"…" track:"…"` rate les titres a mention (« Produced by HYDE ») |
| [iTunes Search API](https://performance-partners.apple.com/search-api) | Pochettes, repli de Deezer : le store `country=jp` a les singles anisong absents de Deezer (XX:me), en titres japonais ; `artworkUrl100` redimensionnable (`250x250bb`) ; sans cle, ~20 req / min | ✅ [pages/api/v2/theme-covers/[id].ts, lib/animethemes/kanaRomaji.ts] — titres compares apres kana → romaji |
| [MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API) + [Cover Art Archive](https://coverartarchive.org) | Editions CD absentes des plateformes (« Ending Collection ») et leur pochette | ✅ [pages/api/v2/theme-covers/[id].ts] — 1 req/s par IP, User-Agent identifie obligatoire ; une edition sur trois a une pochette (404 sinon), essayer les suivantes puis le release-group |
| Deezer API — **albums d'OST** (`/search/album`, `/album/{id}/tracks`) | BGM : titres, duree a la seconde, `rank` (popularite), pochette ; extraits 30 s seulement (signes, perimables) | ✅ 26/11/2026 [tools/ost-resolver/bgm.py → table `anime_bgm`] — album garde si son ARTISTE est un compositeur AniList (role « Music ») ET si son nom, titre de l'anime retire, n'a que des mots generiques avant « soundtrack » ; audio = YouTube (Piped), chaine du compositeur a ±2 s de la duree Deezer. 21/50 du top AniList couverts au premier passage, aucun album faux. Rates connus : compositeur non credite sur AniList (Frieren, Demon Slayer), collectif sous un autre nom (SPY×FAMILY = (K)NoW_NAME), OST absente de Deezer (JJK S1) ou de YouTube Music (Tokyo Ghoul) |
| [MKissa](https://mkissa.to) (famille AllAnime) | Onglet Music par anime : OP/ED ET BGM (« BACKGROUND »), mp3 heberges chez eux (`musicUrls`) | ❌ analyse le 26/11/2026 : SvelteKit, API GraphQL `api.mkissa.net/api` (= `api.allanime.day`, champ `show.musics`), l'une et l'autre derriere un defi Cloudflare interactif pour tout client non-navigateur ; audio sur leur CDN `*.youtube-anime.com`. Rien de reutilisable proprement — remplace par Deezer + YouTube ci-dessus |
| [Jikan](https://jikan.moe) `/anime/{id}/themes` | OP/ED avec artistes (« "Titre" by Artiste (eps …) ») | ❌ pour les pochettes : ne repondait plus du tout le 16/10/2026, AnisongDB fait mieux |

### Detection audio (si on revoit le detecteur)
| Outil | Usage |
| --- | --- |
| [Chromaprint / fpcalc](https://acoustid.org/chromaprint) | Empreintes audio — ce qu'utilise le plugin Jellyfin Intro Skipper |
| [Intro Skipper (Jellyfin)](https://github.com/intro-skipper/intro-skipper) | Detection d'intros par comparaison d'episodes, sans reference |
| [audfprint](https://github.com/dpwe/audfprint), [Panako](https://github.com/JorenSix/Panako), [Olaf](https://github.com/JorenSix/Olaf) | Empreintes robustes au changement de vitesse / hauteur (doublages a 1001/1000) |
| [librosa](https://librosa.org), [Essentia](https://essentia.upf.edu) | Analyse audio Python (onsets, chroma) |

### Egaliseur de la case musique du profil (cherche le 17/10/2026)
Le son d'une iframe YouTube est hors d'atteinte d'une page : aucune lib ne le lit en direct.
| Outil | Verdict |
| --- | --- |
| [Wave.js](https://github.com/foobar404/Wave.js), [webvs](https://github.com/azeem/webvs), [wauv](https://github.com/godiagonal/wauv) | ❌ en direct : ne lisent qu'un `<audio>` a nous ou un flux micro/ecran |
| [Turn Off the Lights](https://www.turnoffthelights.com), Lumyvox | ❌ visualiseur YouTube, mais extension navigateur (acces privilegie) |
| [ravetab](https://github.com/mpopv/ravetab), [music-visualizer](https://jasperbernaers.com/music-visualizer/) | ❌ pour un visiteur : capture d'onglet `getDisplayMedia`, fenetre « partager » a chaque visite |
| [web-audio-beat-detector](https://github.com/chrisguttandin/web-audio-beat-detector), [@audio/beat](https://github.com/audiojs/beat), [beatdetect.js](https://github.com/arthurbeaulieu/beatdetect.js) | ⏳ BPM + premier temps (+ liste des temps pour @audio/beat) depuis un AudioBuffer : utile si on a l'audio (fichier AnimeThemes, ou outil hors ligne) |
| librosa (ci-dessus) | ❌ rejete par Luc (outil local trop lourd) |
| Piped / Invidious (copie du son) | ❌ mort : 1 instance sur 12 repond, 10/10 refus a froid (devlog/preview.md, 14/08) |
| Notre Worker `worker-ytaudio/` (copie analysee) | ❌ essaye le 17/10 puis RETIRE : l'extracteur InnerTube des trailers ressuscite, refuse en bloc (`LOGIN_REQUIRED`, 2 morceaux, 2 clients, avec et sans identite) — YouTube juge l'ADRESSE (datacenter), pas le volume |
| Planches de vignettes YouTube (`playerStoryboardSpecRenderer` de la page watch → `i.ytimg.com/sb/…`, adresse signee) | ❌ 17/12/2026 essaye pour les vignettes de la barre des bandes-annonces de la fiche, puis RETIRE : marche depuis un PC, mais le Worker Cloudflare recoit 429 de YouTube des le 2e appel (adresses de sortie partagees). Les planches elles-memes (webp, sans CORS) se chargent partout |
| Estimation tempo (Deezer `bpm`) + structure (LRCLIB, paroles synchronisees, CORS ouvert) | ❌ mesure le 17/10 sur 69 generiques AnimeThemes : paroles 19 %, tempo 9 %, l'un des deux 25 % ; titres romaji, niche |
| Voies restantes, non retenues | recuperation depuis une connexion DOMESTIQUE (PC de Luc) stockee dans R2 ; partage d'onglet `getDisplayMedia` (fenetre a chaque visite) ; cookies d'un compte ; proxy residentiel payant |

### Chapitres des releases (bornes gratuites)
| Source | Ce qu'il apporte |
| --- | --- |
| Chapitres MKV des fansubs (« Opening », « Ending », « Part A »…) | Bornes OP/ED posees par l'encodeur — c'est ce que reanime.to/flixcloud affichent |
| [Animetosho](https://animetosho.org) | Indexe les releases, EXTRAIT chapitres, sous-titres et pistes des MKV | ⏳ — source de chapitres sans telecharger la video |
| [SeaDex](https://releases.moe) | « Meilleure release » par anime | ⏳ |
| [Nyaa](https://nyaa.si) | Index des releases | ⏳ ⚖️ |

---

## 6. Episodes : fillers, recaps, ordre de visionnage

| Site | Ce qu'il apporte | Chez nous |
| --- | --- | --- |
| [Anime Filler List](https://www.animefillerlist.com) | Canon / filler / mixte par episode | ⏳ — badge « filler » + « passer les fillers » ; scrape, donnees stables |
| [Related Anime](https://relatedanime.com), [WikiTimeline](https://wiki-timeline.com) | Ordre de visionnage d'une franchise | ⏳ (AniList `relations` suffit) |
| [Manga Adaptations](https://anilist-adaptations.timschneeberger.me) | Jusqu'a quel chapitre va l'anime | ⏳ — « continuer en manga : chapitre X » |
| [Chiaki.site](https://chiaki.site) | Ordre de visionnage genere depuis MAL (a verifier) | ⏳ |

---

## 7. Lieux reels, culture

| Site | Ce qu'il apporte | Chez nous |
| --- | --- | --- |
| [anitabi](https://www.anitabi.cn) | Carte des lieux reels des decors, photos comparees | ⏳ — API par id Bangumi (a verifier) |
| Flubber's Fluttering Anime Pilgrimage, Anime Tourism | Blogs de pelerinage | ⏳ |
| [Animechan](https://animechan.io) | Citations d'anime (API) | ⏳ |

---

## 8. Recherche, reconnaissance, recommandations

| Outil | Ce qu'il fait | Chez nous |
| --- | --- | --- |
| [trace.moe](https://trace.moe) | Retrouve anime + episode + minute depuis une capture | ✅ [components/search/searchByImage.tsx] |
| [SauceNAO](https://saucenao.com) | Source d'une image (fanart, manga) | ⏳ 🔑 |
| [due.moe](https://due.moe) | Ce qui sort dans ta liste AniList | ⏳ (idee) |
| [Randime](https://randime.moe), [Spin.moe](https://spin.moe) | Anime au hasard | ⏳ (trivial chez nous) |
| [Konsumr](https://www.konsumr.com), [Anime Bingo](https://anime-bingo.aikats.us) | Gadgets communautaires | ⏳ |
| Jeux de donnees Kaggle (MAL ratings, AniList) | Entrainer / evaluer le moteur de recos | ⏳ |

---

## 9. Actualites (si un jour on fait un fil d'actus)

[Anime News Network](https://www.animenewsnetwork.com) (RSS) ·
[Crunchyroll News](https://www.crunchyroll.com/news) ·
[MAL News](https://myanimelist.net/news) ·
[animate Times](https://www.animatetimes.com) ·
[ORICON NEWS](https://www.oricon.co.jp) / [Japan Anime News](https://us.oricon-group.com) ·
[Anime UK News](https://animeuknews.net) · [Otaku News](https://www.otakunews.com) ·
[Anime Blog Tracker](https://aniblogtracker.app) · [Anime Nano](https://www.animenano.com) ·
FR : [Animeland](https://www.animeland.fr), [Manga-News](https://www.manga-news.com), [Adala News](https://adala-news.fr).
Sites de franchise : [GUNDAM.INFO](https://en.gundam-official.com), [Kanzenshuu](https://www.kanzenshuu.com) (Dragon Ball), [Rumic World](https://www.furinkan.com) (Takahashi).

⚠ Un fil d'actus sur Vercel = invocations de fonction ; le faire tourner cote Cloudflare (cron Worker -> KV).

---

## 10. Lecture video : sources et outils

Etat des lecteurs : **[lib/lecteurs.json](../lib/lecteurs.json)** (seule source).
Pour memoire, les hotes croises dans le code :
frembed (`frembed.*`, domaine tournant), megaplay (`megaplay.buzz`), ansembed,
vidmoly (`vidmoly.to/.net`), anime-sama (`anime-sama.tv`), voir-anime
(`voiranime.cx` depuis le 13/11/2026 ; `voir-anime.to` ne resout plus), sibnet ☠️, uqload ☠️, sendvid ☠️, animepahe/kwik ☠️,
aniwatchtv, megaup, embed4me, mewstream.

**anizone** (`anizone.st` depuis le 31/12/2026, avant `.to` ; le domaine ne s'ecrit que dans [core.mjs](../lib/anizone/core.mjs) ; les autres « anizone.* » sont des imitations) — ajoute le 25/11/2026 (lecteur `anizone`, cf.
devlog/player.md). Laravel Livewire, pas de defi Cloudflare. Page d'episode
`/anime/<id 8 car.>/<ep>` : `x-data="vidstackPlayer(JSON.parse('…'))"` porte
`src` (master), `subtitles` (`{title, format, language, forced, file}`),
`storyboard` (.vtt de vignettes). CDN `seiryuu.vid-cdn.xyz` : un master avec
TOUTES les pistes son en `EXT-X-MEDIA`, TS chiffres AES-128, sous-titres .ass ;
CORS `https://anizone.st` seul sur tout, Worker Cloudflare refuse (403). Lu en
HLS NATIF (no-cors). Aucun id AniList/MAL ; recherche par le composant Livewire
`pages.anime-index` (`?search=` en GET ne marche pas).
**Index complet** (16/12/2026) : `/anime` rend les 24 premiers titres dans
`items: JSON.parse('…')` + `nextCursor` ; la suite par `loadPage(curseur)` du
meme composant (24 par appel, ~0,6 s). Chaque titre : slug, `title_list`
(toutes langues), type, `start_year`, `episode_count`, `is_ongoing`, tags. Tris
`title-asc/desc`, `release-*`, `added-*` (« Last Added » = nouveautes du
catalogue). Lu par `indexComplet` (lib/anizone/core.mjs) : la copie apparie en
local au lieu de chercher titre par titre. `/episode` = index des derniers
episodes, `/tag` = tags avec leur nombre de titres (non exploites).

**Pages d'index des autres sources (verifie le 16/12/2026)** : anime-sama
`/catalogue/?page=1..55` (~48 fiches par page, type et drapeaux de langue par
carte, aucun compteur par genre) et voir-anime (sitemaps `wp-manga-sitemap*.xml`
avec `lastmod`) sont DEJA lus en entier par les copies de nuit. Les pages genre
de voir-anime (« Action 2826 »…) comptent un titre dans chaque genre : la somme
ne dit pas la taille du catalogue, le sitemap si.

**anime-sama** (`anime-sama.tv` depuis le 12/12/2026, avant `.to` ; domaine
tournant, l'adresse du moment est toujours sur <https://anime-sama.pw/>, qui liste
aussi les faux sites) — analyse le 30/10/2026. N'heberge rien :
`/catalogue/<slug>/<saison>/<langue>/episodes.js` declare `eps1…epsN`, des
tableaux d'URL d'embed tiers, et la page les pose tels quels dans une iframe
(`setPlayerSrc`, js/contenu/videos.js). Ce fichier rend 403 sans les en-tetes
`Sec-Fetch-*` d'un navigateur. La page declare en clair `lecteursInfos`
(domaine -> nom, `pub` 0/1/2, `hd`, `mort`), tenue a la main. Sur 6 panneaux :
ansembed partout ; second lecteur = VOE (domaines tournants
`derricknationtop.com`, `megankiddifference.com`…) ou Earnvids.

**Earnvids** = famille **Vidhide** (`movearnpre.com` ☠️ DNS au 30/10,
`smoothpre.com`, `morencius.com`, `minochinos.com` -> `callistanise.com`). Le
MEME id d'embed marche sur tous les miroirs. Script compacte `p,a,c,k,e,d` ->
master `…acek-cdn.com/hls2/…_,l,n,h,.urlset/master.m3u8` : 480/720/1080, TS de
10 s, `Access-Control-Allow-Origin: *` (lisible sans proxy), jeton lie a l'ASN
de l'extracteur (`asn=`), ~300 Ko/s mesures. Extracteur `extractMovearnpre`
deja dans lib/extractors.js (lecteur retire : le CDN bloquait le Worker).

**Sites FR candidats** — releve le 01/11/2026 (lecteurs lus sur une page, pas
encore testes en lecture) :
- **FRAnime** (`franime.fr`, Next.js) — `https://api.franime.fr/api/animes` rend
  TOUT le catalogue en un JSON : 2 553 animes, 56 979 episodes (50 k VOSTFR,
  28 k VF), **ancre = id Kitsu** (Kitsu a les correspondances AniList/MAL :
  rattachement sans titre). Par episode, noms de lecteurs seulement (les URL
  viennent d'une autre route, a trouver) : vidmoly ~45 k VO / 26 k VF,
  filemoon, sendvid ☠️, sibnet ☠️, uqload, puis vk (~4,6 k), `lpayer`
  (~3,9 k, inconnu), famille Vidhide (movearnpre/smoothpre/minochinos/
  dingtezuni), dailymotion (141 VF).
- **Anime-Ultime** (`anime-ultime.net`) — HEBERGE ses fichiers : MP4 direct
  (`/stream-<id>.mp4` -> 302 `strhq-fr.anime-ultime.net/<jeton>/<exp>/<hash>.mp4`).
  VOSTFR seule, fansub historique, catalogue surtout ancien. Seule source
  vraiment independante des hebergeurs tiers.
- **French-Anime** (`french-anime.com`, moteur DLE de wiflix) — vidmoly,
  **vidara.to** (inconnu), luluvdo (LuluStream).
- **Vostfree** (`vostfree.ws`) — VIP `getvid.club`, **myvi** (russe), sibnet ☠️,
  uqload.
- **Eiga No Neko** (`eiganoneko.com`) — vidmoly, vk, sendvid, oneupload : memes
  hotes qu'anime-sama, probablement une copie.
- Morts ou injoignables : animesultra (redirige vers de la pub), jetanimes,
  voiranime.com, senpai-stream (domaine revendu) ; vostanime/otakufr derriere
  un challenge Cloudflare.

Vu ailleurs : **flixcloud.cc** (reanime.to : Artplayer + hls.js, MKV « dual audio »
VO+VA dans un meme fichier, chapitres MKV, sous-titres sur `vault-*.fallencdn.top`).

**VidNest** (`vidnest.fun`, API `new.vidnest.fun`) — analyse le 25/10/2026,
vu sur free.cine-track.fr (« VidNest VF 1080p »). Agregateur d'embeds : routes
`/movie/<TMDB>`, `/tv/<TMDB>/<s>/<e>`, `/anime/<AniList>/<ep>/<sub|dub|hindi>`.
Deja integre puis retire le 13/06/2026 (route anime = meme flux MegaCloud que
megaplay). Ce qui est NOUVEAU, c'est la route **TV par TMDB**, 12 serveurs
(`/yflix/tv`, `/ophim/tv`, `/flixhq/tv`, `/onehd/tv`…). Le serveur **Alfa**
(`/onehd/tv/<TMDB>/<s>/<e>`) rend une piste par langue, dont **French 1080p** :
10 animes sur 12 testes (Frieren, Solo Leveling, JJK, Dandadan, One Piece,
Spy x Family, Chainsaw Man, Oshi no Ko, Kaiju n°8, Blue Lock ; pas Mushoku
Tensei). Reponse `{v:2,d,n}` en AES-GCM, cle = SHA-256(`<n>|<secret du client>`),
requete avec un nonce `_n`. Le flux reel est **vidrift.net**
(`embed.vidrift.net/api/orion/<hash>/master.m3u8`, Referer `https://vidrift.net/`
obligatoire, sinon 403), segments fMP4 sur `sacdn.hakunaymatata.com` (CDN de
MovieBox). **Video HEVC (hvc1) uniquement**, 1080/720/480 : lisible seulement
la ou le navigateur decode le HEVC. Piste audio marquee `und` (langue a
verifier a l'oreille). ~27 langues de sous-titres via `embed.vidrift.net/api/subtitles/tv/<TMDB>/<s>/<e>/<lang>`.
Le site VidNest injecte popunders et scripts publicitaires : passer par le flux,
jamais par l'iframe.

| Outil | Usage |
| --- | --- |
| [hls.js](https://github.com/video-dev/hls.js) | Lecture HLS navigateur (horloge = 1er segment charge, cf. memoire « horloge lecteur ») |
| [Vidstack](https://vidstack.io) | Notre lecteur (1.9.8). Deprecie au profit de Video.js 10, correctifs de securite jusqu'en 01/2028 ; la 1.10 detecte `ManagedMediaSource` (hls.js sur iPhone), pas la 1.9.8 (27/11/2026) |
| [Video.js 10](https://videojs.org) | Successeur de Vidstack (fusion Vidstack/Media Chrome/Plyr), stable depuis 10.0.0 (01/10/2026), `@videojs/react` 10.7.0, React 18 OK, guide `migrate-from-vidstack`. `HlsJsVideo` prend toute la config hls.js (`source.engine.hlsJs`). WebVTT seul (pas d'ASS). 🧪 analyse le 27/11/2026 : gain borne a ~50 Ko gz face a Vidstack (105 Ko gz au plus), meme hls.js dessous |
| [p2p-media-loader](https://github.com/Novage/p2p-media-loader) | Partage de segments HLS entre spectateurs (WebRTC, trackers WebTorrent publics), gratuit | ❌ ecarte le 27/11/2026 : peu de spectateurs simultanes par episode, URL a jeton par IP, IP exposees aux pairs |
| [anime4k-webgpu](https://www.npmjs.com/package/anime4k-webgpu) | Anime4K en WebGPU sur un `<video>` → canvas | 🧪 piste « nettete » pour la 720p (27/11/2026), non branchee |
| [Artplayer](https://artplayer.org) | Lecteur de flixcloud, plugins chapitres |
| [Shaka Player](https://github.com/shaka-project/shaka-player) | DASH + HLS, DRM |
| [JASSUB](https://github.com/ThaUnknown/jassub) / [SubtitlesOctopus](https://github.com/libass/JavascriptSubtitlesOctopus) | Rendu ASS (libass en WASM) — sous-titres de fansub avec styles |
| [Anime4K](https://github.com/bloc97/Anime4K) | Upscale temps reel (shaders, existe en WebGPU) |
| [Mediabunny](https://mediabunny.dev) | Lit du HLS et écrit du MP4 dans le navigateur, sans réencoder (MPL-2.0, sans dépendance). Utilisé pour télécharger un épisode (`lib/telechargement/`, 31/12/2026). Piège : ses sous-titres MP4 sont en WebVTT, que ffmpeg et mpv ne lisent pas ; on écrit la piste `tx3g` nous-mêmes |
| [ffmpeg](https://ffmpeg.org), [MKVToolNix](https://mkvtoolnix.download) | Extraction pistes/chapitres |
| [BtbN FFmpeg-Builds](https://github.com/BtbN/FFmpeg-Builds/releases) | ffmpeg Linux complet (muxer chromaprint, absent du paquet Arch), avec `checksums.sha256` — utilise par pc_anizone.sh |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp), [streamlink](https://streamlink.github.io) | Recuperation de flux |
| [Jimaku](https://jimaku.cc), [Kitsunekko](https://kitsunekko.net), [OpenSubtitles](https://www.opensubtitles.com) | Sous-titres (JP / multi) |

### Diffusion sur une tele (25/12/2026)

| Outil | Ce qu'il apporte | Chez nous |
| --- | --- | --- |
| [Google Cast](https://developers.google.com/cast) | Chromecast et Google TV, depuis Chrome (PC, Android). Recepteur a soi : 5 $ une fois, [cast.google.com/publish](https://cast.google.com/publish/) 🔑 | ✅ [lib/tele/chromecast.ts] |
| [CAF receiver](https://developers.google.com/cast/docs/web_receiver) | Le lecteur sur la tele, a nos couleurs | ✅ [worker-tele/public] |
| [Web Video Cast](https://www.webvideocaster.com/integrations) | App iPhone gratuite (pubs, iOS 17.6+) qu'un site ouvre par `wvc-x-callback://open` : seul moyen d'atteindre un Chromecast depuis iOS sans app à soi | ✅ [lib/tele/iphone.ts], à confirmer sur un vrai iPhone |
| [Cast Browser](https://castbrowser.com) | App iPhone gratuite sans pub (iOS 18+) ; aucun lien d'ouverture depuis un site trouvé | ⏳ |
| [SafariCast](https://github.com/clankur/SafariCast) | Extension Safari et app, MIT ; née le 25/12/2026, à installer hors App Store | ⏳ à surveiller |
| [SwiftCast](https://github.com/CreatureSurvive/SwiftCast) | Chromecast en Swift, MIT : la base si une app AniScroll se fait un jour | ⏳ |
| AirPlay (Safari) | Apple TV et téléviseurs compatibles, depuis un iPhone, un iPad ou un Mac | ✅ [lib/tele/airplay.ts] |
| [ASS.js](https://github.com/weizhenye/ASS) | Sous-titres .ass en DOM, leger | ⏳ : seul anizone en a ; convertis en texte par [worker-tele/src/ass.js] |
| [Presentation API](https://developer.mozilla.org/docs/Web/API/Presentation_API) | Chrome ouvre une page hors ecran et l'envoie en image au Chromecast, sans compte Google | ✅ [lib/tele/ordinateur.ts], confirme le 26/12/2026 sur un Chromecast 2 : video d'origine si nos sous-titres sont coupes, sinon page refilmee |

---

## 11. Infrastructure et services

| Service | Role | Chez nous |
| --- | --- | --- |
| Vercel (Hobby, 2 comptes) | Site prod + dev | ✅ — quotas : voir CLAUDE.md |
| Cloudflare Workers / KV / DNS | Proxy video `proxy.aniscroll.com`, cache edge | ✅ — Worker de test `proxy-dev.aniscroll.com` (`--env dev`) depuis le 27/11/2026 |
| [Workers Caching](https://developers.cloudflare.com/workers/cache/) | Cache DEVANT un Worker (`[cache] enabled` dans wrangler.toml), gratuit : hierarchise entre datacenters, regroupe les requetes simultanees, sert les Range, zero CPU sur un hit (compte comme une requete). Cle = chemin + query (ordre compris), pas l'hote ; defauts SANS Cache-Control : 200 → 2 h, 404/410 → 3 min ; purge `ctx.cache.purge({pathPrefixes})` | 🧪 sur le Worker de test (27/11/2026). `caches.default`, lui, n'est ni hierarchise ni regroupe : un seul datacenter |
| [Early Hints (103)](https://developers.cloudflare.com/cache/about/early-hints/) | Cloudflare renvoie en 103 les en-tetes `Link: rel=preconnect/preload` de la page, gratuit | 🧪 en-tete `Link` pose sur la page de lecture (27/11/2026) ; a activer dans le tableau de bord (Speed → Optimization) |
| Cloudflare R2 | Stockage objets sans frais de sortie (images, cadres, archives) | ❌ exige une carte bancaire même en gratuit (24/10/2026) — remplacé par Cloudflare Pages pour les fonds |
| Cloudflare Pages | Hébergement statique gratuit sans carte, bande passante illimitée, 25 Mio/fichier | ✅ projet `aniscroll-fonds` → `fonds.aniscroll.com` : les fonds animés du studio (24/10/2026) [lib/profile/fonds.ts, tools/fonds/deploy-pages.mjs] |
| [anilay.com/store](https://anilay.com/store) | Boutique de fonds vidéo de profil (webm + affiches) ; API publique `api.anilay.com/api/v1/store/items?category=profile` (243 articles) | 🧪 46 boucles reprises dans les fonds animés (23/10/2026) — ⚖️ extraits d'anime et fan-arts |
| [motionbgs.com](https://motionbgs.com) | ~9 700 fonds animés (« live wallpapers »), tags par anime ; `/dl/4k/<id>` direct, aperçu `media/<id>/<nom>.960x540.mp4` | 🧪 fonds Custom (24/10/2026) — surtout des images fixes animées : trier au score de mouvement — ⚖️ fan-arts |
| [moewalls.com](https://moewalls.com) | ~5 000 fonds animés anime (catégorie anime, 313 pages) ; aperçu `wp-content/uploads/preview/<année>/<nom>-preview.webm`, téléchargement `go.moewalls.com/download.php?video=<data-url du bouton>` | 🧪 fonds Custom (24/10/2026) — ⚖️ fan-arts et extraits |
| [Upstash Redis](https://upstash.com) | Cache + etat W2G ; Free 500 K cmd/mois | ✅ — dev et prod PARTAGENT une base (a separer) |
| [Turso](https://turso.tech) | SQLite distribue : player_map, skips, fanarts, runtimes | ✅ |
| [Lucide animé](https://lucide-animated.com) ([pqoqubbw/icons](https://github.com/pqoqubbw/icons)) | Icônes animées, licence MIT : la corbeille des notifications (`delete`), redessinée sans leur bibliothèque | ✅ [components/notifications/Glisse.tsx] |
| [web-push](https://github.com/web-push-libs/web-push) | Envoi des notifications push (Apple, Google, Mozilla, Windows), gratuit, sans compte : `docs/NOTIFICATIONS.md` | ✅ |
| Postgres (Prisma) | Comptes, donnees utilisateur | ✅ |
| [Resend](https://resend.com) | E-mails (verification, mots de passe) | ✅ [lib/auth/mail.ts] |
| Google Translate (endpoint public) | Traduction synopsis | ✅ [pages/api/v2/translate.ts] |
| [Spaceship](https://www.spaceship.com) | Registrar du domaine | ✅ |
| [API Stack Exchange](https://api.stackexchange.com) | Lire un post Stack Overflow quand le site bloque l'outil ; [79993522](https://stackoverflow.com/questions/79993522) = habillage de l'iframe YouTube | ✅ (lecture à la main) |
| [WebKit Bugzilla](https://bugs.webkit.org) | Limites de Safari iOS : volume (241657), Web Audio et HLS (180696), appui sur une alerte non signalé quand l'app dort (268797, 282935) | ✅ (lecture à la main) |
| [Declarative Web Push](https://webkit.org/?p=16535), et le [code de WebKit](https://github.com/WebKit/WebKit) | Le format d'alerte d'Apple (iOS 18.4) : l'adresse s'ouvre sans service worker | ✅ (`lib/notifications/envoi.ts`) |
| YouTube / Dailymotion | Trailers (seul YouTube est joue en fond de profil) | ✅ |
| Planches de miniatures YouTube (`playerStoryboardSpecRenderer` dans la page `watch`) | Une image 80×45 par seconde environ : les couleurs des lumières de l'aperçu au doigt [tools/trailer-lumieres/, `public/lumieres/`]. Depuis un PC seulement : YouTube refuse les serveurs. Adresses signées, donc à relire à chaque fois | ✅ |

---

## 12. Annuaires a fouiller quand on cherche plus

- [wotaku.wiki](https://wotaku.wiki) — l'annuaire de reference (sites, outils, guides) ; pages `/misc`, `/websites`, `/tools`, `/guides`.
- [everythingmoe](https://everythingmoe.com) — annuaire concurrent (a verifier).
- [awesome-anime-sources / awesome lists GitHub](https://github.com/search?q=awesome+anime&type=repositories) — listes d'API et projets.
- [r/animepiracy wiki](https://www.reddit.com/r/animepiracy/wiki/) — sources video et index (⚖️).
- Archives 4chan /a/ ([Desuarchive](https://desuarchive.org), [Warosu](https://warosu.org), [arch.b4k](https://arch.b4k.dev), [4plebs](https://archive.4plebs.org)) — pour retrouver une discussion technique perdue ; rien d'utile au site lui-meme.

---

## Comment tenir ce fichier

- Un service adopte : passer sa ligne a ✅ avec le fichier qui l'appelle.
- Un service qui meurt : ☠️ + la date. Pour un LECTEUR, l'ecrire d'abord dans `lib/lecteurs.json`.
- Une analyse d'un site concurrent : resumer ce qu'on a appris dans la section concernee (comme ani.pm / reanime ci-dessus).
