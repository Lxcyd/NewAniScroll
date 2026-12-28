import type { NextApiHandler, NextApiRequest, NextApiResponse } from "next";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * La trace minimale d'une route chaude (20/11/2026).
 *
 * OpenTelemetry complet demande un collecteur (l'export OTel de Vercel est
 * reserve au plan Pro). L'equivalent utile, gratuit :
 *   - un en-tete `Server-Timing: app;dur=<ms>`, lisible dans l'onglet Network
 *     de DevTools (et par perf-measure.mjs) — le temps passe DANS la fonction,
 *     distinct du reseau et du cache ;
 *   - une ligne `[slow] <route> <ms> ms` au-dela de SLOW_MS, que
 *     `vercel logs --json` permet de retrouver.
 * Rien n'est envoye ailleurs : aucun cout de quota.
 *
 * ETAPES (15/12/2026, plan lecture rapide, phase 3) : `chrono("nom", promesse)`
 * ajoute `nom;dur=<ms>` au meme en-tete. Par requete (AsyncLocalStorage) : deux
 * appels simultanes dans la meme instance ne melangent pas leurs etapes. Hors
 * d'une route enveloppee, `chrono` rend la promesse telle quelle.
 */
const SLOW_MS = 1500;

type Etapes = { marques: string[] };
const etapes = new AsyncLocalStorage<Etapes>();

/** Mesure une etape de la requete en cours. Ne change rien au resultat. */
export function chrono<T>(nom: string, p: Promise<T>): Promise<T> {
  const s = etapes.getStore();
  if (!s) return p;
  const t = performance.now();
  const note = () => {
    if (s.marques.length < 20) s.marques.push(`${nom};dur=${Math.round(performance.now() - t)}`);
  };
  p.then(note, note);
  return p;
}

export function withTiming(route: string, handler: NextApiHandler): NextApiHandler {
  return async (req: NextApiRequest, res: NextApiResponse) => {
    const t0 = performance.now();
    const store: Etapes = { marques: [] };
    const end = res.end.bind(res);
    (res as any).end = (...args: any[]) => {
      const ms = Math.round(performance.now() - t0);
      try {
        if (!res.headersSent) res.setHeader("Server-Timing", [`app;dur=${ms}`, ...store.marques].join(", "));
      } catch {
        /* en-tetes deja partis : on garde seulement le journal */
      }
      if (ms > SLOW_MS) console.warn(`[slow] ${route} ${ms} ms ${res.statusCode}`);
      return (end as any)(...args);
    };
    return etapes.run(store, () => handler(req, res));
  };
}
