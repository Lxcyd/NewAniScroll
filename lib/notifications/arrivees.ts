import { useSyncExternalStore } from "react";
import type { Notif } from "./types";

/**
 * LES NOTIFICATIONS QUI ARRIVENT, site ouvert : la file de l'animation (ArriveeNotif). Celles qui
 * tombent ensemble font UNE carte, « 5 nouveautes ». Une seule scene avec les badges : l'un
 * attend que l'autre soit parti (`enScene`, lu par les deux gardes de pages/_app.tsx).
 */
export type Arrivee = { cle: number; notifs: Notif[] };
const GROUPE_MS = 500;

let attend: Notif[] = [];
let courante: Arrivee | null = null;
let scene = false;
let seq = 0;
let minuteur: ReturnType<typeof setTimeout> | null = null;
/** Le menu est ouvert : elles s'y posent, l'animation dirait la meme chose. */
let ouverte = false;
const abonnes = new Set<() => void>();
const dit = () => abonnes.forEach((f) => f());

function forme() {
  minuteur = null;
  if (courante || !attend.length) return;
  courante = { cle: ++seq, notifs: attend };
  attend = [];
  dit();
}
export function annonce(notifs: Notif[]) {
  const la = new Set([...attend, ...(courante?.notifs ?? [])].map((n) => n.cle));
  const neuves = notifs.filter((n) => !la.has(n.cle) && !n.luLe);
  if (ouverte || !neuves.length) return;
  attend.push(...neuves);
  if (!courante) minuteur ??= setTimeout(forme, GROUPE_MS);
}
/** Deja dite autrement (alerte du systeme), ou lue : plus rien a annoncer. */
export function tais(cles: string[]) {
  const s = new Set(cles);
  attend = attend.filter((n) => !s.has(n.cle));
  if (!courante || scene) return;
  const reste = courante.notifs.filter((n) => !s.has(n.cle));
  if (reste.length === courante.notifs.length) return;
  courante = reste.length ? { ...courante, notifs: reste } : null;
  dit();
  if (!courante) forme();
}
/** L'animation est finie. */
export function suivante() {
  courante = null;
  scene = false;
  dit();
  forme();
}
export function poseScene(x: boolean) {
  if (scene === x) return;
  scene = x;
  dit();
}
export function menuOuvert(x: boolean) {
  ouverte = x;
  if (x) attend = [];
}
const abonne = (f: () => void) => {
  abonnes.add(f);
  return () => void abonnes.delete(f);
};
export const useArrivee = () => useSyncExternalStore(abonne, () => courante, () => null);
export const useEnScene = () => useSyncExternalStore(abonne, () => scene, () => false);
