/**
 * Per-episode playback progress — "continue where you left off".
 *
 * Progress is keyed on `${aniId}:${episode}` ONLY (never the server), so the
 * resume point is shared across every player/server: stop at 10 min on one
 * server, switch servers, and you're still at 10 min.
 *
 * Stored as a single localStorage map so a whole anime's progress is one
 * read/write. Each entry records the last position, the episode duration, and
 * when it was touched (for pruning / "recently watched" ordering).
 *
 * "Completed" is represented implicitly: when the saved position is within
 * END_THRESHOLD of the duration we treat the episode as finished, so a rewatch
 * starts from 0 instead of resuming at 99%. Advancing to the next episode marks
 * the previous one complete via `markComplete`, satisfying "moving on = watched
 * to the end" even when the user skips the final seconds.
 */

import { touchHistory } from "../profile/history";

const KEY = "aniscroll:progress";

/** Don't persist the first few seconds — a fresh resume seek hasn't applied
 *  yet, and saving 0–N here would clobber the very point we want to restore. */
export const MIN_SAVE_SECONDS = 5;

/** Within this many seconds of the end the episode counts as completed; we
 *  stop saving a resume point and a rewatch starts clean from 0. */
export const END_THRESHOLD_SECONDS = 30;

export type ProgressEntry = {
  /** Last playback position, in seconds. */
  time: number;
  /** Episode duration when last saved, in seconds (0 if unknown). */
  duration: number;
  /** Epoch ms of the last write. */
  updatedAt: number;
  /**
   * Secondes RÉELLEMENT regardées (25/10/2026). La position ne le dit pas : un
   * clic au bout de la barre met `time` à la fin et l'épisode passe « terminé »
   * après 10 s. Absent sur les entrées plus anciennes.
   */
  watched?: number;
};

type ProgressMap = Record<string, ProgressEntry>;

/**
 * Le temps regardé, compté en mémoire d'une remontée à l'autre. Une avance de
 * position ne compte que si elle tient dans le temps écoulé (vitesse ×2.5 au
 * plus) : un saut en avant n'est pas du visionnage.
 */
/** `w` : le total regardé (séances précédentes comprises) ; `s` : ce qui a été
 *  regardé depuis l'ouverture de CETTE page. */
const played = new Map<string, { t: number; at: number; w: number; s: number }>();

function trackPlayed(key: string, time: number): { w: number; s: number } {
  const now = Date.now();
  let a = played.get(key);
  if (!a) {
    /* Une reprise poursuit le compte ; un épisode TERMINÉ qu'on rouvre est un
       nouveau visionnage, qui repart de zéro. */
    const stored = readMap()[key];
    a = { t: time, at: now, w: isCompleted(stored) ? 0 : Number(stored?.watched) || 0, s: 0 };
    played.set(key, a);
    return a;
  }
  const d = time - a.t;
  const elapsed = (now - a.at) / 1000;
  if (d > 0 && d <= elapsed * 2.5 + 2) {
    a.w += d;
    a.s += d;
  }
  a.t = time;
  a.at = now;
  return a;
}

/**
 * UNE SERIE TERMINEE REPART DE 0 (19/12/2026, Luc), sauf « En revisionnage ».
 * Les ids des series au statut Termine, tenus par lib/list/finies ; cle absente :
 * la reprise habituelle. Prefixe a point : hors de la sauvegarde du compte.
 * La meme regle est ecrite en ES5 dans lib/watch/earlySource.ts (IMAGE_SCRIPT).
 */
export const FINIES_KEY = "aniscroll.finies";
export const FINIES_EVENT = "aniscroll:finies";
/** La seance en cours garde sa position : recharger ne renvoie pas a 0. */
export const SEANCE_MS = 30 * 60_000;

let finies: { texte: string | null; ids: Set<number> } = { texte: null, ids: new Set() };
function serieFinie(aniId: number | string): boolean {
  try {
    const texte = localStorage.getItem(FINIES_KEY);
    if (texte !== finies.texte) finies = { texte, ids: new Set(JSON.parse(texte || "[]")) };
    return finies.ids.has(Number(aniId));
  } catch {
    return false;
  }
}

/** Sous une minute réellement regardée, un épisode n'est pas « vu ». */
export const GLANCE_SECONDS = 60;

/**
 * UN ÉPISODE TERMINÉ GARDE SA DATE ET SON STATUT quand on le rouvre (25/10/2026,
 * Luc). Rouvrir l'épisode 2 une semaine plus tard écrasait « terminé il y a deux
 * semaines » par « en cours, il y a une semaine », et le profil cassait la série
 * « Épisodes 1–2 » en deux cartes.
 *
 * SAUF SI L'ON RECOMMENCE L'ANIME. Le revisionnage s'installe, après une minute
 * réellement regardée, sur l'épisode 1, puis sur chaque épisode dont le
 * précédent a été revu APRÈS lui — on refait la série dans l'ordre.
 *
 * Contrepartie : un épisode terminé, revu à part puis arrêté en route, ne garde
 * pas de point de reprise.
 */
function rewatching(map: ProgressMap, aniId: number | string, episode: number | string, w: number) {
  if (w < GLANCE_SECONDS) return false;
  const ep = Number(episode);
  if (ep <= 1) return true;
  const self = map[progressKey(aniId, episode)];
  const prev = map[progressKey(aniId, ep - 1)];
  return !!prev && !retiree(prev) && Number(prev.updatedAt) > Number(self?.updatedAt);
}

/**
 * Emis a CHAQUE remontee de position du lecteur, y compris celles qu'on ne
 * persiste pas (debut d'episode, zone de fin). L'ecriture localStorage est
 * throttlee et muette : un `storage` event ne se declenche pas dans l'onglet
 * qui ecrit, donc sans ce signal la liste d'episodes ne peut pas suivre la
 * lecture en direct — sa barre ne bougeait qu'au rechargement.
 *
 * Volontairement une notification SANS re-render : l'abonne (cf. la barre de
 * la liste d'episodes) ecrit directement dans le DOM. Repasser par un state
 * React ferait re-rendre toute la liste toutes les 3 s, ce qui se voit sur un
 * catalogue de 1000 episodes.
 */
export const PROGRESS_EVENT = "aniscroll:progress-tick";

export type ProgressTick = {
  aniId: number | string;
  episode: number | string;
  /** Position courante, ou -1 quand la remontee ne porte QUE la duree. */
  time: number;
  duration: number;
};

function emitTick(detail: ProgressTick): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent<ProgressTick>(PROGRESS_EVENT, { detail }));
  } catch {
    /* best-effort */
  }
}

function progressKey(aniId: number | string, episode: number | string): string {
  return `${aniId}:${episode}`;
}

/**
 * La table entière de CET appareil, `{}` hors navigateur.
 *
 * Exportée depuis que l'avancement se calcule aussi à partir d'une table venue
 * d'ailleurs (celle du compte d'un autre, cf. lib/profile/activity.ts) : les
 * appelants qui décorent une liste de lignes prennent la table en paramètre, et
 * il leur faut donc un moyen d'obtenir celle d'ici. Un `getProgress` par ligne
 * relirait et reparserait le localStorage à chaque appel.
 */
export function readProgressMap(): ProgressMap {
  return readMap();
}

function readMap(): ProgressMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ProgressMap) : {};
  } catch {
    return {};
  }
}

function writeMap(map: ProgressMap): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* quota / private-mode — progress is best-effort, never throw */
  }
}

/**
 * RETIRE DE L'HISTORIQUE (02/01/2027). Effacer la cle ne suffit pas : la fusion du compte, episode par episode, la
 * rapportait. On laisse une entree vide et datee d'aujourd'hui, qui gagne partout ; pour tout lecteur de la table,
 * c'est un episode jamais vu.
 */
const retiree = (e: ProgressEntry | null | undefined) => !!e && !e.time && !e.duration && e.watched === 0;
export { retiree as isRemoved };

/** Retire des episodes de l'historique, ou tout l'anime. Ni la liste ni AniList ne bougent. */
export function removeProgress(aniId: number | string, episodes?: number[]): void {
  if (typeof window === "undefined") return;
  const map = readMap();
  const debut = `${aniId}:`;
  const cles = episodes ? episodes.map((e) => progressKey(aniId, e)) : Object.keys(map).filter((k) => k.startsWith(debut));
  for (const k of cles) {
    if (map[k]) map[k] = { time: 0, duration: 0, watched: 0, updatedAt: Math.max(Date.now(), Number(map[k].updatedAt) + 1 || 0) };
    played.delete(k);
  }
  writeMap(map);
  /* L'autre magasin : une ligne par anime, le dernier episode ouvert. */
  try {
    const recent = JSON.parse(localStorage.getItem("artplayer_settings") || "{}") || {};
    for (const [k, v] of Object.entries<any>(recent)) {
      if (String(v?.aniId) === String(aniId) && (!episodes || episodes.includes(Number(v.episode)))) delete recent[k];
    }
    localStorage.setItem("artplayer_settings", JSON.stringify(recent));
  } catch {
    /* best-effort */
  }
  touchHistory();
  emitTick({ aniId, episode: episodes?.[0] ?? 0, time: -1, duration: 0 });
}

/** True when `entry` is close enough to the end to be considered finished. */
export function isCompleted(entry: ProgressEntry | null | undefined): boolean {
  if (!entry || !entry.duration) return false;
  return entry.time >= entry.duration - END_THRESHOLD_SECONDS;
}

/**
 * L'épisode a-t-il été REGARDÉ (une minute au moins, GLANCE_SECONDS) — pas
 * seulement ouvert, ni terminé d'un clic au bout de la barre. Les entrées
 * d'avant le compteur `watched` retombent sur la position. Même règle que
 * `watched()` de lib/profile/activity.ts.
 */
export function watchedEnough(entry: ProgressEntry | null | undefined): boolean {
  if (!entry) return false;
  if (typeof entry.watched === "number") return entry.watched >= GLANCE_SECONDS;
  return isCompleted(entry) || Number(entry.time) >= GLANCE_SECONDS;
}

/**
 * Au-delà de cette part de l'épisode, il est FINI (25/11/2026, Luc : « à 85 %
 * la personne a fini, la plupart sautent le générique »). Le seuil par défaut
 * de l'envoi à la liste (syncPrefs.syncThreshold) : ce que le site compte comme
 * fini est ce qu'il aurait marqué vu sur AniList. Constant, et pas le réglage
 * du navigateur : le rendu serveur (profil vu par un visiteur) doit compter
 * pareil.
 */
export const FINISHED_RATIO = 0.8;

/** L'épisode a-t-il été regardé JUSQU'AU BOUT (ou presque) — pas seulement commencé. */
export function finishedEnough(entry: ProgressEntry | null | undefined): boolean {
  if (!entry || !watchedEnough(entry)) return false;
  if (isCompleted(entry)) return true;
  const d = Number(entry.duration);
  return d > 0 && Number(entry.time) / d >= FINISHED_RATIO;
}

/**
 * Annonce la duree du fichier des que le lecteur la connait, sans attendre
 * qu'on ait regarde quoi que ce soit. La liste d'episodes affiche une duree
 * estimee tant que personne n'a mesure l'episode ; des que le fichier est
 * charge, c'est LUI qui fait foi, et il n'y a aucune raison d'attendre la
 * premiere sauvegarde de position (3 s de lecture) pour le dire.
 *
 * `time: -1` signale une remontee sans position : les abonnes qui suivent
 * l'avancement doivent l'ignorer, ceux qui affichent la duree la prennent.
 */
export function publishDuration(
  aniId: number | string,
  episode: number | string,
  duration: number,
): void {
  if (aniId == null || episode == null) return;
  if (!Number.isFinite(duration) || duration <= 0) return;
  emitTick({ aniId, episode, time: -1, duration });
}

/** Raw saved entry for an episode (or null). */
export function getProgress(
  aniId: number | string,
  episode: number | string,
): ProgressEntry | null {
  if (aniId == null || episode == null) return null;
  const e = readMap()[progressKey(aniId, episode)];
  return e && !retiree(e) ? e : null;
}

/**
 * The position to resume playback from. Returns 0 when there's nothing useful
 * to resume to — no saved point, the episode was completed, or the saved point
 * is in the ignore window at the very start.
 */
export function getResumeTime(
  aniId: number | string,
  episode: number | string,
): number {
  const entry = getProgress(aniId, episode);
  if (!entry) return 0;
  if (isCompleted(entry)) return 0;
  if (entry.time < MIN_SAVE_SECONDS) return 0;
  if (serieFinie(aniId)) {
    /* Deja lu dans cette page (changement de lecteur) : ou l'on en est, pas
       l'ancienne position, que la base garde tant qu'une minute n'est pas revue. */
    const ici = played.get(progressKey(aniId, episode));
    if (ici) return ici.t < MIN_SAVE_SECONDS ? 0 : Math.round(ici.t * 100) / 100;
    if (Date.now() - entry.updatedAt > SEANCE_MS) return 0;
  }
  /* Au centieme : le navigateur arrondit `currentTime`, et le lecteur compare
     la position atteinte a celle-ci A L'EGALITE (un ecart = un saut de plus). */
  return Math.round(entry.time * 100) / 100;
}

/**
 * L'episode a ouvrir d'apres la seule progression de CET appareil : le dernier
 * touche, ou le suivant s'il est fini. 1 quand on ne sait rien. Sert de pari a
 * la fiche tant que la liste AniList n'est pas arrivee.
 */
export function episodeLocal(aniId: number | string): number {
  const debut = `${aniId}:`;
  let ep = 0;
  let vu: ProgressEntry | null = null;
  for (const [k, e] of Object.entries(readMap())) {
    if (!k.startsWith(debut) || retiree(e) || (vu && vu.updatedAt >= e.updatedAt)) continue;
    const n = parseInt(k.slice(debut.length), 10);
    if (n > 0) {
      ep = n;
      vu = e;
    }
  }
  if (!ep) return 1;
  return finishedEnough(vu) || isCompleted(vu) ? ep + 1 : ep;
}

/**
 * Persist the current position for an episode. No-ops in the first few seconds
 * and in the trailing END_THRESHOLD window (the latter is handled as "complete"
 * by `markComplete` / natural end instead, so we don't leave a 99% resume).
 */
export function saveProgress(
  aniId: number | string,
  episode: number | string,
  time: number,
  duration: number,
  /** `force` : un lien horodaté atteint, qui fixe le point de reprise sans
   *  qu'on ait rien regardé (cf. UniversalPlayer). */
  opts: { force?: boolean } = {},
): void {
  if (aniId == null || episode == null) return;
  if (!Number.isFinite(time)) return;
  // Le signal part AVANT les garde-fous d'ecriture : les deux fenetres qu'on
  // ne persiste pas (les premieres secondes, la zone de fin) sont justement
  // celles ou la barre doit continuer d'avancer a l'ecran.
  emitTick({ aniId, episode, time, duration });
  const { w: watched, s: session } = trackPlayed(progressKey(aniId, episode), time);
  if (time < MIN_SAVE_SECONDS) return;
  /* Une seule lecture de la table : appele toutes les 3 s pendant la lecture. */
  const map = readMap();
  const trouve = map[progressKey(aniId, episode)];
  const known = retiree(trouve) ? undefined : trouve;
  if (known && !opts.force) {
    /* RIEN REGARDÉ SUR CETTE PAGE, RIEN DE RÉÉCRIT (24/11/2026, Luc). Rouvrir
       un vieil onglet replace la vidéo au point de reprise : ce saut remonte une
       position, et l'épisode était re-daté à maintenant (Ramparts of Ice S2
       ép. 8, « il y a 8 h » sans l'avoir revu). */
    if (session <= 0) return;
    /* UN RETOUR EN ARRIÈRE NE S'ÉCRIT QU'APRÈS UNE MINUTE RÉELLEMENT REGARDÉE.
       Une reprise qui n'a pas pris (lecteur parti de 0, clic, une seconde de
       lecture) écrasait le point de reprise : ép. 4 à 15 s sur 25:52 le 17/11,
       ép. 8 remis à zéro le 24/11. Revenir en arrière exprès pour revoir une
       scène s'écrit dès qu'on l'a regardée une minute. */
    if (!isCompleted(known) && time < Number(known.time) && session < GLANCE_SECONDS) return;
  }
  /* RIEN N'EST ENREGISTRE AVANT UNE MINUTE REELLEMENT REGARDEE (10/11/2026,
     Luc : « on est d'accord, une minute minimum avant »). Ni point de reprise,
     ni date, ni ligne d'historique : un episode ouvert puis quitte n'a rien
     laisse. Un episode deja connu continue d'etre suivi. */
  if (watched < GLANCE_SECONDS && !known) return;
  if (Number.isFinite(duration) && duration > 0 && time >= duration - END_THRESHOLD_SECONDS) {
    // In the end zone — let the natural-end / next-episode path mark it
    // complete rather than storing a near-the-end resume point.
    return;
  }
  if (isCompleted(known) && !rewatching(map, aniId, episode, watched)) return;
  map[progressKey(aniId, episode)] = {
    time,
    duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
    updatedAt: Date.now(),
    watched: Math.round(watched),
  };
  writeMap(map);
}

/** Une minute reellement regardee, cette seance ou une precedente : le seuil
 *  sous lequel rien ne s'enregistre ni ne se synchronise. */
export function hasWatchedMinute(aniId: number | string, episode: number | string): boolean {
  const key = progressKey(aniId, episode);
  if ((played.get(key)?.w ?? 0) >= GLANCE_SECONDS) return true;
  return watchedEnough(readMap()[key]);
}

/**
 * Mark an episode as fully watched. Used when the user advances to the next
 * episode (the previous one is implicitly finished) and when the video ends.
 * We store `time = duration` so `isCompleted` is true and a rewatch starts at 0.
 */
export function markComplete(
  aniId: number | string,
  episode: number | string,
  duration?: number,
): void {
  if (aniId == null || episode == null) return;
  const map = readMap();
  const key = progressKey(aniId, episode);
  /* Meme regle que `saveProgress` : « passer a l'episode suivant » ne rend pas
     vu un episode regarde moins d'une minute. */
  if (!hasWatchedMinute(aniId, episode)) return;
  const dur =
    Number.isFinite(duration) && (duration as number) > 0
      ? (duration as number)
      : map[key]?.duration || 1;
  const watched = played.get(key)?.w ?? map[key]?.watched;
  /* Déjà terminé : on ne le re-date qu'après un vrai revisionnage, pas sur un
     clic au bout de la barre ni sur le passage à l'épisode suivant. */
  const session = Number(played.get(key)?.w) || 0;
  if (
    isCompleted(map[key]) &&
    !rewatching(map, aniId, episode, session) &&
    // Revu seul mais EN ENTIER (80 % réellement regardés) : il prend la date.
    session < dur * 0.8
  ) {
    emitTick({ aniId, episode, time: dur, duration: dur });
    return;
  }
  map[key] = {
    time: dur,
    duration: dur,
    updatedAt: Date.now(),
    ...(watched != null ? { watched: Math.round(watched) } : {}),
  };
  writeMap(map);
  emitTick({ aniId, episode, time: dur, duration: dur });
}

/**
 * Toutes les positions connues pour un anime, indexees par numero d'episode.
 * Une seule lecture + un seul JSON.parse pour toute la liste, la ou un appel
 * a `getProgress` par ligne en faisait un par episode.
 */
export function getAnimeProgress(
  aniId: number | string,
): Record<string, ProgressEntry> {
  const out: Record<string, ProgressEntry> = {};
  if (aniId == null) return out;
  const prefix = `${aniId}:`;
  for (const [key, entry] of Object.entries(readMap())) {
    if (key.startsWith(prefix) && !retiree(entry)) out[key.slice(prefix.length)] = entry;
  }
  return out;
}

/** Wipe ALL local watch history. Used by the "Clear watch history" settings
 *  action. Clears both the resume-position map (`aniscroll:progress`) AND the
 *  watch-history store the "recently watched" page reads (`artplayer_settings`,
 *  which holds the per-episode rows for anonymous users / the local mirror).
 *
 *  EMPTIED, NOT REMOVED — and that distinction is the whole fix. For a
 *  signed-in account these two keys are backed up by lib/list/cloudSync, whose
 *  `readKind` reports an ABSENT key as `null`. A null payload is skipped by
 *  `pushKinds`, so the erasure never reached the account; and on the next load
 *  `pullAll` read the same absence as "this device has nothing yet" and wrote
 *  the account's copy straight back. Clearing your history returned every
 *  resume point at 12:42, exactly as before.
 *
 *  An empty map is a value, so it pushes like any other and the account's copy
 *  becomes empty too. The readers can't tell the difference: `readMap` parses
 *  `{}` to `{}`, and the `artplayer_settings` readers all do
 *  `JSON.parse(raw || "{}")`.
 *
 *  Still local-only in the sense that matters: it doesn't touch AniList. The
 *  caller is responsible for pushing the cleared state to the account — see
 *  the settings handler, which does it immediately rather than waiting for the
 *  5 s debounce a destructive action shouldn't rely on. */
export function clearAllProgress(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY, "{}");
    localStorage.setItem("artplayer_settings", "{}");
    /* L'appelant pousse déjà tout de suite (voir ci-dessus), donc ceci ne fait
       que doubler d'une poussée débouncée. On le garde quand même : la règle
       « toute écriture de l'historique le signale » ne souffre pas d'exception,
       sinon c'est le prochain appelant qui oubliera de pousser. */
    touchHistory();
  } catch {
    /* best-effort */
  }
}
