import type { PartyEventType, RoomSnapshot } from "./types";

/**
 * L'etat d'un salon entre deux evenements. Le serveur garde la position du DERNIER geste ; la page
 * garde l'etat recu en entrant et le rejoue a chaque nouveau lecteur. Sans ceci, un invite arrivait
 * a la minute du dernier clic, et un changement d'episode ramenait tout le monde au precedent.
 */

/** Au-dela, plus personne ne regarde : la position n'avance plus. */
const LONG = 3 * 3600;

/** Ou en est la lecture maintenant, si la position date de `depuis` (ms). */
export function positionA(s: Pick<RoomSnapshot, "position" | "paused" | "rate" | "positionKnown">, depuis: number, maintenant = Date.now()): number {
  const passe = (maintenant - depuis) / 1000;
  if (s.paused || s.positionKnown === false || !depuis || !(passe > 0) || passe > LONG) return s.position;
  return s.position + passe * (s.rate || 1);
}

export type Etat = {
  snap: RoomSnapshot;
  /** Date de `snap.position`. */
  depuis: number;
  /** L'episode a change depuis l'entree. */
  suivi: boolean;
};

/** L'etat apres un evenement de lecture : les memes champs que pages/api/v2/watch2gether/event.ts. */
export function apres(e: Etat, type: PartyEventType, p: any, quand = Date.now()): Etat {
  const snap = { ...e.snap };
  let { depuis, suivi } = e;
  const a = (v: unknown) => v !== undefined && v !== null;
  if (type === "episode") {
    if (a(p?.aniId)) snap.aniId = String(p.aniId);
    if (a(p?.epiNumber)) snap.epiNumber = String(p.epiNumber);
    if (a(p?.dub)) snap.dub = !!p.dub;
    if (a(p?.server)) snap.server = String(p.server);
    snap.position = Number(p?.position) || 0;
    snap.paused = true;
    return { snap, depuis: quand, suivi: true };
  }
  if (type === "server") {
    if (a(p?.server)) snap.server = String(p.server);
    return { snap, depuis, suivi };
  }
  if (!["play", "pause", "seek", "rate", "position"].includes(type)) return e;
  snap.position = Number.isFinite(p?.position) ? p.position : positionA(snap, depuis, quand);
  depuis = quand;
  if (type === "play") snap.paused = false;
  if (type === "pause") snap.paused = true;
  if (type === "rate" && p?.rate > 0) snap.rate = p.rate;
  return { snap, depuis, suivi };
}
