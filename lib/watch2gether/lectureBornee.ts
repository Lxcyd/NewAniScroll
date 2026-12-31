import { entierEntre, lecteurConnu } from "@/lib/http/entrees";

/** Ce qu'un membre peut dire de la lecture. Memes types que ceux envoyes : un nombre reste un nombre. */
export type Lecture = {
  position?: number;
  rate?: number;
  aniId?: string | number;
  epiNumber?: string | number;
  dub?: boolean;
  server?: string;
};

const borne = (v: unknown, min: number, max: number): number | undefined => {
  if (v == null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
};

/** Les champs connus, bornes ; tout le reste est jete. */
export function lectureBornee(brut: unknown): Lecture {
  const p = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
  const out: Lecture = {};
  const position = borne(p.position, 0, 24 * 3600);
  if (position !== undefined) out.position = position;
  const rate = borne(p.rate, 0.25, 4);
  if (rate !== undefined) out.rate = rate;
  if (entierEntre(p.aniId, 1, 1e8)) out.aniId = p.aniId as string | number;
  if (entierEntre(p.epiNumber, 0, 1e5)) out.epiNumber = p.epiNumber as string | number;
  if (p.dub != null) out.dub = !!p.dub;
  if (lecteurConnu(p.server)) out.server = p.server;
  return out;
}
