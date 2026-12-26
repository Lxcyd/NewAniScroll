/**
 * SON PROPRE PROFIL, GARDE SUR LE TELEPHONE (26/12/2026, Luc : « toute sa liste d'animes,
 * faut la garder »). Le site ferme, tout etait a redemander : la page la plus lente du site.
 * La derniere reponse du serveur est rangee telle quelle ; elle s'affiche aussitot, puis la
 * version fraiche la remplace sur place (useProfilFrais), sans toucher ni l'adresse, ni
 * l'onglet, ni la position. Branche dans lib/navigation/warmAnimeData.ts.
 *
 * Jamais le profil d'un autre, ni pour un autre compte ; rien apres une deconnexion ; 60 jours
 * au plus. Elle survit aux mises a jour du site, sauf si FORME change.
 * Au doigt seulement. Teste : tools/checks/check-copie-profil.ts.
 */
import { startTransition, useEffect, useState } from "react";
import { barreTenue, suitBarre } from "@/lib/mobile/barre";

const CACHE = "as-profil";
const CLE = "/__as/profil";
/** A augmenter quand la forme des props du profil change : les copies d'avant sont alors jetees.
 *  check-copie-profil.ts echoue si on l'oublie. */
export const FORME = 1;
const AGE_MAX = 60 * 24 * 3600_000;

export type Qui = { uid: string; path: string };
type Copie = Qui & { forme: number; at: number; texte: string };

let memoire: Copie | null = null;
/** Change a chaque effacement : une reponse demandee AVANT n'est plus rangee apres. */
let tour = 0;
export const tourCopie = () => tour;

const pour = (c: Copie | null, q: Qui) =>
  !!c && c.uid === q.uid && c.path === q.path && c.forme === FORME && Date.now() - c.at < AGE_MAX && c.at <= Date.now();

export const copieEnMemoire = (q: Qui): Copie | null => (pour(memoire, q) ? memoire : null);

/** Lit l'appareil. Une copie d'un autre compte ou d'une autre forme est effacee. */
export async function chargeCopie(q: Qui): Promise<Copie | null> {
  if (copieEnMemoire(q)) return memoire;
  const t = tour;
  try {
    const r = await (await caches.open(CACHE)).match(CLE);
    if (!r) return null;
    const brut = await r.text();
    const i = brut.indexOf("\n");
    const c: Copie = { ...JSON.parse(brut.slice(0, i)), texte: brut.slice(i + 1) };
    if (t !== tour) return null;
    if (copieEnMemoire(q)) return memoire; // une version fraiche est arrivee entre-temps
    if (!pour(c, q)) {
      oublieCopie();
      return null;
    }
    return (memoire = c);
  } catch {
    return null; // stockage refuse ou copie illisible : comme avant
  }
}

/** La date de la copie sur l'appareil, pour /en/lab/mobile. */
export async function dateCopie(): Promise<number | null> {
  try {
    const brut = await (await (await caches.open(CACHE)).match(CLE))?.text();
    return brut ? JSON.parse(brut.slice(0, brut.indexOf("\n"))).at : null;
  } catch {
    return null;
  }
}

/** `t` : le tour lu avant la requete (tourCopie). */
export async function gardeCopie(q: Qui, texte: string, t: number): Promise<void> {
  if (t !== tour) return;
  memoire = { ...q, forme: FORME, at: Date.now(), texte };
  const { texte: _, ...tete } = memoire;
  try {
    const c = await caches.open(CACHE);
    if (t !== tour) return;
    await c.put(CLE, new Response(JSON.stringify(tete) + "\n" + texte));
    if (t !== tour) await caches.delete(CACHE); // deconnecte pendant l'ecriture
  } catch {
    /* plein ou refuse : la copie en memoire suffit */
  }
}

/** A la deconnexion, et quand le profil vient d'etre modifie. */
export function oublieCopie(): void {
  tour++;
  memoire = null;
  frais = null;
  try {
    void caches.delete(CACHE).catch(() => {});
  } catch {
    /* pas de Cache Storage */
  }
}

/* ── LA MISE A JOUR SUR PLACE ─────────────────────────────────────────────── */

type Frais = { at: number; path: string; props: any };
let frais: Frais | null = null;
let edition = false;
const abonnes = new Set<() => void>();

export function publieFrais(path: string, props: any): void {
  frais = { at: Date.now(), path, props };
  abonnes.forEach((f) => f());
}

/** Le studio est ouvert : son brouillon ne doit pas voir la page changer dessous. */
export function profilEnEdition(oui: boolean): void {
  edition = oui;
  if (!oui) abonnes.forEach((f) => f());
}

/** Les props d'une page servie depuis la copie portent `copieDe` : sa date et son chemin. */
export type Marque = { at: number; path: string };

export function plusFrais(copieDe: Marque | undefined): Frais | null {
  return copieDe && frais && frais.path === copieDe.path && frais.at > copieDe.at && !edition && !barreTenue() ? frais : null;
}

export function useProfilFrais<P extends { copieDe?: Marque }>(recu: P): P {
  const marque = recu.copieDe;
  const [vu, setVu] = useState<Frais | null>(null);
  useEffect(() => {
    if (!marque) return;
    const va = () => {
      const f = plusFrais(marque);
      if (f) startTransition(() => setVu(f));
    };
    va();
    abonnes.add(va);
    const fin = suitBarre(va);
    return () => {
      abonnes.delete(va);
      fin();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la date identifie la copie
  }, [marque?.at, marque?.path]);
  return marque && vu && vu.path === marque.path && vu.at > marque.at ? vu.props : recu;
}
