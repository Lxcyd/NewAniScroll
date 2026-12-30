/**
 * Per-episode stills from TMDB — a strict COMPLEMENT to ani.zip, never a
 * rival.
 *
 * Read lib/anizip/episodes.ts first: ani.zip is keyed on the AniList id
 * itself, so it needs no season inference — that is why it leads the chain.
 * TMDB holds a key here for series artwork anyway (backdrops, logos —
 * lib/tmdb/animeImages.ts), and the marginal cost of asking it for the
 * episodes ani.zip could not cover is one request.
 *
 * (Simkl occupied this middle place jusqu'au 22/08/2026. Il est retire ; le
 * raisonnement ci-dessous vaut mot pour mot avec ani.zip a sa place.)
 *
 * THE RULE, jusqu'au 28/08/2026 : TMDB ne pouvait ecrire que dans les numeros
 * d'episode qu'ani.zip avait laisses VIDES. Elle a saute pour les images — voir
 * `fillStillGaps`, TMDB passe devant, il est de meilleure definition et il
 * CHOISIT parmi plusieurs stills quand ani.zip n'en a qu'un. Elle tient
 * toujours pour les TITRES : TMDB n'en fournit aucun.
 *
 * WHY THIS ISN'T THE OLD CODE. The removed implementation was the sole
 * provider and had to prove its mapping, so it demanded an exact
 * episode-count equality and refused on every airing show and every split
 * cour. Here the floor is a lower bound (TMDB must know AT LEAST as many
 * episodes as we display). Ce plancher etait un confort tant que TMDB ne
 * comblait que les trous ; depuis qu'il passe devant, c'est lui — avec le garde
 * de coherence Fribb — qui empeche une image fausse, alors verifier avant de
 * l'assouplir.
 *
 * WHAT WE STILL REFUSE. Fribb's `season.tmdb` is its weakest field — it
 * collides and fuses (Bungo Stray Dogs: 1,1,2,3,3) and is null on long sagas
 * (One Piece, Naruto). No season, no fill.
 *
 * The floor check alone is NOT enough to catch a fusion, which is why
 * `isFribbGroupConsistent()` is consulted too. Measured on the live API
 * (2026-08-08, re-verifie le 29/08): TMDB's Jujutsu Kaisen season 1 holds **59**
 * episodes — it has S1 and S2 fused into one. A naive fill would take TMDB
 * episodes 1-23 and paste them onto rows they don't belong to: a "more episodes
 * than we display" pass, and every single image wrong. That is precisely the
 * undercut case the guard detects (fewer distinct TMDB seasons than TV-like
 * entries in the franchise).
 *
 * Ce garde juge la FRANCHISE, pas la saison, et il refusait donc des saisons
 * parfaitement mappees : Mobile Suit Gundam, groupe de huit entrees declare
 * incoherent, saison TMDB de 43 episodes pour 43 affiches. Il ne s'applique
 * plus quand le compte tombe EXACTEMENT juste — une fusion compte forcement
 * plus d'episodes que ce qu'on affiche, donc l'egalite l'exclut. Jujutsu Kaisen
 * (59 pour 24) continue d'etre refuse.
 *
 * Fail-soft throughout; nothing throws.
 */

import {
  mergeWithPrevious,
  readCachedStills,
  setCachedStills,
  type StillsCacheValue,
} from "@/lib/db/tmdbStillsCache";
import {
  getFribbEntry,
  getFribbFranchise,
  isFribbGroupConsistent,
} from "@/lib/fribb/fribbMap";
import { sourceImages } from "@/lib/anilist/saisonsFusionnees";
import {
  getSeasonEpisodes,
  getTvSeasons,
  tmdbEnabled,
  tmdbImageUrl,
  type TmdbSeasonEpisode,
} from "./client";

/** episode number → still URL. */
export type TmdbStills = Record<number, string>;

const EMPTY: TmdbStills = {};

/* Les tuiles font ~200 px de large, mais un ecran HiDPI en reclame le double et
   `images.unoptimized: true` (next.config.js) fait que cette URL est exactement
   ce que le navigateur telecharge — pas de redimensionnement en amont, voir
   lib/images/cover.ts. w300 laissait donc une vignette floue sur un ecran
   moderne. w780 la couvre, et coute MOINS cher que ce qu'on servait avant : 59 ko
   contre les 138 ko de la screencap TVDB d'ani.zip, mesure sur Cyberpunk ep1. */
const STILL_SIZE = "w780" as const;

type Reason =
  | "ok"
  | "no-key"
  | "no-fribb"
  | "no-tmdb-id"
  | "no-season"
  | "fribb-inconsistent"
  | "unknown-episode-count"
  | "too-few-episodes"
  | "no-images"
  | "tmdb-error"
  | "tmdb-season-missing";

/** Date de debut AniList (`startDate`), telle quelle. */
export type AniDate = { year?: number | null; month?: number | null; day?: number | null } | null | undefined;

const DAY_MS = 24 * 60 * 60 * 1000;
const dayOf = (s: string | null | undefined): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
};

/* LA SUITE QUE TMDB RANGE DANS LA SAISON D'AVANT (20/11/2026). Fribb dit
   « saison 2 », TMDB n'a qu'une saison 1 de 28 episodes ou la suite fait
   suite : The Ramparts of Ice (TMDB 283428), saison 2 en 404, nos episodes
   1-8 sont ses 15-22. Courant pour les suites d'anime.

   On retrouve notre episode 1 par sa DATE, pas par le nombre d'episodes des
   saisons d'avant (que les speciaux et les recaps faussent). Et comme TMDB
   passe devant ani.zip (fillStillGaps), un faux alignement remplacerait des
   images justes : chaque condition ci-dessous doit tenir, sinon rien.
     1. date AniList complete (annee, mois, jour) ;
     2. un episode TMDB diffuse a 2 jours pres de cette date (decalage horaire) ;
     3. l'episode qui le precede diffuse au moins 14 jours AVANT : une vraie
        coupure entre deux saisons, pas un episode du milieu ;
     4. a partir de la, au moins autant d'episodes que la liste en affiche,
        numerotes sans trou.
   Renvoie nos episodes renumerotes depuis 1, et le decalage.

   Mesure le 20/11/2026 sur 450 entrees Fribb tirees au hasard (saison TMDB
   >= 2) : 61 saisons absentes chez TMDB, 26 alignees, et sur les 23 dont
   AniList a le calendrier, chaque episode aligne tombe sur sa date de
   diffusion AniList — zero ecart. Les autres sont refusees, donc sans image
   TMDB, comme avant. Ex. : Sono Bisque Doll S2, Bungou Stray Dogs S4/S5,
   Mashle S2, Spy Kyoushitsu S2. */
function alignOnStartDate(
  episodes: TmdbSeasonEpisode[],
  start: AniDate,
  displayed: number,
): { episodes: TmdbSeasonEpisode[]; offset: number } | null {
  if (!start?.year || !start.month || !start.day) return null;
  const startDay = Date.UTC(start.year, start.month - 1, start.day);
  const sorted = [...episodes].sort((a, b) => a.episode_number - b.episode_number);
  const i = sorted.findIndex((e) => {
    const d = dayOf(e.air_date);
    return d != null && Math.abs(d - startDay) <= 2 * DAY_MS;
  });
  if (i <= 0) return null;
  const before = dayOf(sorted[i - 1].air_date);
  if (before == null || startDay - before < 14 * DAY_MS) return null;
  const ours = sorted.slice(i, i + displayed);
  if (ours.length < displayed) return null;
  const base = sorted[i].episode_number;
  if (!ours.every((e, k) => e.episode_number === base + k)) return null;
  return {
    episodes: ours.map((e, k) => ({ ...e, episode_number: k + 1 })),
    offset: base - 1,
  };
}

/**
 * Stills for `anilistId`, for the episodes in `wanted`.
 *
 * `wanted` is the set of episode numbers still missing an image after ani.zip
 * — pass it so a title ani.zip covered fully costs nothing at all.
 */
export async function getTmdbEpisodeStills(
  anilistId: number,
  displayedEpisodes: number | null,
  wanted: Set<number>,
  startDate?: AniDate,
): Promise<TmdbStills> {
  if (!tmdbEnabled()) return EMPTY;
  if (wanted.size === 0) return EMPTY;

  /* Cle versionnee — les URL stockees portent la taille, et les REFUS aussi
     sont en cache. Voir lib/db/tmdbStillsCache.ts. */
  const { fresh: cached, previous } = await readCachedStills(anilistId, "tmdb", displayedEpisodes);
  if (cached) return cached.stills ?? {};

  const refuse = async (
    reason: Reason,
    tvId: number | null = null,
    season: number | null = null,
  ): Promise<TmdbStills> => {
    /* Une ancienne reponse valide survit a un refus PAR ABSENCE (voir
       mergeWithPrevious). Pas a un refus de CORRESPONDANCE (no-fribb,
       no-season, fribb-inconsistent…) : celui-la dit que la saison TMDB n'est
       plus la bonne, et garder ses images serait justement l'erreur qu'il
       empeche. */
    const parAbsence = reason === "no-images" || reason === "too-few-episodes" || reason === "tmdb-error";
    if (previous && parAbsence) {
      if (reason !== "tmdb-error") await setCachedStills(anilistId, previous, "tmdb");
      console.warn(`[tmdb-stills] ${anilistId}: ${reason}, previous row kept`);
      return previous.stills ?? {};
    }
    // A transient failure must not be cached as "no stills" for a day.
    if (reason !== "tmdb-error") {
      const value: StillsCacheValue = { stills: {}, reason, tvId, season };
      await setCachedStills(anilistId, value, "tmdb");
    }
    // warn, not info: Vercel's log stream drops console.info, and "this title
    // shows placeholder tiles" is the symptom we get asked about.
    console.warn(`[tmdb-stills] ${anilistId}: no stills (${reason})`);
    return EMPTY;
  };

  if (!displayedEpisodes || displayedEpisodes <= 0) {
    return refuse("unknown-episode-count");
  }

  // Fiche au registre : saison TMDB et decalage verifies a la main, Fribb n'a rien a dire.
  const fixe = sourceImages(anilistId);
  const entry = fixe
    ? { tmdbTvId: fixe.tmdb.tv, tmdbSeason: fixe.tmdb.saison }
    : await getFribbEntry(anilistId);
  if (!entry) return await refuse("no-fribb");
  if (!entry.tmdbTvId) return await refuse("no-tmdb-id");
  if (entry.tmdbSeason == null) {
    return await refuse("no-season", entry.tmdbTvId);
  }

  const franchise = fixe ? [] : await getFribbFranchise(entry.tmdbTvId);
  const groupeDouteux = franchise.length > 1 && !isFribbGroupConsistent(franchise);

  let episodes = await getSeasonEpisodes(entry.tmdbTvId, entry.tmdbSeason);
  let season = entry.tmdbSeason;
  let offset = 0;
  if (fixe) {
    if (!episodes) return await refuse("tmdb-error", entry.tmdbTvId, entry.tmdbSeason);
    offset = fixe.decalage;
    episodes = episodes
      .filter((e) => e.episode_number > offset)
      .map((e) => ({ ...e, episode_number: e.episode_number - offset }));
  } else if (!episodes) {
    /* null = panne OU saison inconnue de TMDB. La liste des saisons tranche :
       injoignable ou saison presente → panne, rien en cache ; saison absente →
       la suite est peut-etre rangee dans la saison d'avant (alignOnStartDate). */
    const seasons = await getTvSeasons(entry.tmdbTvId);
    if (!seasons || seasons.some((s) => s.season_number === entry.tmdbSeason)) {
      return await refuse("tmdb-error", entry.tmdbTvId, entry.tmdbSeason);
    }
    const host = seasons
      .filter((s) => s.season_number >= 1 && s.season_number < entry.tmdbSeason!)
      .sort((a, b) => b.season_number - a.season_number)[0];
    const hostEpisodes = host ? await getSeasonEpisodes(entry.tmdbTvId, host.season_number) : null;
    if (host && !hostEpisodes) return await refuse("tmdb-error", entry.tmdbTvId, entry.tmdbSeason);
    const aligned = hostEpisodes ? alignOnStartDate(hostEpisodes, startDate, displayedEpisodes) : null;
    if (!aligned) return await refuse("tmdb-season-missing", entry.tmdbTvId, entry.tmdbSeason);
    episodes = aligned.episodes;
    season = host!.season_number;
    offset = aligned.offset;
  }

  /* A floor, not the old exact equality: a provider that knows
     MORE episodes than we display is normal (it runs ahead on airing shows);
     one that knows FEWER is a suspect mapping — most often Fribb pointing at a
     fused or renumbered season. */
  if (episodes.length < displayedEpisodes) {
    return await refuse("too-few-episodes", entry.tmdbTvId, entry.tmdbSeason);
  }

  /* Garde de fusion — voir l'en-tete. Sans lui, une franchise que TMDB a
     fusionnee en une saison donne a chaque suite les images de la PREMIERE, et
     le plancher ci-dessus laisse passer puisqu'une saison fusionnee est plus
     longue, pas plus courte.
     Mais il juge la FRANCHISE, pas la saison, et c'est trop grossier : Mobile
     Suit Gundam (mesure du 29/08/2026) porte un groupe Fribb de huit entrees
     declare incoherent, alors que sa saison TMDB compte exactement les 43
     episodes qu'on affiche. Il n'avait donc aucune image de TMDB, et gardait
     les screencaps TVDB.
     D'ou la condition, qui ne relache rien : une EGALITE EXACTE rend la fusion
     arithmetiquement impossible, puisqu'une saison fusionnee compte forcement
     plus d'episodes que celle qu'on affiche. Verifie sur le cas d'origine —
     Jujutsu Kaisen, saison TMDB de 59 episodes pour 24 affiches : pas d'egalite,
     le garde continue de refuser. */
  // Un alignement par date vient d'etre prouve episode par episode : le garde
  // de fusion, qui juge la franchise en gros, n'a rien a y ajouter.
  if (groupeDouteux && !offset && episodes.length !== displayedEpisodes) {
    return await refuse("fribb-inconsistent", entry.tmdbTvId, entry.tmdbSeason);
  }

  const stills: TmdbStills = {};
  for (const ep of episodes) {
    const n = Number(ep.episode_number);
    if (!Number.isFinite(n) || n < 1 || n > displayedEpisodes) continue;
    const url = tmdbImageUrl(ep.still_path, STILL_SIZE);
    if (url) stills[n] = url;
  }

  if (Object.keys(stills).length === 0) {
    return await refuse("no-images", entry.tmdbTvId, entry.tmdbSeason);
  }

  /* Cache the WHOLE season, not just the `wanted` subset. `wanted` varies with
     what ani.zip happened to return on this particular request; caching the
     intersection would make the row depend on another provider's transient
     state, and a later request wanting a different episode would get a false
     "no". Filtering to `wanted` is the caller's job, below. */
  const { stills: kept } = mergeWithPrevious({ stills }, previous);
  Object.assign(stills, kept);
  await setCachedStills(
    anilistId,
    {
      stills,
      reason: "ok",
      tvId: entry.tmdbTvId,
      season,
      ...(offset ? { offset } : {}),
    },
    "tmdb",
  );
  console.warn(
    `[tmdb-stills] ${anilistId}: ${Object.keys(stills).length}/${displayedEpisodes} ` +
      `stills (tmdb ${entry.tmdbTvId} s${season}${offset ? ` +${offset}` : ""})`,
  );
  return stills;
}

/* Le POSTER du lecteur occupe toute la largeur (~1300 px) la ou la tuile en
   fait 200 : on ne sert pas la meme taille aux deux endroits, et on ne fait pas
   payer du 1920 a une liste de dix tuiles. Mesure du 26/08/2026 sur Cyberpunk
   ep1 — ani.zip 640x360 (screencap TVDB, sa taille native, il n'a rien de plus),
   TMDB original 1920x1080.

   `w1280` et non `original` : le lecteur fait ~1300 px, donc 1920 est du poids
   qu'aucun pixel ne rend. Mesure du 29/08/2026 sur ce meme still — original
   202 ko, w1280 145 ko. Or ce poster est en course contre la premiere frame de
   la video : tout ce qu'il pese, on l'attend derriere un voile noir. */
const HD_SIZE = "w1280" as const;
const HD_FROM_TILE = new RegExp(`/${STILL_SIZE}/`);

/** L'URL pleine definition d'un still TMDB deja resolu, ou null si ce n'en est
 *  pas un. Pur travail de chaine : `tmdbImageUrl` ne fait que concatener la
 *  taille au chemin, donc l'echange est sur — et surtout il ne coute AUCUNE
 *  requete de plus. Une URL ani.zip (artworks.thetvdb.com) n'a pas de variante
 *  plus grande et ressort telle quelle en null. */
export function hdStillUrl(url: string | null | undefined): string | null {
  if (!url || !HD_FROM_TILE.test(url)) return null;
  return url.replace(HD_FROM_TILE, `/${HD_SIZE}/`);
}

/**
 * Les stills d'ani.zip, ceux de TMDB par-dessus quand il en a un.
 *
 * TMDB PASSE DEVANT, ce qui renverse la regle d'origine (« il ne comble que les
 * trous ») pour deux raisons mesurees le 28/08/2026 :
 *
 *  - la QUALITE. ani.zip sert la screencap TVDB, native 640x360 et rien
 *    au-dessus ; TMDB sert du 1920x1080. Sur une tuile HiDPI et surtout sur le
 *    poster du lecteur, l'ecart se voit.
 *  - le CHOIX. TMDB tient plusieurs images par episode et publie celle que ses
 *    votes designent (`still_path` — c'est la meme selection que lib/tmdb/pick.ts
 *    applique aux backdrops de serie, faite chez eux plutot que chez nous, donc
 *    sans une requete par episode). Cyberpunk ep2 : cinq stills, TMDB retient un
 *    1920x1080 vote 3,3. ani.zip ne choisit rien, il n'a qu'une image.
 *
 * Cela reglait aussi une incoherence : `img` venait d'ani.zip et `imgHd` de
 * TMDB, donc la tuile et le poster du lecteur montraient DEUX images
 * differentes du meme episode (verifie sur Cyberpunk ep2 : voiture en tuile,
 * Terre en poster).
 *
 * Le risque assume est celui que la regle d'origine ecartait : une saison mal
 * mappee ne laisse plus un trou, elle remplace une image juste par une fausse.
 * Ce sont les deux gardes de `getTmdbEpisodeStills` — coherence du groupe Fribb
 * et plancher sur le nombre d'episodes — qui portent desormais seules cette
 * charge.
 */
export async function fillStillGaps(
  anilistId: number,
  displayedEpisodes: number | null,
  baseStills: Record<number, string>,
  startDate?: AniDate,
): Promise<{ stills: Record<number, string>; hd: Record<number, string> }> {
  if (!tmdbEnabled() || !displayedEpisodes || displayedEpisodes <= 0) {
    return { stills: baseStills, hd: {} };
  }

  /* Toute la saison, pas seulement les trous : c'est la meme requete, et
     `getTmdbEpisodeStills` met la saison ENTIERE en cache — la reponse de la
     liste d'episodes est elle-meme cachee 30 jours. */
  const all = new Set<number>();
  for (let n = 1; n <= displayedEpisodes; n++) all.add(n);
  if (all.size === 0) return { stills: baseStills, hd: {} };

  const tmdb = await getTmdbEpisodeStills(anilistId, displayedEpisodes, all, startDate).catch(
    () => EMPTY,
  );

  // forEach, not for..of: tsconfig targets ES5 without downlevelIteration, so
  // iterating a Set directly doesn't compile.
  const merged = { ...baseStills };
  const hd: Record<number, string> = {};
  all.forEach((n) => {
    if (!tmdb[n]) return; // ani.zip garde la ligne : mieux vaut son image que rien
    merged[n] = tmdb[n];
    const big = hdStillUrl(tmdb[n]);
    if (big) hd[n] = big;
  });
  return { stills: merged, hd };
}
