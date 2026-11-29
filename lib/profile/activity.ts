/**
 * L'activité de lecture d'un profil, reconstruite CÔTÉ SERVEUR.
 *
 * Les blocs « Regarde en ce moment » et « Vu récemment » lisaient le
 * localStorage du navigateur qui affiche la page. Sur le profil d'un autre, ils
 * montraient donc la lecture du VISITEUR sous le nom du propriétaire — c'est
 * pourquoi `visibleTo` les masquait, et c'est ce que ce fichier répare.
 *
 * Rien n'est collecté ici : les deux stores dont ils dépendent sont déjà
 * sauvegardés sur le compte par lib/list/cloudSync.ts —
 * `artplayer_settings` sous la catégorie `recent`, `aniscroll:progress` sous la
 * catégorie `progress`. Il n'y a qu'à les déballer.
 *
 * La forme d'un payload est celle que `readKind` écrit : les chaînes brutes du
 * localStorage, indexées par leur clé de stockage. D'où deux étages à défaire,
 * exactement comme `localListFromCloudPayload` le fait pour la liste (voir
 * lib/profile/sources.ts) : la clé, puis le JSON qu'elle porte.
 */

import { rowsFromRaw, type HistoryRow } from "./history";
import { FINISHED_RATIO, finishedEnough, GLANCE_SECONDS, isCompleted, type ProgressEntry } from "../watch/progress";

/** Une ligne d'historique, augmentée de son avancement. */
export type ActivityRow = HistoryRow & {
  /** Avancement dans l'épisode, 0 quand la durée est inconnue. */
  pct: number;
  /** Minutes restantes, `null` quand la durée est inconnue. */
  minutesLeft: number | null;
  done: boolean;
  /**
   * LE PREMIER ÉPISODE DE LA SÉRIE CONSÉCUTIVE qui se termine sur `episode`.
   * Vaut `episode` quand il n'y a rien avant : la ligne parle alors d'un seul
   * épisode. Six épisodes d'affilée donnent `runFrom: 1` sur une ligne dont
   * l'épisode est 6, ce que le widget écrit « Épisodes 1–6 ».
   */
  runFrom: number;
  /** Carte d'un jour plus ancien, reconstruite depuis la table de progression :
   *  pas la dernière lecture de l'anime, donc rien à reprendre. */
  older?: boolean;
  /** Dernier épisode ouvert moins d'une minute (missclic, ou jamais lancé) :
   *  « Vu récemment » et « Reprendre la lecture » le taisent tous deux
   *  (08/11/2026, Luc). */
  glance?: boolean;
  /**
   * LE DERNIER ÉPISODE VU, quand celui de l'historique n'a jamais été lancé
   * (08/11/2026, Luc : « barre à 0 alors que j'ai tout fini ») — l'épisode
   * suivant ouvert d'office à la fin du précédent, sans aucune progression.
   * La carte parle de celui-ci (« Épisodes 7–9 », terminé) ; son lien mène
   * toujours à `episode`, le prochain à regarder.
   */
  lastSeen?: number;
};

export type ProgressMap = Record<string, ProgressEntry>;

/**
 * Sous une minute RÉELLEMENT regardée, un épisode n'est pas « vu » — même
 * « terminé » : un clic au bout de la barre le termine en 10 s. Il ne compte ni
 * dans une série d'épisodes, ni dans la flamme. Les entrées d'avant le compteur
 * `watched` retombent sur la position.
 */
const GLANCE_S = GLANCE_SECONDS;

function watched(p: ProgressEntry | null | undefined): boolean {
  if (!p) return false;
  if (typeof p.watched === "number") return p.watched >= GLANCE_S;
  return isCompleted(p) || Number(p.time) >= GLANCE_S;
}

/** Le JSON porté par une clé de stockage, dans le payload d'une catégorie. */
function unwrap(payload: unknown, key: string): unknown {
  const raw = (payload as any)?.[key];
  if (typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** L'historique du profil, du plus récent au plus ancien. */
export function historyFromCloud(payload: unknown, limit = 12): HistoryRow[] {
  return rowsFromRaw(unwrap(payload, "artplayer_settings"), limit);
}

/**
 * La table de progression du profil, indexée `aniId:episode`.
 *
 * Un objet vide est une valeur normale et non une absence : `clearAllProgress`
 * écrit `"{}"` plutôt que de supprimer la clé, précisément parce que `readKind`
 * saute une clé absente et n'aurait donc jamais poussé l'effacement.
 */
export function progressFromCloud(payload: unknown): ProgressMap {
  const parsed = unwrap(payload, "aniscroll:progress");
  return parsed && typeof parsed === "object" ? (parsed as ProgressMap) : {};
}

/**
 * Le jumeau serveur du `decorate()` qui vivait dans DeviceBlocks.
 *
 * Il prend la table en paramètre au lieu d'appeler `getProgress`, qui lit le
 * localStorage et renvoie donc toujours `null` hors navigateur — l'avancement
 * de tout le monde serait resté à zéro sans que rien n'échoue.
 */
export function decorateRows(rows: HistoryRow[], map: ProgressMap): ActivityRow[] {
  const out: ActivityRow[] = [];
  const others = watchedTimes(map);
  const queue = [...rows];
  for (let qi = 0; qi < queue.length; qi++) {
    const row = queue[qi];
    /* UNE CARTE PAR JOURNÉE. Les épisodes enchaînés le même jour tiennent sur
       une carte (« Épisodes 1–3 ») ; un épisode vu un autre jour ouvre la sienne,
       à sa date. L'historique ne connaît que le dernier épisode : les cartes
       plus anciennes n'ont donc ni `watchId` (elles mènent à la fiche) ni
       vignette d'épisode (elles prennent la couverture). */
    const key = (ep: number) => `${row.aniId}:${ep}`;
    /* Un missclic sur le dernier épisode ouvert garde sa ligne (la reprise en a
       besoin) mais ne s'étend à rien : les cartes repartent de l'épisode d'avant. */
    /* LE DERNIER ÉPISODE VU de la carte (cf. `lastSeen`) :
       - celui de l'historique s'il a été regardé ;
       - sinon, s'il a été ouvert sans être lancé juste après un épisode vu,
         ce dernier ;
       - puis on PROLONGE tant que l'épisode suivant est vu (08/11/2026, Luc) :
         regardé sur un autre appareil, il n'est pas dans l'historique de
         celui-ci. (Plus par le fil AniList depuis le 25/11 : site seulement.) */
    const own = map[key(row.episode)];
    let end: number | null = watched(own)
      ? row.episode
      : !own && row.episode > 1 && watched(map[key(row.episode - 1)])
        ? row.episode - 1
        : null;
    if (end != null) while (watched(map[key(end + 1)])) end++;
    const lastSeen = end != null && end !== row.episode ? end : null;
    /* MOINS D'UNE MINUTE, OU JAMAIS LANCÉ, NE COMPTE PAS (08/11/2026, Luc :
       « ne compte pas un anime regardé moins de 1 minute »). Un épisode ouvert
       sans aucune progression enregistrée n'était pas pris pour un missclic —
       seul celui ouvert quelques secondes l'était — et gardait sa carte, barre
       vide (Apothecary ép. 1, King's Avatar ép. 4). */
    /* UN VIEIL ÉPISODE ROUVERT SANS ÊTRE RELANCÉ ne compte pas non plus
       (25/11/2026, Luc : l'ép. 1 de Firefly Wedding, vu le 14/10, rouvert
       aujourd'hui sans lecture, prenait la carte — datée du 14/10, tombée en
       bas — à la place de l'ép. 7 vu la veille). L'épisode a bien été vu un
       jour, mais pas à CETTE ouverture : sa progression n'a pas été écrite
       depuis. Une vraie relecture la date d'après l'ouverture et garde sa
       carte. Seulement avec un `before` : sans ligne d'avant, rien à reprendre. */
    const stale = !!row.before && !!own && Number(own.updatedAt) < row.at;
    if (stale) end = null;
    const glance = end == null;
    /* ROUVERT MOINS D'UNE MINUTE : RIEN NE CHANGE (08/11/2026, Luc). Le
       lecteur a remplacé la ligne de l'anime à l'ouverture, mais a gardé la
       dernière vraiment regardée (`before`, lib/profile/history.ts) : la ligne
       ouverte est marquée `glance` (et tue partout), et les cartes repartent
       de celle d'avant, comme si on n'avait rien ouvert. */
    if (glance && row.before) {
      out.push({ ...decorate(row, map, row.episode), glance });
      queue.push(row.before);
      continue;
    }
    let last = row.episode;
    let first = true;
    for (;;) {
      const from = first && glance ? last : runStart(map, row.aniId, first && lastSeen ? lastSeen : last, others);
      const at = Number(map[key(first && lastSeen ? lastSeen : last)]?.updatedAt);
      out.push(
        first
          ? {
              /* La date de la PROGRESSION quand il y en a une : l'historique est
                 re-daté à chaque ouverture, même quand l'épisode, déjà terminé,
                 garde la sienne (cf. `rewatching`, lib/watch/progress.ts). */
              ...(lastSeen
                ? {
                    ...decorate({ ...row, episode: lastSeen, ...(at > 0 ? { at } : {}) }, map, from),
                    episode: row.episode,
                    lastSeen,
                    /* Une carte qui dépasse l'épisode de l'historique ne peut
                       plus rouvrir celui-ci (déjà vu) : elle mène à la fiche. */
                    ...(lastSeen > row.episode ? { watchId: null } : {}),
                  }
                : decorate(at > 0 ? { ...row, at } : row, map, from)),
              ...(glance ? { glance } : {}),
            }
          : {
              ...decorate(
                { ...row, episode: last, watchId: null, image: null, episodeTitle: null, at },
                map,
                from,
              ),
              older: true,
            },
      );
      if (from <= 1 || !watched(map[key(from - 1)])) break;
      last = from - 1;
      first = false;
    }
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Sous ce reste, la ligne s'affiche terminée (barre pleine, « Terminé »). */
const NEAR_END_SECONDS = 90;

function decorate(full: HistoryRow, map: ProgressMap, runFrom: number): ActivityRow {
  /* `before` ne sert qu'au calcul : il ne voyage pas jusqu'à la page. */
  const { before: _before, ...row } = full;
  const p = map[`${row.aniId}:${row.episode}`] ?? null;
  /* TOUT PRÈS DE LA FIN = TERMINÉ (24/11/2026, Luc). « 1 min restantes » et
     une barre à 96 %, c'est le générique de fin qu'on a sauté : l'épisode est
     vu. Le seuil de la progression (30 s, isCompleted) reste celui du
     lecteur ; ici, pour l'affichage, une minute et demie. */
  /* PUIS À 80 % (25/11/2026, Luc) : le seuil où le site marque l'épisode vu
     sur la liste (FINISHED_RATIO). « Terminé » ici, « 4 min restantes » là-bas
     pour le même épisode, c'était deux vérités. */
  const done =
    isCompleted(p) ||
    (!!p && p.duration > 0 && (p.duration - p.time <= NEAR_END_SECONDS || p.time / p.duration >= FINISHED_RATIO));
  const pct = done
    ? 100
    : p && p.duration > 0 ? Math.min(100, Math.round((p.time / p.duration) * 100)) : 0;
  const minutesLeft =
    p && p.duration > 0 ? Math.max(0, Math.round((p.duration - p.time) / 60)) : null;
  return { ...row, pct, minutesLeft, done, runFrom };
}

/** Le jour local d'un épisode de la table, `null` quand il n'est pas daté. */
function dayOf(map: ProgressMap, aniId: number, episode: number): number | null {
  const at = Number(map[`${aniId}:${episode}`]?.updatedAt);
  return Number.isFinite(at) && at > 0 ? startOfDay(at) : null;
}

/**
 * Jusqu'où remonte la série d'épisodes qui se termine sur celui-ci.
 *
 * LA SÉRIE S'ARRÊTE AU CHANGEMENT DE JOUR : l'épisode 1 vu il y a deux
 * semaines et le 3 hier ne font pas « Épisodes 1–3 », mais deux cartes. Une
 * entrée non datée ne coupe rien (ancienne table).
 *
 * L'HISTORIQUE NE GARDE QU'UNE LIGNE PAR ANIME — le dernier épisode ouvert.
 * Impossible d'y lire « j'ai enchaîné les six premiers ». La table de
 * progression, elle, a une entrée PAR ÉPISODE (`aniId:episode`) : il suffit de
 * redescendre tant que le précédent y figure.
 *
 * UNE SÉRIE CONSÉCUTIVE, ET PAS LE MINIMUM DE CE QUI EXISTE. Prendre le plus
 * petit épisode vu de l'anime donnerait « 1–10 » à qui a vu les six premiers il
 * y a un an et le dixième ce matin : la ligne annoncerait un enchaînement qui
 * n'a pas eu lieu. En remontant pas à pas, un trou arrête le compte — c'est bien
 * la série qu'on est en train de regarder qui est décrite, et rien d'autre.
 *
 * La boucle est bornée par sa nature : elle ne descend que vers 1.
 */
/*
 * UN AUTRE ANIME ENTRE DEUX ÉPISODES COUPE LA SÉRIE (08/11/2026, Luc). « 5–8 »,
 * puis un épisode d'un autre anime le même jour, puis on reprend le premier :
 * trois cartes — la reprise a la sienne, à sa date — et pas une carte « 5–10 »
 * qui raconterait un enchaînement qui n'a pas eu lieu. `others` : les dates des
 * épisodes vus, avec leur anime (cf. `watchedTimes`).
 */
function runStart(map: ProgressMap, aniId: number, episode: number, others: [number, number][]): number {
  const day = dayOf(map, aniId, episode);
  let first = episode;
  while (first > 1 && watched(map[`${aniId}:${first - 1}`])) {
    const prev = dayOf(map, aniId, first - 1);
    if (day != null && prev != null && prev !== day) break;
    const a = Number(map[`${aniId}:${first - 1}`]?.updatedAt);
    const b = Number(map[`${aniId}:${first}`]?.updatedAt);
    if (a > 0 && b > 0 && others.some(([t, id]) => id !== aniId && t > Math.min(a, b) && t < Math.max(a, b))) break;
    first--;
  }
  return first;
}

/* `withFeed` (08/11/2026) complétait cette table par le fil AniList pour les
   cartes de « Vu récemment ». Retiré le 25/11/2026 (Luc) : ces cartes ne
   parlent que de ce qui a été vu SUR LE SITE (cf. activityFromCloud). */

/** Les épisodes vus de la table, `[date, anime]`. */
function watchedTimes(map: ProgressMap): [number, number][] {
  const out: [number, number][] = [];
  for (const [k, e] of Object.entries(map || {})) {
    const at = Number(e?.updatedAt);
    if (at > 0 && watched(e)) out.push([at, Number(k.split(":")[0])]);
  }
  return out;
}

/**
 * LA SÉRIE : depuis combien de jours d'affilée a-t-on regardé quelque chose.
 *
 * ELLE SE LIT DANS LA TABLE DE PROGRESSION, PAS DANS L'HISTORIQUE. Celui-ci ne
 * garde qu'UNE ligne par anime (le dernier épisode ouvert) et n'en garde que
 * douze : il ne peut pas répondre « ai-je regardé quelque chose mardi ? » —
 * douze lignes ne peuvent pas décrire trente jours. La table de progression, au
 * contraire, a une entrée par ÉPISODE et chacune porte la date de sa dernière
 * écriture : c'est un vrai journal des jours de lecture.
 *
 * LE JOUR EST CELUI DU CALENDRIER LOCAL, et pas une tranche de 24 h : la série
 * répond à « hier, aujourd'hui », ce que les gens comptent en couchers de
 * soleil et pas en heures écoulées. D'où `setHours(0,0,0,0)` pour dater, et un
 * pas en arrière par `setDate(-1)` PLUTÔT QUE PAR SOUSTRACTION DE 86 400 000 :
 * deux fois l'an un jour local ne dure pas 24 h, et le pas fixe tomberait à
 * 23 h ou 01 h du jour précédent — jamais sur son minuit, donc une série cassée
 * net au changement d'heure.
 *
 * LA JOURNÉE EN COURS NE COMPTE PAS CONTRE SOI. Ne rien avoir regardé
 * aujourd'hui ne casse pas la série : la journée n'est pas finie. Le compte
 * part donc d'aujourd'hui s'il y a une trace, sinon d'hier — et seulement si
 * hier en a une, faute de quoi la série est bien à zéro.
 */
function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function dayBefore(ms: number): number {
  const d = new Date(ms);
  d.setDate(d.getDate() - 1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * LES ÉPISODES DATÉS, toutes sources confondues (03/11/2026, Luc).
 *
 * La table de progression (ce qui a été vu SUR AniScroll) et le fil d'activité
 * AniList (tout ce qui a été marqué vu sur AniList, avec l'heure, depuis la
 * création du compte AniList — cf. lib/anilist/feedImport.ts). Un épisode
 * présent dans les deux ne compte qu'une fois : regardé ici, il est aussi
 * poussé sur AniList, qui en écrit une ligne à quelques minutes près. La ligne
 * AniList est donc écartée quand la table a le même épisode dans les 12 h.
 *
 * Le fil ne connaît pas la durée : 24 min, regardées en entier.
 */
export type FeedEvent = [number, number, number];
/** `ep` : le numéro de l'épisode (0 si illisible). */
type Watch = { at: number; aniId: number; dur: number; seen: number; ep: number };

function watchesOf(map: ProgressMap, feed?: FeedEvent[] | null): Watch[] {
  const out: Watch[] = [];
  const here = new Map<string, number>();
  /* LE FIL ANILIST FAIT FOI QUAND IL EXISTE (10/11/2026, Luc : « tout ça est
     faux, regarde par rapport à AniList »). La table de progression note aussi
     les essais du lecteur (des épisodes « vus » à une minute d'écart les
     01-03/10) et les ouvertures de quelques secondes ; ce que le site fait
     vraiment regarder part de toute façon sur AniList, qui l'a donc déjà. */
  const feedOnly = Array.isArray(feed) && feed.length > 0;
  /* SAUF CE QUI EST PLUS RÉCENT QUE LE FIL (25/11/2026). Le fil n'est relu
     qu'une fois par demi-heure par le navigateur du propriétaire
     (lib/anilist/feedImport.ts) : l'épisode fini il y a dix minutes est déjà
     sur AniList, pas encore dans notre copie. La table le donne d'ici là. */
  let lastFeed = 0;
  /* D-1 (28/11/2026) : la table et le fil viennent d'un navigateur. Une date
     future, un épisode n° 1e9, une durée de dix jours sont ignorés ici (ni
     flamme, ni heatmap, ni binge), sans toucher au stockage. */
  const maxAt = Date.now() + 86_400_000;
  const okEp = (n: number) => n >= 0 && n <= 10_000;
  if (feedOnly) for (const f of feed!) if (Array.isArray(f) && Number(f[0]) * 1000 <= maxAt) lastFeed = Math.max(lastFeed, Number(f[0]) * 1000 || 0);
  for (const [k, e] of Object.entries(map || {})) {
    const at = Number(e?.updatedAt);
    if (at > maxAt || !okEp(Number(k.split(":")[1]) || 0)) continue;
    // La table vient d'un navigateur : une entrée sans date, ou datée de
    // n'importe quoi, ne doit pas inventer un jour de lecture.
    /* SEULS LES ÉPISODES FINIS (25/11/2026, Luc : « le calendrier prend que
       les épisodes finis »). Un épisode commencé, vu à moitié, n'est pas un
       épisode vu — sur la liste non plus. Fini = 80 % (le générique se saute),
       et une minute réellement regardée (un clic au bout de la barre ne finit
       rien). */
    if (!(Number.isFinite(at) && at > 0) || !finishedEnough(e)) continue;
    if (feedOnly && at <= lastFeed) continue;
    const aniId = Number(k.split(":")[0]);
    if (!Number.isFinite(aniId) || aniId <= 0) continue;
    /* D-1 : 6 h au plus pour un épisode (les films les plus longs tiennent). */
    const dur = Number(e.duration) > 0 ? Math.min(Number(e.duration), 6 * 3600) : 24 * 60;
    const seen = typeof e.watched === "number" ? Math.min(e.watched, 6 * 3600) : Math.min(Number(e.time) || 0, dur);
    out.push({ at, aniId, dur, seen, ep: Number(k.split(":")[1]) || 0 });
    here.set(k, at);
  }
  for (const f of feed || []) {
    if (!Array.isArray(f)) continue;
    const at = Number(f[0]) * 1000;
    const aniId = Number(f[1]);
    if (!(at > 0) || !(aniId > 0) || at > maxAt || !okEp(Number(f[2]) || 0)) continue;
    const mine = here.get(`${aniId}:${f[2]}`);
    if (mine != null && Math.abs(mine - at) < 12 * 3_600_000) continue;
    out.push({ at, aniId, dur: 24 * 60, seen: 24 * 60, ep: Number(f[2]) || 0 });
  }
  return out;
}

export function watchStreak(map: ProgressMap, now = Date.now(), feed?: FeedEvent[] | null): number {
  const days = new Set<number>();
  for (const w of watchesOf(map, feed)) days.add(startOfDay(w.at));
  if (!days.size) return 0;

  const today = startOfDay(now);
  let cursor = days.has(today) ? today : dayBefore(today);
  let n = 0;
  while (days.has(cursor)) {
    n++;
    cursor = dayBefore(cursor);
  }
  return n;
}

/**
 * LE JOURNAL DES JOURS REGARDÉS, pour le calendrier du profil.
 *
 * Même source que la flamme : chaque épisode de la table porte la date de sa
 * dernière écriture. Un épisode compte le jour où il a été vu (une minute
 * réelle au moins, comme partout) ; revu plus tard, il passe au jour du
 * revisionnage — la table ne garde qu'une date par épisode.
 *
 * La clé est le jour LOCAL « AAAA-MM-JJ ». `a` liste les animes du jour, le
 * plus regardé d'abord, TOUS (Luc, 25/10) : la case montre le premier, les
 * autres en anneaux autour d'elle au survol. Bornée à `maxDays` en arrière : c'est ce qui voyage dans la page
 * d'un visiteur, et un an suffit à un calendrier qu'on feuillette mois par mois.
 *
 * À égalité d'épisodes, l'anime vu le PREMIER dans la journée passe devant
 * (02/11/2026, Luc) — avant, l'ordre interne de la table décidait.
 */
export type WatchDay = {
  n: number;
  a: number[];
  /** Épisodes de chaque anime de `a`, dans le même ordre. Absent des jours
   *  servis avant le 02/11/2026. */
  c?: number[];
  /** Le plus haut numéro d'épisode vu ce jour-là, pour chaque anime de `a`
   *  (06/11/2026) : le bingo y lit si le DERNIER épisode a été vu pendant la
   *  période, ce qui seul fait un anime « terminé » pendant la période. */
  e?: number[];
  /** Le plus BAS numéro d'épisode vu ce jour-là, même ordre (06/11/2026) : un
   *  jour dont tous les épisodes dépassent la fiche AniList est un essai. */
  f?: number[];
};
export type WatchDays = Record<string, WatchDay>;

export function dayKey(ms: number): string {
  const d = new Date(ms);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const j = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${j}`;
}

/* 1000 jours (03/11/2026) : avec le fil AniList, la heatmap remonte près de trois ans
   en arrière. Le journal voyage dans la page des visiteurs : ~40 octets par
   jour regardé, une vingtaine de Ko au pire. */
export function watchDays(
  map: ProgressMap,
  now = Date.now(),
  maxDays = 1000,
  feed?: FeedEvent[] | null,
): WatchDays {
  const since = now - maxDays * 86_400_000;
  const per = new Map<string, Map<number, { c: number; first: number; e: number; f: number }>>();
  for (const { at, aniId, ep } of watchesOf(map, feed)) {
    if (!(at > since && at <= now + 86_400_000)) continue;
    const day = dayKey(at);
    let byAnime = per.get(day);
    if (!byAnime) per.set(day, (byAnime = new Map()));
    const cur = byAnime.get(aniId);
    if (cur) {
      cur.c += 1;
      cur.first = Math.min(cur.first, at);
      cur.e = Math.max(cur.e, ep);
      cur.f = Math.min(cur.f, ep);
    } else byAnime.set(aniId, { c: 1, first: at, e: ep, f: ep });
  }
  const out: WatchDays = {};
  per.forEach((byAnime, day) => {
    let n = 0;
    byAnime.forEach((v) => (n += v.c));
    const sorted = Array.from(byAnime.entries()).sort((x, y) => y[1].c - x[1].c || x[1].first - y[1].first);
    out[day] = { n, a: sorted.map(([id]) => id), c: sorted.map(([, v]) => v.c), e: sorted.map(([, v]) => v.e), f: sorted.map(([, v]) => v.f) };
  });
  return out;
}

/**
 * LA JOURNÉE RECORD (03/11/2026, Luc) : le jour où l'on a vu le plus
 * d'épisodes. Elle remplace « le plus long binge » le même jour : une ligne
 * AniList « épisodes 1 - 8 » date les huit épisodes de la même seconde, et
 * une session calculée à la minute près n'avait plus de sens. Le jour, lui, est
 * juste quelle que soit la source.
 *
 * Le jour LOCAL (fuseau du serveur côté visiteur, cf. la réserve plus bas). À
 * égalité d'épisodes, le plus de minutes, puis le plus récent. `a` liste les
 * animes du jour, le plus regardé d'abord ; `o` dans l'ordre où on les a vus.
 * Le type garde son nom `Binge` : le bloc s'appelle toujours `binge`.
 */
export type Binge = {
  n: number;
  minutes: number;
  start: number;
  end: number;
  a: number[];
  /** Épisodes de chaque anime de `a`, dans le même ordre (absent avant le 03/11). */
  c?: number[];
  /** Les animes dans l'ORDRE DE VISIONNAGE (premier épisode vu d'abord). */
  o?: number[];
};

export function busiestDay(map: ProgressMap, feed?: FeedEvent[] | null): Binge | null {
  const eps = watchesOf(map, feed);
  if (!eps.length) return null;
  eps.sort((x, y) => x.at - y.at);
  const byDay = new Map<string, Watch[]>();
  for (const w of eps) {
    const k = dayKey(w.at);
    const list = byDay.get(k);
    if (list) list.push(w);
    else byDay.set(k, [w]);
  }
  let best: Binge | null = null;
  byDay.forEach((run) => {
    const per = new Map<number, number>();
    const order: number[] = [];
    let secs = 0;
    for (const r of run) {
      if (!per.has(r.aniId)) order.push(r.aniId);
      per.set(r.aniId, (per.get(r.aniId) ?? 0) + 1);
      secs += r.seen;
    }
    const minutes = Math.round(secs / 60);
    const end = run[run.length - 1].at;
    const b = best as Binge | null;
    if (b && (run.length < b.n || (run.length === b.n && (minutes < b.minutes || (minutes === b.minutes && end < b.end)))))
      return;
    const sorted = Array.from(per.entries()).sort((x, y) => y[1] - x[1]);
    best = {
      n: run.length,
      minutes,
      start: run[0].at - run[0].dur * 1000,
      end,
      a: sorted.map(([id]) => id),
      c: sorted.map(([, c]) => c),
      o: order,
    };
  });
  return best;
}

/** Les deux catégories dont dépend l'activité, et la série qu'elles portent. */
/**
 * Combien de lignes d'historique on lit avant d'écarter les coups d'œil.
 * Douze ne suffisaient pas (25/11/2026) : neuf ép. 1 ouverts en rafale en
 * occupaient neuf, et une vraie lecture de la veille était dixième — trois
 * ouvertures de plus et elle disparaissait. Une ligne par anime, quelques
 * centaines d'octets chacune.
 */
export const HISTORY_ROWS = 40;

export function activityFromCloud(
  payloads: { recent?: unknown; progress?: unknown; feed?: FeedEvent[] | null },
  limit = 12,
): { rows: ActivityRow[]; streak: number; days: WatchDays; binge: Binge | null } {
  const feed = payloads.feed;
  /* La table est déballée UNE fois et servie aux deux : les lignes en tirent
     leur avancement, la série ses jours. La reparser pour chacun coûterait un
     `JSON.parse` de plus sur un objet qui grandit à chaque épisode vu. */
  const map = progressFromCloud(payloads.progress);
  return {
    /* CE QUI A ÉTÉ VU SUR LE SITE, ET RIEN D'AUTRE (25/11/2026, Luc). Le fil
       AniList complétait la table (`withFeed`, 08/11) : « Vu récemment » et
       « Reprendre » parlaient alors d'épisodes jamais ouverts ici — marqués sur
       AniList, vus ailleurs — et Reprendre proposait la suite de ce que la base
       disait, pas de ce qu'on venait de regarder. Le fil sert au calendrier. */
    rows: decorateRows(historyFromCloud(payloads.recent, limit), map),
    /* Le fuseau est celui du SERVEUR (UTC en production), pas celui du
       propriétaire : sa journée peut donc basculer quelques heures trop tôt ou
       trop tard sur le profil vu par un visiteur. Chez lui, la série est
       recalculée dans son navigateur, donc juste (cf. DeviceBlocks.tsx). */
    streak: watchStreak(map, Date.now(), feed),
    /* Même réserve de fuseau que la série : chez lui, le calendrier est
       recompté dans son navigateur. Le fil AniList s'y ajoute (03/11/2026). */
    days: watchDays(map, Date.now(), 1000, feed),
    binge: busiestDay(map, feed),
  };
}
