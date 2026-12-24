/**
 * LA BANDE-ANNONCE AU DOIGT : SA TAILLE, ET POURQUOI LA PAGE S'EST ARRETEE (24/12/2026).
 *
 * L'iframe YouTube est montee en grand puis reduite : plus c'est grand, plus son habillage est
 * petit. Safari le dessine a sa taille AGRANDIE : la memoire suit le carre du facteur, et
 * l'iPhone tue la page (jusqu'a ×10 elle tient chez Luc). Le moteur la relance alors tout seul
 * (WebKit, `tryReloadAfterProcessTermination`), dans Safari comme dans Opera, qui sur iPhone
 * est le meme moteur. Aucun script ne peut l'empecher : la page n'existe plus.
 *
 * D'ou le JOURNAL : quatre fois par seconde, ou en est la video. Une page qui part d'elle-meme
 * l'ecrit (`pagehide`, arriere-plan, notre propre rechargement) ; tuee, elle n'ecrit rien. Au
 * retour, `bilan` dit donc ce qui s'est passe, la taille descend d'un cran, et la fiche rend sa
 * place et sa seconde a la video. /en/lab/trailer l'affiche.
 */
const JOURNAL = "as-trailer-journal1";
const DERNIER = "as-trailer-dernier1";
const SOBRE = "as-trailer-sobre5";
const CHOIX = "as-trailer-choix1";
const DUREE_MS = 14 * 86_400_000;
/** Passe ce delai d'affichage, la taille n'est plus accusee. */
const SUR_APRES_MS = 25_000;
const PAS_MS = 250;

export const FOIS_DEFAUT = 9;
export const FOIS_SOBRE = 5;
export const FOIS_MIN = 3;
export const FOIS_MAX = 200;
export const HAUT_DEFAUT = 3;
const CRANS = [FOIS_SOBRE, 9, 16, 32, 64, 100, 200];
/** Le cran juste sous `n`. */
export const cranSous = (n: number) => CRANS.filter((x) => x < n).pop() ?? FOIS_SOBRE;
/** A partir de la, l'habillage de YouTube fait moins d'un pixel ou presque. */
export const FOIS_INVISIBLE = 64;

/** `haut` : hauteur de l'iframe, en hauteurs de video. `zoom` : cf. `zoomDessine`. */
export type Reglage = { fois: number; haut: number; zoom: boolean };
export type Etape = "prepare" | "lance" | "affiche";
export type Arret = {
  id: string;
  reglage: Reglage;
  etape: Etape;
  /** Debut de l'etape, puis dernier battement. */
  depuis: number;
  t: number;
  temps: number;
  y: number;
  cause: "tuee" | "fond" | "rechargee" | "quittee" | "site";
  raison?: string;
};
type Journal = Omit<Arret, "cause">  & { sortie?: "partie" | "fond" | "site" };

const lis = <T,>(cle: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(cle) || "null");
  } catch {
    return null;
  }
};
const ecris = (cle: string, v: unknown) => {
  try {
    if (v) localStorage.setItem(cle, JSON.stringify(v));
    else localStorage.removeItem(cle);
  } catch {
    /* stockage refuse : pas de filet */
  }
};

let courant: Journal | null = null;
let enLecture = false;
export const trailerJoue = () => enLecture;

/** Tient le journal tant que l'iframe est montee ; rend de quoi l'arreter. */
export function suisTrailer(id: string, reglage: Reglage, etat: () => { etape: Etape; temps: number; joue: boolean }) {
  bilan(); // celui d'avant d'abord
  const debut = Date.now();
  const j: Journal = { id, reglage, etape: "prepare", depuis: debut, t: debut, temps: 0, y: 0 };
  courant = j;
  const bat = () => {
    const e = etat();
    j.t = Date.now();
    if (e.etape !== j.etape) j.depuis = j.t;
    j.etape = e.etape;
    j.temps = e.temps;
    j.y = Math.round(window.scrollY);
    enLecture = e.joue;
    ecris(JOURNAL, j);
  };
  const sort = (s: Journal["sortie"]) => {
    if (j.sortie === "site") return; // notre propre rechargement l'a deja dit
    j.sortie = s;
    ecris(JOURNAL, j);
  };
  const part = () => sort("partie");
  const revient = () => sort(undefined);
  // En partant, le navigateur envoie `pagehide` PUIS « cachee » : le depart l'emporte.
  const vue = () => j.sortie !== "partie" && sort(document.hidden ? "fond" : undefined);
  bat();
  const minuterie = window.setInterval(bat, PAS_MS);
  window.addEventListener("pagehide", part);
  window.addEventListener("pageshow", revient);
  document.addEventListener("visibilitychange", vue);
  return () => {
    window.clearInterval(minuterie);
    window.removeEventListener("pagehide", part);
    window.removeEventListener("pageshow", revient);
    document.removeEventListener("visibilitychange", vue);
    if (courant !== j) return;
    courant = null;
    enLecture = false;
    ecris(JOURNAL, null);
  };
}

/** Le site va recharger la page lui-meme (lib/ui/recharge). */
export function noteRecharge(raison: string) {
  if (!courant) return;
  courant.sortie = "site";
  courant.raison = raison;
  ecris(JOURNAL, courant);
}

let bilanFait: Arret | null | undefined;
/** Ce qui a arrete la derniere bande-annonce, si la page s'est arretee avec elle. Une fois par page. */
export function bilan(): Arret | null {
  if (bilanFait !== undefined) return bilanFait;
  const j = lis<Journal>(JOURNAL);
  bilanFait = null;
  if (!j?.reglage) return null;
  const type = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
  // Un battement tout frais, sans rechargement : une bande-annonce joue dans un autre onglet.
  if (!j.sortie && type === "navigate" && Date.now() - performance.now() - j.t < 300) return null;
  const { sortie, ...reste } = j;
  const cause: Arret["cause"] =
    sortie === "site" ? "site" : sortie === "fond" ? "fond" : !sortie ? "tuee" : type === "reload" ? "rechargee" : "quittee";
  bilanFait = { ...reste, cause };
  ecris(JOURNAL, null);
  ecris(DERNIER, bilanFait);
  if (cause === "tuee" && (j.etape !== "affiche" || j.t - j.depuis < SUR_APRES_MS)) {
    ecris(CHOIX, null);
    ecris(SOBRE, { bas: cranSous(j.reglage.fois), quand: Date.now() });
  }
  return bilanFait;
}
export const dernierArret = () => bilan() ?? lis<Arret>(DERNIER);

/** La fiche dont la page vient d'etre tuee : ou elle en etait. `rendue` : c'est fait. */
export function reprise(id: string): Arret | null {
  const b = bilan();
  return b?.cause === "tuee" && b.id === id && !reprises.has(id) ? b : null;
}
const reprises = new Set<string>();
export const repriseRendue = (id: string) => void reprises.add(id);

/** Le reglage en service, et si c'est le filet qui l'a baisse. */
export function reglageTrailer(): Reglage & { tuee: boolean } {
  bilan();
  const c = lis<Reglage>(CHOIX);
  if (c && c.fois >= FOIS_MIN && c.fois <= FOIS_MAX) return { fois: c.fois, haut: c.haut || HAUT_DEFAUT, zoom: !!c.zoom, tuee: false };
  const s = lis<{ bas: number; quand: number }>(SOBRE);
  const tuee = !!s && s.bas >= FOIS_MIN && Date.now() - s.quand < DUREE_MS;
  return { fois: tuee ? s!.bas : FOIS_DEFAUT, haut: HAUT_DEFAUT, zoom: false, tuee };
}

/** Choisi sur /en/lab/trailer ; `null` : retour au reglage d'office. */
export function retiensReglage(r: Reglage | null) {
  ecris(SOBRE, null);
  ecris(CHOIX, r);
}

let essaiZoom: Promise<boolean> | null = null;
/**
 * Ce navigateur porte-t-il le `zoom` d'une iframe jusque dans sa page ? Alors YouTube est
 * dessine petit d'emblee, sans surcout quelle que soit la taille. Safari ne le fait que depuis
 * un correctif du 11/11/2026 (eb1454acac) ; avant, il reduit apres coup, ou pas du tout. Le
 * test : un bloc de 80 px tient-il dans une iframe de 100 px reduite de moitie ?
 */
export function zoomDessine(): Promise<boolean> {
  return (essaiZoom ??= new Promise((fini) => {
    const f = document.createElement("iframe");
    f.style.cssText = "position:fixed;left:0;top:0;width:100px;height:20px;border:0;zoom:.5;visibility:hidden;pointer-events:none";
    f.srcdoc = '<!doctype html><body style="margin:0"><div style="width:80px;height:4px"></div>';
    f.onload = () => {
      const d = f.contentDocument?.documentElement;
      const ok = !!d && d.clientWidth > 0 && d.scrollWidth <= d.clientWidth;
      f.remove();
      fini(ok);
    };
    document.body.append(f);
  }));
}
