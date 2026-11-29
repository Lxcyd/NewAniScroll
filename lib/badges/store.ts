/**
 * Ce que l'utilisateur a débloqué — la seule donnée durable du système.
 *
 * Une clé localStorage, `aniscroll:badges`, sur le patron des autres stores du
 * site (lib/stats/streak.ts, lib/prefs/*) : une lecture/écriture pour tout,
 * un CustomEvent pour prévenir l'onglet courant (l'événement `storage` natif ne
 * se déclenche pas dans l'onglet qui écrit), un hook pour les composants.
 *
 * Tout le reste — la progression, les barres, les paliers — est RECALCULÉ à la
 * demande à partir des stores existants (cf. evaluate.ts). On ne persiste donc
 * qu'un fait par badge : la date à laquelle il a été obtenu.
 *
 * ── LES DEUX INVARIANTS ──────────────────────────────────────────────────────
 *
 * 1. UN BADGE OBTENU NE SE REPERD JAMAIS. Ce module n'expose aucun retrait.
 *    La raison n'est pas la gentillesse : les compteurs peuvent DESCENDRE.
 *    « Effacer l'historique de visionnage » remet `aniscroll:progress` à zéro
 *    (lib/watch/progress.ts), retirer un titre de sa liste baisse le nombre
 *    d'anime terminés, et une synchro AniList qui rapporte moins que le local
 *    en fait autant. Un système qui reprendrait ses badges punirait le ménage.
 *    La récompense porte sur ce qui a été FAIT, pas sur ce qui est encore en
 *    mémoire.
 *
 * 2. LA DATE LA PLUS ANCIENNE GAGNE. À la fusion — deux appareils, une reprise
 *    de compte — on garde `min(a, b)` par id. C'est ce qui rend la fusion
 *    COMMUTATIVE et IDEMPOTENTE : l'ordre dans lequel les appareils se
 *    synchronisent n'a aucune influence sur le résultat, et refusionner ne
 *    change rien. Sans cela, le dernier appareil à se connecter réécrirait la
 *    date d'obtention de toute la collection à aujourd'hui.
 */

import { useEffect, useState } from "react";

const KEY = "aniscroll:badges";
export const BADGES_EVENT = "aniscroll:badges:change";

export type BadgeState = {
  v: 1;
  /** id du badge → date d'obtention (epoch ms). */
  got: Record<string, number>;
  /**
   * Posé à la fin du premier passage de l'évaluateur.
   *
   * Tant qu'il est absent, l'évaluation est un RATTRAPAGE : elle accorde en
   * silence tout ce qui est déjà mérité (une collection accumulée sur deux ans
   * ne doit pas surgir en soixante notifications) et date chaque badge sur la
   * meilleure preuve disponible plutôt que sur l'heure du rattrapage.
   */
  backfilled?: true;
  /**
   * Les dates inventées par les anciens rattrapages ont été retirées (24/11/2026).
   * Une copie sans ce drapeau ne peut plus les réimposer à la fusion.
   */
  redated?: true;
  /** Les badges accordés par d'anciennes règles fausses ont été retirés (24/11/2026). */
  regraded?: number;
  /**
   * LES BADGES RETIRÉS PAR LA CORRECTION, id → date du retrait (24/11/2026,
   * Luc : « Spoilé est toujours valide sans raison »). La fusion est une UNION :
   * sans trace du retrait, n'importe quelle autre copie (un onglet resté ouvert,
   * l'ordinateur, la prod) ramenait le badge au passage suivant. Un id présent
   * ici n'est plus repris d'aucune copie ; il en sort quand l'évaluateur
   * l'accorde de nouveau, preuve à l'appui.
   */
  revoked?: Record<string, number>;
};

/** À monter quand une règle corrigée doit repasser sur les collections. */
export const CORRECTION_VERSION = 2;
/* Exporté pour la fusion serveur (serverClean.ts, V2-R-1/V2-B-8, 28/11/2026). */
export const versionOf = (s: BadgeState) => ((s.regraded as unknown) === true ? 1 : Number(s.regraded) || 0);

const EMPTY: BadgeState = { v: 1, got: {} };

/**
 * « Obtenu, mais on ne sait pas quand » (import d'une liste sans dates). Une
 * valeur et non un champ à part : `got` est lu partout comme « id → nombre »,
 * et l'ancien format de sauvegarde l'accepte tel quel. Ne s'affiche jamais.
 */
export const NO_DATE = 1;

/** Les badges dont la règle a été corrigée le 24/11/2026. */
export const REVISED_RULES = ["by-the-end", "never-op", "comeback", "one-sitting", "first-rating", "rated-50", "rated-200", "day-one"];

/** La plus ancienne des deux, une vraie date l'emportant toujours sur NO_DATE. */
const earliest = (a: number, b: number) =>
  a === NO_DATE ? b : b === NO_DATE ? a : Math.min(a, b);

function parse(raw: string | null): BadgeState {
  if (!raw) return EMPTY;
  try {
    const p = JSON.parse(raw);
    const got: Record<string, number> = {};
    for (const [id, at] of Object.entries(p?.got ?? {})) {
      const n = Number(at);
      if (Number.isFinite(n) && n > 0) got[id] = n;
    }
    const revoked: Record<string, number> = {};
    for (const [id, at] of Object.entries(p?.revoked ?? {})) {
      const n = Number(at);
      if (Number.isFinite(n) && n > 0) revoked[id] = n;
    }
    for (const id of Object.keys(revoked)) delete got[id];
    return {
      v: 1,
      got,
      ...(p?.backfilled ? { backfilled: true as const } : {}),
      ...(p?.redated ? { redated: true as const } : {}),
      ...(p?.regraded ? { regraded: p.regraded === true ? 1 : Number(p.regraded) || 1 } : {}),
      ...(Object.keys(revoked).length ? { revoked } : {}),
    };
  } catch {
    return EMPTY;
  }
}

export function getBadgeState(): BadgeState {
  if (typeof window === "undefined") return EMPTY;
  try {
    return parse(window.localStorage.getItem(KEY));
  } catch {
    return EMPTY;
  }
}

function write(next: BadgeState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* quota / navigation privée — best-effort, comme les autres stores */
  }
  window.dispatchEvent(new CustomEvent(BADGES_EVENT));
}

/**
 * Accorde des badges. Rend ceux qui sont RÉELLEMENT nouveaux, dans l'ordre reçu
 * — c'est cette liste que l'appelant fait défiler en notifications, et elle est
 * vide quand rien n'a changé (le cas de loin le plus fréquent : l'évaluateur
 * tourne à chaque fin d'épisode).
 *
 * N'écrit rien si rien n'est nouveau : pas d'événement, donc pas de poussée
 * cloud, donc pas de requête pour un non-changement.
 */
export function grant(
  entries: { id: string; at: number }[],
  opts?: { backfilled?: boolean },
): string[] {
  const state = getBadgeState();
  const got = { ...state.got };
  const fresh: string[] = [];
  for (const { id, at } of entries) {
    const when = Number.isFinite(at) && at > 0 ? at : Date.now();
    if (got[id] == null) {
      got[id] = when;
      fresh.push(id);
    } else {
      /* Une preuve plus ancienne que ce qu'on avait : on corrige la date sans
         re-notifier. Arrive quand le rattrapage de métadonnées permet enfin de
         dater un badge accordé sans date. */
      got[id] = earliest(got[id], when);
    }
  }
  const markBackfilled = opts?.backfilled || state.backfilled;
  /* Accordé de nouveau, preuve à l'appui : le retrait ne tient plus. */
  const revoked = { ...state.revoked };
  for (const id of fresh) delete revoked[id];
  const changed =
    fresh.length > 0 ||
    !!markBackfilled !== !!state.backfilled ||
    JSON.stringify(got) !== JSON.stringify(state.got);
  if (changed) {
    write({
      v: 1,
      got,
      ...(markBackfilled ? { backfilled: true as const } : {}),
      ...(state.redated ? { redated: true as const } : {}),
      ...(state.regraded ? { regraded: state.regraded } : {}),
      ...(Object.keys(revoked).length ? { revoked } : {}),
    });
  }
  return fresh;
}

/**
 * LA SEULE EXCEPTION à l'invariant 1, et elle ne joue qu'une fois : retirer ce
 * qu'une règle fausse a accordé, quand la règle corrigée prouve le contraire.
 */
export function applyCorrection(dates: Record<string, number>, wrong: string[], final = true): void {
  const state = getBadgeState();
  const got = { ...state.got, ...dates };
  const revoked = { ...state.revoked };
  const now = Date.now();
  for (const id of wrong) {
    delete got[id];
    revoked[id] = now;
  }
  const next = { ...state, got, ...(Object.keys(revoked).length ? { revoked } : {}) };
  /* `final` faux : un retrait partiel, la correction complète reste à faire. */
  write(final ? { ...next, redated: true, regraded: CORRECTION_VERSION } : next);
}

/**
 * La fusion de deux copies — celle de cet appareil et celle du compte.
 *
 * Union des ids, date la plus ancienne (invariant 2). `backfilled` est un OU :
 * si l'un des deux côtés a déjà fait son rattrapage, il ne doit pas
 * recommencer et re-notifier une collection entière.
 *
 * Utilisée par lib/list/cloudSync.ts : c'est la seule catégorie sauvegardée qui
 * ne peut pas se contenter du dernier-écrivain-gagne. Deux appareils qui
 * débloquent chacun un badge différent le même jour en perdraient un.
 */
export function mergeBadgeState(a: BadgeState, b: BadgeState): BadgeState {
  const got: Record<string, number> = { ...a.got };
  /* Une copie d'avant la correction ne ramène pas ce que la correction a retiré :
     la page affichait 72 badges (sa copie serveur + l'appareil) pour 70 réels. */
  const [va, vb] = [versionOf(a), versionOf(b)];
  const corrected = va > vb ? a : vb > va ? b : null;
  for (const [id, at] of Object.entries(b.got)) {
    if (got[id] == null) got[id] = at;
    else if (va > vb) continue;
    else if (vb > va) got[id] = at;
    else got[id] = earliest(got[id], at);
  }
  if (corrected) {
    for (const id of REVISED_RULES) if (corrected.got[id] == null) delete got[id];
  }
  const backfilled = a.backfilled || b.backfilled;
  /* ET, pas OU : si une copie ancienne vient d'apporter des badges, leurs dates
     n'ont pas été corrigées. L'évaluateur repasse sur l'ensemble. */
  const redated = a.redated && b.redated;
  /* Même logique : une copie ancienne peut ramener un badge retiré. */
  const regraded = Math.min(va, vb);
  /* Un retrait vu d'un côté vaut pour les deux : aucune copie ne ramène un
     badge retiré. Le plus récent retrait l'emporte. */
  const revoked: Record<string, number> = { ...a.revoked };
  for (const [id, at] of Object.entries(b.revoked ?? {})) revoked[id] = Math.max(revoked[id] ?? 0, at);
  for (const id of Object.keys(revoked)) delete got[id];
  return {
    v: 1,
    got,
    ...(backfilled ? { backfilled: true as const } : {}),
    ...(redated ? { redated: true as const } : {}),
    ...(regraded ? { regraded } : {}),
    ...(Object.keys(revoked).length ? { revoked } : {}),
  };
}

/** Fusionne une charge venue du compte dans l'état local. Rend `true` si ça a bougé. */
export function mergeIntoLocal(raw: string | null): boolean {
  const incoming = parse(raw);
  if (!Object.keys(incoming.got).length && !incoming.backfilled) return false;
  const current = getBadgeState();
  const merged = mergeBadgeState(current, incoming);
  if (JSON.stringify(merged) === JSON.stringify(current)) return false;
  write(merged);
  return true;
}

/** La collection telle qu'elle est en base, sans passer par le navigateur. */
export function parseBadgeState(raw: string | null): BadgeState {
  return parse(raw);
}

export function useBadgeState(): BadgeState {
  const [state, setState] = useState<BadgeState>(EMPTY);
  useEffect(() => {
    const read = () => setState(getBadgeState());
    read();
    window.addEventListener(BADGES_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(BADGES_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return state;
}
