/**
 * LA FILE DE PRÉCHARGEMENT DU SITE (04/12/2026, docs/PRECHARGEMENT-PLAN.md §2).
 *
 * Une seule file pour tout ce que le site charge d'avance, servie par priorité
 * (0 = le plus urgent). Deux règles :
 *
 *  1. PRIORITÉ : une tâche plus urgente passe devant tout ce qui attend ; une
 *     tâche redemandée plus urgente remonte (même clé = même tâche).
 *  2. PREMIER PLAN (`foreground`) : au clic sur une carte, rien d'autre que P0
 *     ne démarre plus, et les tâches abandonnables en vol (images) sont
 *     arrêtées. Les requêtes de données en vol continuent : 6 Ko, et le serveur
 *     les met en cache de toute façon. La file reprend (`background`) quand la
 *     fiche est peinte et que le navigateur est au repos.
 */

import { enPriorite, quandLibre } from "@/lib/ui/priorite";

export const P = {
  /** La fiche ouverte : données, code, bannière, couverture, logo. */
  OPEN: 0,
  /** Données des cartes à l'écran, et d'une carte survolée ou appuyée. */
  VISIBLE: 1,
  /** Images du haut de fiche d'une carte avec intention (survol, appui). */
  INTENT_IMG: 2,
  /** Données des cartes à moins d'un écran. */
  NEAR: 3,
  /** Les onglets de la fiche ouverte. */
  TABS: 4,
  /** Les liens de la fiche ouverte (recommandations, graphe). */
  LINKS: 5,
} as const;
export type Prio = (typeof P)[keyof typeof P];

/** Tâches en vol à la fois : assez pour remplir HTTP/2 sans affamer les
    images de la page elle-même. */
const CONCURRENCY = 5;
/** Au plus BG_SLOTS de ces places pour le FOND (fiches préchargées parce que
    leur carte est à l'écran, `{ bg: true }`) : les deux autres restent libres
    pour la fiche qu'on ouvre et ses images (07/12/2026 — Luc : images d'une
    recommandation ouverte plus lentes après l'ajout des cartes suivantes d'un
    carrousel ; ces fiches, non interruptibles, prenaient les 5 places). */
const BG_SLOTS = 3;

type Task = {
  key: string;
  prio: number;
  run: (signal: AbortSignal) => Promise<unknown>;
  /** Arrêtée au passage au premier plan (une image : sa source est vidée). */
  abortable: boolean;
  /** Préchargement de fond : BG_SLOTS places au plus. */
  bg: boolean;
  done: Promise<unknown>;
  resolve: (v: unknown) => void;
  reject: (e: unknown) => void;
  ctrl?: AbortController;
};

const waiting: Task[] = [];
const running = new Map<string, Task>();
const byKey = new Map<string, Task>();
let fg = false;

let reprend = false;
function pump() {
  // Le menu des notifications s'ouvre : la file attend, sauf une fiche ouverte.
  if (enPriorite() && !reprend) {
    reprend = true;
    void quandLibre().then(() => ((reprend = false), pump()));
  }
  waiting.sort((a, b) => a.prio - b.prio);
  while (running.size < CONCURRENCY && waiting.length) {
    let bgRunning = 0;
    running.forEach((t) => t.bg && bgRunning++);
    const i = fg || enPriorite()
      ? waiting.findIndex((t) => t.prio === P.OPEN)
      : waiting.findIndex((t) => !t.bg || bgRunning < BG_SLOTS);
    if (i < 0) return;
    const t = waiting.splice(i, 1)[0];
    t.ctrl = new AbortController();
    running.set(t.key, t);
    t.run(t.ctrl.signal)
      .then(t.resolve, t.reject)
      .finally(() => {
        running.delete(t.key);
        if (byKey.get(t.key) === t) byKey.delete(t.key);
        pump();
      });
  }
}

/**
 * Met `run` dans la file sous `key`. Une clé déjà en file ou en vol rend la
 * MÊME promesse ; demandée plus urgente, elle remonte.
 */
export function schedule<T>(
  key: string,
  prio: Prio,
  run: (signal: AbortSignal) => Promise<T>,
  opts: { abortable?: boolean; bg?: boolean } = {},
): Promise<T> {
  const cur = byKey.get(key);
  if (cur) {
    // Redemandée pour de vrai (intention, ouverture) : plus du fond.
    if (!opts.bg && cur.bg) {
      cur.bg = false;
      pump();
    }
    if (prio < cur.prio) {
      cur.prio = prio;
      pump();
    }
    return cur.done as Promise<T>;
  }
  let resolve!: (v: unknown) => void;
  let reject!: (e: unknown) => void;
  const done = new Promise<unknown>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  done.catch(() => {});
  const t: Task = { key, prio, run, abortable: !!opts.abortable, bg: !!opts.bg, done, resolve, reject };
  byKey.set(key, t);
  waiting.push(t);
  pump();
  return done as Promise<T>;
}

/** Fait remonter une tâche existante (une image déjà en file, demandée par la
    fiche ouverte) ; passée en P.OPEN, elle n'est plus abandonnable. */
export function bump(key: string, prio: Prio) {
  const cur = byKey.get(key);
  if (!cur || prio >= cur.prio) return;
  cur.prio = prio;
  if (prio === P.OPEN) cur.abortable = false;
  pump();
}

/** Retire de la file ce qui n'a pas encore démarré sous ce préfixe (une page
    quittée : ses cartes ne sont plus à l'écran). */
export function dropWaiting(prefix: string, minPrio: Prio = P.VISIBLE) {
  for (let i = waiting.length - 1; i >= 0; i--) {
    const t = waiting[i];
    if (t.key.startsWith(prefix) && t.prio >= minPrio) {
      waiting.splice(i, 1);
      byKey.delete(t.key);
      t.reject(new DOMException("abandonnée", "AbortError"));
    }
  }
}

/** Le clic : seule la fiche ouverte avance. */
export function foreground() {
  fg = true;
  for (const t of running.values()) if (t.abortable && t.prio > P.OPEN) t.ctrl?.abort();
}

/** La fiche est peinte : la file reprend, au repos. */
export function background() {
  if (!fg) return;
  const go = () => {
    fg = false;
    pump();
  };
  const ric = (window as any).requestIdleCallback;
  if (ric) ric(go, { timeout: 1500 });
  else window.setTimeout(go, 300);
}
