import { useSyncExternalStore } from "react";
import { idIci } from "./push";
import { GENRES, type Filtre, type Notif } from "./types";

/**
 * LA BOITE, cote navigateur (docs/NOTIFICATIONS.md) : ce que la cloche montre, et l'historique
 * de ce qu'on en a enleve. Gardee sur l'appareil ; avec un compte, recopiee dans
 * `aniscroll-notifs` pour que lu ou enleve ici le soit partout.
 *
 * Lecture : jointe a la synchro du compte (`recoit`, appele par lib/list/cloudSync), et
 * seulement ce qui a bouge depuis la derniere fois. Ecriture : groupee, apres la premiere
 * lecture seulement, sinon un appareil neuf remettrait tout en « non lu » pour les autres.
 */
const CLE = "aniscroll:ici:boite";
export const GARDE_JOURS = 60;
export const GARDE_MAX = 200;
const JOUR = 86_400_000;
const ENVOI_MS = 1200;

export type Ligne = {
  n: Notif;
  retire?: number | null;
  /** Date de la derniere ecriture du serveur ; 0 = il ne la connait pas. */
  maj: number;
  /** Alertee le (serveur). */
  pousse?: number | null;
  /** Calculee sur cet appareil le : une alerte partie apres ne lui est pas venue. */
  ici?: number;
  /** Pas encore envoye : 1 = lu ou enleve, 2 = la notification elle-meme. */
  sale?: 1 | 2;
};
/** Ce que rend le serveur : seulement les lignes qui ont bouge. */
export type Recu = { jusque: number; lignes: { n: Notif | null; cle: string; retire: number | null; pousse?: number | null; maj: number }[] };
type Etat = { uid: string | null; jusque: number; lignes: Ligne[] };

const VIDE: Etat = { uid: null, jusque: 0, lignes: [] };
let etat: Etat | null = null;
let actives: Ligne[] = [];
const abonnes = new Set<() => void>();
/** Vrai quand on sait ce que le compte contient deja (ou qu'il n'y a pas de compte). */
let pret = false;
let ferme = false; // base absente (production) : la boite reste sur l'appareil

const triees = (l: Ligne[]) => {
  const min = Date.now() - GARDE_JOURS * JOUR;
  return l.filter((x) => x.n?.genre in GENRES && x.n.creeLe > min).sort((a, b) => b.n.creeLe - a.n.creeLe).slice(0, GARDE_MAX);
};
const cadre = () => (actives = etat!.lignes.filter((l) => !l.retire));

function lis(): Etat {
  if (etat) return etat;
  if (typeof window === "undefined") return VIDE;
  try {
    const e = JSON.parse(localStorage.getItem(CLE) || "null");
    etat = e && Array.isArray(e.lignes) ? { uid: e.uid ?? null, jusque: Number(e.jusque) || 0, lignes: triees(e.lignes) } : { ...VIDE };
  } catch {
    etat = { ...VIDE };
  }
  cadre();
  return etat;
}
function ecris(e: Etat) {
  etat = { ...e, lignes: triees(e.lignes) };
  cadre();
  try {
    localStorage.setItem(CLE, JSON.stringify(etat));
  } catch {
    /* stockage plein : elle vit le temps de la page */
  }
  abonnes.forEach((f) => f());
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== CLE) return;
    etat = null;
    lis();
    abonnes.forEach((f) => f());
  });
  window.addEventListener("pagehide", () => void envoie(true));
}

const abonne = (f: () => void) => {
  abonnes.add(f);
  return () => void abonnes.delete(f);
};
const RIEN: Ligne[] = [];
/** Ce qui est dans la cloche. */
export const useActives = () => useSyncExternalStore(abonne, () => (lis(), actives), () => RIEN);
/** Tout, historique compris. */
export const useBoite = () => useSyncExternalStore(abonne, () => lis().lignes, () => RIEN);
export const toutes = () => lis().lignes;
export const depuisQuand = () => lis().jusque;
export const compte = () => lis().uid;

/* ── A qui est la boite ── */
/** `null` = deconnecte. Les cartes d'un invite suivent son compte ; celles d'un compte
    ne restent pas sur l'appareil. L'accueil, lui, est a l'appareil. */
export function deviens(uid: string | null) {
  const e = lis();
  pret = false;
  ferme = false;
  if (!uid) synchroFinie();
  if (e.uid === uid) return;
  ecris({ uid, jusque: 0, lignes: e.lignes.filter((l) => l.n.genre === "bienvenue" || (!e.uid && uid)).map((l) => ({ ...l, maj: 0 })) });
}
const attente = new Set<() => void>();
/** La synchro du compte est finie, reussie ou non. */
export function synchroFinie() {
  pret = true;
  attente.forEach((f) => f());
  attente.clear();
  abonnes.forEach((f) => f());
}
/** Le contenu du compte est la : sans lui, « Aucune notification » serait peut-etre faux. */
export const usePret = () => useSyncExternalStore(abonne, () => pret, () => false);
export const quandPret = () => (pret ? Promise.resolve() : new Promise<void>((ok) => attente.add(ok)));

export function recoit(r: Recu | null | undefined) {
  if (!r) return void (ferme = true);
  const e = lis();
  if (!e.uid) return;
  const par = new Map(e.lignes.map((l) => [l.n.cle, l]));
  for (const x of r.lignes) {
    const l = par.get(x.cle);
    if (!x.n) par.delete(x.cle);
    else if (l?.sale && l.maj) Object.assign(l, { maj: x.maj, pousse: x.pousse }); // change ici, pas encore parti : le plus recent gagne
    // Refaite depuis (une nouvelle demande d'ami garde sa cle) : a lire de nouveau.
    else par.set(x.cle, { n: { ...x.n, luLe: x.n.luLe ?? (l && l.n.creeLe >= x.n.creeLe ? l.n.luLe : null) ?? null }, retire: x.retire, maj: x.maj, pousse: x.pousse, ...(l?.ici ? { ici: l.ici } : {}) });
  }
  ecris({ ...e, jusque: r.jusque, lignes: [...par.values()] });
  programme();
}
/** Relire la boite seule, sans la synchro du compte : l'iPhone, au retour dans l'app. */
export async function relis(): Promise<boolean> {
  if (!lis().uid || ferme) return false;
  try {
    const r = await fetch(`/api/v2/account/notifications?boite=${lis().jusque}`);
    if (!r.ok) return false;
    recoit((await r.json()).boite);
    return true;
  } catch {
    return false;
  }
}

/* ── Changer ── */
function change(cles: Set<string>, f: (l: Ligne) => Ligne) {
  const e = lis();
  let bouge = false;
  const lignes = e.lignes.map((l) => {
    if (!cles.has(l.n.cle)) return l;
    const x = f(l);
    if (x === l) return l;
    bouge = true;
    return { ...x, sale: l.sale ?? 1 } as Ligne;
  });
  if (!bouge) return;
  ecris({ ...e, lignes });
  programme();
}
export const marqueLues = (cles: string[]) => change(new Set(cles), (l) => (l.n.luLe ? l : { ...l, n: { ...l.n, luLe: Date.now() } }));
export const enleve = (cles: string[]) => change(new Set(cles), (l) => (l.retire ? l : { ...l, retire: Date.now(), n: { ...l.n, luLe: l.n.luLe ?? Date.now() } }));
export const remets = (cles: string[]) => change(new Set(cles), (l) => (l.retire ? { ...l, retire: null } : l));

/** Des faits calcules ici. Une cle deja connue, meme enlevee, ne revient pas. */
export function ajoute(notifs: Notif[]) {
  if (!notifs.length) return;
  const e = lis();
  const par = new Map(e.lignes.map((l) => [l.n.cle, l]));
  let bouge = false;
  for (const n of notifs) {
    const l = par.get(n.cle);
    if (!l) {
      par.set(n.cle, { n, maj: 0, sale: 2, ici: Date.now() });
    }
    else if (!l.retire && !l.n.ami && (l.n.ep !== n.ep || l.n.n !== n.n)) par.set(n.cle, { ...l, n: { ...l.n, ep: n.ep, n: n.n }, sale: 2 });
    else continue;
    bouge = true;
  }
  if (!bouge) return;
  ecris({ ...e, lignes: [...par.values()] });
  programme();
}
/** Une alerte arrivee par push : le serveur l'a deja. */
export function arrivee(n: Notif, pousse?: number) {
  const e = lis();
  if (!e.uid || !(n.genre in GENRES) || e.lignes.some((l) => l.n.cle === n.cle)) return;
  ecris({ ...e, lignes: [{ n, maj: 1, pousse }, ...e.lignes] });
}

/* ── Les essais (Reglages, Notifications) ── */
/** Avec un compte, le serveur les range : tous les appareils les voient. Sans, ici seulement. */
async function essaie(corps: object, ici: () => Promise<Ligne[]>) {
  const e = lis();
  if (e.uid && !ferme) {
    const x = await poste({ ...corps, depuis: e.jusque });
    if (x.ok) return recoit((await x.json()).boite);
    if (x.status !== 503) throw new Error(x.status === 429 ? "rate" : "erreur");
  }
  const l = await ici();
  const apres = lis();
  ecris({ ...apres, lignes: [...l, ...apres.lignes] });
}
const dejaEssayes = async () => {
  const { quoiDe } = await import("./essais");
  return lis().lignes.filter((l) => l.n.test && !l.retire).map((l) => quoiDe(l.n)).slice(0, 60);
};
/** « Envoyer une vraie alerte » : `envoie` la demande au serveur, qui la range ; la page la montre
    sans attendre que le systeme la lui dise (il ne le fait pas toujours, surtout l'iPhone). */
export async function essaieAlerte<R extends { notif: Notif; pousse?: number }>(envoie: (sauf: string[]) => Promise<R>): Promise<R> {
  const r = await envoie(await dejaEssayes());
  arrivee(r.notif, r.pousse);
  return r;
}
export async function envoieEssais(famille: Filtre, combien: number) {
  const { essaisDe } = await import("./essais");
  const sauf = await dejaEssayes();
  await essaie({ action: "essais", famille, combien, sauf }, async () => essaisDe(famille, combien, Date.now(), sauf).map((n) => ({ n, maj: 0 })));
}
export async function remplisCloche() {
  await effaceTests();
  await essaie({ action: "remplis" }, async () => (await import("./essais")).remplissage(Date.now()).filter((x) => !x.de).map(({ n, retire }) => ({ n, retire, maj: 0 })));
}

export async function effaceTests() {
  const e = lis();
  ecris({ ...e, lignes: e.lignes.filter((l) => !l.n.test) });
  if (e.uid && !ferme) await poste({ action: "effaceTests" });
}

/* ── Envoyer ── */
let minuteur: ReturnType<typeof setTimeout> | null = null;
let enVol = false;
export const poste = (corps: object, adieu = false) =>
  fetch("/api/v2/account/notifications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps), keepalive: adieu });

function programme() {
  if (minuteur) clearTimeout(minuteur);
  minuteur = setTimeout(() => void envoie(), ENVOI_MS);
}
/** Tout ce qui attend, maintenant. */
export async function envoieTout() {
  if (minuteur) clearTimeout(minuteur);
  for (let i = 0; i < 4 && (enVol || lis().lignes.some((l) => l.sale)); i++) {
    if (enVol) await new Promise((ok) => setTimeout(ok, 400));
    await envoie();
  }
}
async function envoie(adieu = false): Promise<void> {
  const e = lis();
  if (ferme || (enVol && !adieu) || !e.uid || !e.jusque) return;
  const lot = e.lignes.filter((l) => l.sale && l.n.genre !== "bienvenue" && !(l.n.test && !l.maj)).slice(0, 60);
  if (!lot.length) return;
  enVol = true;
  try {
    const ici = idIci();
    const r = await poste({ ...(ici ? { appareil: ici } : {}), lignes: lot.map((l) => ({ cle: l.n.cle, lu: l.n.luLe ?? null, retire: l.retire ?? null, ...(l.sale === 2 ? { n: l.n } : {}) })) }, adieu);
    if (r.status === 503) ferme = true;
    // Un refus (400) reviendrait a chaque fois : on ne garde que ce qu'une panne a arrete.
    if (r.status >= 500 || r.status === 429 || r.status === 401) return;
    const partis = new Set(lot);
    const apres = lis();
    if (apres.uid !== e.uid) return;
    ecris({ ...apres, lignes: apres.lignes.map((l) => (partis.has(l) ? { ...l, maj: l.maj || 1, sale: undefined } : l)) });
    if (apres.lignes.some((l) => l.sale && !partis.has(l))) programme();
  } catch {
    /* hors ligne : reste marque, repartira au prochain changement ou chargement */
  } finally {
    enVol = false;
  }
}
