/**
 * L'OUVERTURE D'UNE PLAYLIST (29/12/2026, Luc : « l'image du fond s'etend en gros, avec le titre qui
 * se deplace, et apres les autres animes qui apparaissent au fur et a mesure »).
 *
 * Un calque pose AU-DESSUS des pages : l'image part de la place exacte de la tuile et grandit jusqu'au
 * haut de la page, le titre glisse du centre au bas a gauche, pendant que Next change vraiment de page
 * dessous. A l'arrivee, le calque et la page montrent la meme chose au pixel pres : il s'enleve. Au
 * retour, le chemin inverse, jusqu'a la tuile.
 *
 * Seulement `transform`, `clip-path` et `opacity` : rien a remettre en page pendant le vol.
 * Joue AUSSI quand l'appareil demande moins de mouvement : choix de Luc, dont le PC l'annonce.
 */
import Router from "next/router";
import { skipNextPageTransition } from "@/lib/ui/pageTransition";
import { image, type Playlist } from ".";

const DUREE = 560;
/** Les affiches partent avant la fin : l'image a alors fait presque tout le chemin. */
const BAS = 340;
const COURBE = "cubic-bezier(.3,.7,.1,1)";

type Boite = { x: number; y: number; w: number; h: number };
type Vol = {
  p: Playlist;
  couche: HTMLElement;
  voile: HTMLElement;
  fond: HTMLElement;
  ombre: HTMLElement;
  degrade: HTMLElement;
  titre: HTMLImageElement;
  /** L'image entiere a l'arrivee, le haut de la page, le titre a l'arrivee. */
  F: Boite;
  H: Boite;
  T: Boite;
  tuile: HTMLElement | null;
  /** Le haut de la page, cache tant que l'image n'est pas posee dessus. */
  tete?: HTMLElement;
  debut: number;
  fin: Promise<unknown>;
  filet: number;
};

let vol: Vol | null = null;
/** La playlist affichee par la page (`pose`). */
let ici: { p: Playlist; tete: HTMLElement; langue: "fr" | "en" } | null = null;
/** D'ou chaque playlist a ete ouverte : la page, et la rangee de la tuile. */
const origines = new Map<string, { page: string; rangee?: string }>();

const nue = (u: string) => u.split(/[?#]/)[0].replace(/^\/fr(?=\/|$)/, "/en").replace(/\/$/, "");
const boite = (e: Element): Boite => {
  const r = e.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
/** L'image 16/9 entiere, posee pour couvrir `b` comme `object-fit: cover` le ferait. */
const couvre = (b: Boite, [px, py]: [number, number]): Boite => {
  const k = Math.max(b.w / 16, b.h / 9);
  const [w, h] = [16 * k, 9 * k];
  return { x: b.x + ((b.w - w) * px) / 100, y: b.y + ((b.h - h) * py) / 100, w, h };
};

/** L'image de la page ouverte, demandee des le survol. */
const demandees = new Set<string>();
export function prepare(cle: string) {
  if (demandees.has(cle)) return;
  demandees.add(cle);
  new Image().src = image(cle, "g");
}

export const enVol = (cle: string) => vol?.p.cle === cle;
export const vientDe = (p: Playlist) => origines.has(p.slug);

/** Ou en est l'image quand elle remplit la boite `b`, coins `r`. */
function etatFond(v: Vol, b: Boite, r: number) {
  const S = couvre(b, v.p.cadre);
  const k = S.w / v.F.w;
  const m = [b.y - S.y, S.x + S.w - b.x - b.w, S.y + S.h - b.y - b.h, b.x - S.x].map((n) => `${Math.max(0, n / k)}px`);
  return { transform: `translate(${S.x - v.F.x}px, ${S.y - v.F.y}px) scale(${k})`, clipPath: `inset(${m.join(" ")} round ${r / k}px)` };
}
const etatTitre = (v: Vol, b: Boite) => ({ transform: `translate(${b.x - v.T.x}px, ${b.y - v.T.y}px) scale(${b.w / v.T.w})` });

/** Va vers un etat depuis l'endroit ou il en est, meme en plein vol. */
function va(el: HTMLElement, vers: Record<string, string>, duree: number, delai = 0, courbe = COURBE) {
  const s = getComputedStyle(el);
  const de = Object.fromEntries(Object.keys(vers).map((k) => [k, (s as any)[k]]));
  el.getAnimations().forEach((a) => a.cancel());
  Object.assign(el.style, vers);
  return el.animate([de, vers], { duration: duree, delay: delai, easing: courbe, fill: "backwards" }).finished.catch(() => {});
}

function construit(p: Playlist, l: "fr" | "en", decalage = 0): Vol {
  const cree = (c: string, parent?: HTMLElement) => {
    const e = document.createElement("div");
    e.className = c;
    parent?.appendChild(e);
    return e;
  };
  const couche = cree("as-envol");
  couche.setAttribute("aria-hidden", "true");
  const voile = cree("as-envol-voile", couche);
  /* La meme tete que la page, vide : elle dit ou l'image et le titre arrivent. */
  const tete = cree("as-pl-tete", couche);
  tete.style.top = `${decalage}px`;
  const [f, ratio, w] = p.titre[l];
  const titre = document.createElement("img");
  titre.className = "as-pl-titre";
  titre.src = `/playlists/${f}`;
  titre.alt = "";
  Object.assign(titre.style, { width: `calc(var(--as-pl-ref) * ${w / 100})`, aspectRatio: String(ratio) });
  tete.appendChild(titre);
  document.body.appendChild(couche);
  const H = boite(tete);
  const T = boite(titre);
  const F = couvre(H, p.cadre);
  const fond = cree("as-envol-fond");
  couche.insertBefore(fond, tete);
  Object.assign(fond.style, { left: `${F.x}px`, top: `${F.y}px`, width: `${F.w}px`, height: `${F.h}px`, backgroundImage: `url(${image(p.cle, "t")})` });
  // La grande par-dessus la petite, des qu'elle est la.
  const grande = document.createElement("img");
  grande.src = image(p.cle, "g");
  grande.alt = "";
  fond.appendChild(grande);
  const ombre = cree("as-tuile-voile", fond);
  const degrade = cree("as-pl-degrade", fond);
  Object.assign(degrade.style, { left: `${H.x - F.x}px`, top: `${H.y - F.y}px`, width: `${H.w}px`, height: `${H.h}px`, right: "auto", bottom: "auto" });
  prepare(p.cle);
  return { p, couche, voile, fond, ombre, degrade, titre, F, H, T, tuile: null, debut: performance.now(), fin: Promise.resolve(), filet: 0 };
}

function poseOmbre(v: Vol, b: Boite) {
  const S = couvre(b, v.p.cadre);
  const k = S.w / v.F.w;
  Object.assign(v.ombre.style, { left: `${(b.x - S.x) / k}px`, top: `${(b.y - S.y) / k}px`, width: `${b.w / k}px`, height: `${b.h / k}px` });
}
/** La vedette de l'accueil a deja le degrade de la page ouverte : il voyage avec l'image, sans s'eteindre. */
function etatDegrade(v: Vol, b: Boite) {
  const S = couvre(b, v.p.cadre);
  const k = S.w / v.F.w;
  return { transform: `translate(${(b.x - S.x) / k - (v.H.x - v.F.x)}px, ${(b.y - S.y) / k - (v.H.y - v.F.y)}px) scale(${b.w / k / v.H.w}, ${b.h / k / v.H.h})`, opacity: "1" };
}
const POSE = { transform: "translate(0px, 0px) scale(1, 1)", opacity: "1" };
const estTuile = (t: Element) => t.classList.contains("as-tuile");
const rayon = (t: Element) => parseFloat(getComputedStyle(t).borderTopLeftRadius) || 0;

function enleve(v: Vol) {
  window.clearTimeout(v.filet);
  if (v.tuile) v.tuile.style.visibility = "";
  if (v.tete) v.tete.style.visibility = "";
  v.couche.remove();
  if (vol === v) vol = null;
}

/** Le clic sur une tuile. La navigation suit d'elle-meme : c'est un lien. */
export function decolle(tuile: HTMLElement, p: Playlist, l: "fr" | "en") {
  if (vol) enleve(vol);
  origines.set(p.slug, { page: nue(location.pathname), rangee: tuile.closest<HTMLElement>("[data-rangee]")?.dataset.rangee });
  skipNextPageTransition();
  const v = (vol = construit(p, l));
  const b = boite(tuile);
  const t = tuile.querySelector("[data-titre]");
  poseOmbre(v, b);
  Object.assign(v.fond.style, etatFond(v, b, rayon(tuile)));
  if (t) Object.assign(v.titre.style, etatTitre(v, boite(t)));
  v.voile.style.opacity = "0";
  // Le voile de la tuile ; la vedette de l'accueil a le degrade a la place.
  if (estTuile(tuile)) v.degrade.style.opacity = "0";
  else {
    v.ombre.style.opacity = "0";
    Object.assign(v.degrade.style, etatDegrade(v, b));
  }
  v.tuile = tuile;
  tuile.style.visibility = "hidden";
  v.fin = Promise.all([
    va(v.fond, etatFond(v, v.H, 0), DUREE),
    va(v.titre, etatTitre(v, v.T), DUREE),
    va(v.voile, { opacity: "1" }, 260, 0, "ease-out"),
    va(v.ombre, { opacity: "0" }, 320, 0, "ease-out"),
    estTuile(tuile) ? va(v.degrade, { opacity: "1" }, 300, 160, "ease-out") : va(v.degrade, POSE, DUREE),
  ]);
  // Une page qui n'arrive jamais ne laisse pas un calque devant le site.
  v.filet = window.setTimeout(() => enleve(v), 12_000);
}

/**
 * La page est la. Rend une promesse tenue quand ses affiches peuvent entrer ; `null` si rien ne vole
 * (lien direct, rechargement) : tout est alors deja en place.
 */
export function pose(p: Playlist, tete: HTMLElement, l: "fr" | "en"): Promise<void> | null {
  ici = { p, tete, langue: l };
  const v = vol;
  if (!v || v.p.cle !== p.cle) return null;
  v.tete = tete;
  tete.style.visibility = "hidden";
  const attend = (ms: number) => new Promise((r) => setTimeout(r, Math.max(0, ms - (performance.now() - v.debut))));
  void v.fin.then(async () => {
    const img = tete.querySelector<HTMLImageElement>(".as-pl-image");
    await Promise.race([img?.decode().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    if (vol === v) enleve(v);
  });
  return attend(BAS).then(() => {
    v.voile.style.visibility = "hidden";
  });
}
export function quitte(p: Playlist) {
  if (ici?.p === p) ici = null;
}

/* ── Le retour ── */
let recule = 0;

function rentre(origine: { page: string; rangee?: string }) {
  const { p, tete, langue } = ici!;
  let v = vol;
  if (!v) {
    const r = tete.getBoundingClientRect();
    // La grande image n'est plus a l'ecran : le fondu habituel entre deux pages.
    if (r.bottom < 120) return;
    v = vol = construit(p, langue, r.top);
    v.ombre.style.opacity = "0";
    Object.assign(v.fond.style, etatFond(v, v.H, 0));
    v.titre.style.transform = "translate(0px, 0px) scale(1)";
    v.voile.style.opacity = "0";
  }
  const w = v;
  w.voile.style.visibility = "";
  skipNextPageTransition();
  void va(w.voile, { opacity: "1" }, 120, 0, "linear");
  window.clearTimeout(w.filet);
  w.filet = window.setTimeout(() => enleve(w), 12_000);
  const couvert = () => (w.voile.getAnimations().forEach((a) => a.finish()), stop("beforeHistoryChange", couvert));
  const stop = (n: any, f: any) => Router.events.off(n, f);
  const rate = () => (fini(), enleve(w));
  const fini = () => (stop("routeChangeComplete", arrive), stop("routeChangeError", rate), stop("beforeHistoryChange", couvert));
  const arrive = () => {
    fini();
    // Deux images : la page est peinte, son defilement et ses rangees sont a leur place.
    requestAnimationFrame(() => requestAnimationFrame(() => vol === w && seRange(w, origine)));
  };
  Router.events.on("beforeHistoryChange", couvert);
  Router.events.on("routeChangeComplete", arrive);
  Router.events.on("routeChangeError", rate);
}

/** La tuile d'ou elle vient, si on la voit. */
function cherche(cle: string, rangee?: string): HTMLElement | null {
  const toutes = [...document.querySelectorAll<HTMLElement>(`[data-playlist="${cle}"]`)].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.top > -r.height / 2 && r.bottom < innerHeight + r.height / 2 && r.left > -r.width / 2 && r.right < innerWidth + r.width / 2;
  });
  return toutes.find((e) => e.closest<HTMLElement>("[data-rangee]")?.dataset.rangee === rangee) ?? toutes[0] ?? null;
}

function seRange(v: Vol, o: { page: string; rangee?: string }) {
  const t = cherche(v.p.cle, o.rangee);
  if (!t) {
    void va(v.couche, { opacity: "0" }, 220, 0, "ease-out").then(() => enleve(v));
    return;
  }
  const b = boite(t);
  const titre = t.querySelector("[data-titre]");
  poseOmbre(v, b);
  if (v.tuile) v.tuile.style.visibility = "";
  v.tuile = t;
  t.style.visibility = "hidden";
  void Promise.all([
    va(v.fond, etatFond(v, b, rayon(t)), DUREE - 80),
    titre ? va(v.titre, etatTitre(v, boite(titre)), DUREE - 80) : null,
    va(v.voile, { opacity: "0" }, 300, 0, "ease-out"),
    estTuile(t) ? va(v.degrade, { opacity: "0" }, 200, 0, "ease-out") : va(v.degrade, etatDegrade(v, b), DUREE - 80),
    va(v.ombre, { opacity: estTuile(t) ? "1" : "0" }, 300, 120, "ease-out"),
  ]).then(() => enleve(v));
}

if (typeof window !== "undefined") {
  /* `hasUAVisualTransition` : le navigateur anime deja ce retour (glisser du bord sur iPhone). */
  window.addEventListener("popstate", (e) => (recule = (e as any).hasUAVisualTransition ? 0 : performance.now()), { capture: true });
  Router.events.on("routeChangeStart", (url: string, o?: { shallow?: boolean }) => {
    const pop = performance.now() - recule < 400;
    recule = 0;
    if (!pop || o?.shallow || !ici) return;
    const origine = origines.get(ici.p.slug);
    if (origine && origine.page === nue(url)) rentre(origine);
  });
  Router.events.on("routeChangeError", (_: unknown, url: string) => {
    // La playlist n'a pas pu s'ouvrir : on rend la page telle qu'elle etait.
    if (vol && nue(url).endsWith(`/playlist/${vol.p.slug}`)) enleve(vol);
  });
}
