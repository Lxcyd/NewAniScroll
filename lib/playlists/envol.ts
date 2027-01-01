/**
 * L'OUVERTURE D'UNE PLAYLIST (29/12/2026, Luc : « l'image du fond s'etend en gros, avec le titre qui
 * se deplace, et apres les autres animes qui apparaissent au fur et a mesure »).
 *
 * Un calque pose AU-DESSUS des pages : l'image part de la place exacte de la tuile et grandit jusqu'au
 * haut de la page, le titre glisse du centre au bas a gauche. L'accueil s'assombrit, et Next change
 * vraiment de page une fois qu'on ne le voit plus. A l'arrivee, le calque et la page montrent la meme
 * chose au pixel pres : il s'enleve. Au retour, le chemin inverse, jusqu'a la tuile.
 *
 * DEUX CADRES EMBOITES, `transform` SEUL (30/12/2026, Luc : « ca saccade ») : la carte graphique les
 * deplace sans attendre la page qui se construit dessous. Un `clip-path`, lui, se redessine a chaque
 * image. Le cadre se deforme, l'image se contre-deforme : les etapes sont calculees d'avance (`etapes`).
 * Voile et fondu remplissent le cadre et le suivent : aucun bord ne se voit en route.
 *
 * Joue AUSSI quand l'appareil demande moins de mouvement : choix de Luc, dont le PC l'annonce.
 */
import Router from "next/router";
import { gesteVisuel } from "@/lib/mobile/backStack";
import { image, ombreTitre, type Playlist } from ".";

const DUREE = 620;
const RETOUR = 520;
/** L'accueil est cache : la page peut changer dessous. */
const NOIR = 260;
/** Les affiches entrent quand l'image a presque fini son chemin. */
const BAS = 470;
const ETAPES = 40;

type Boite = { x: number; y: number; w: number; h: number };
type Vol = {
  p: Playlist;
  couche: HTMLElement;
  voile: HTMLElement;
  cadre: HTMLElement;
  fond: HTMLElement;
  ombre: HTMLElement;
  degrade: HTMLElement;
  /** Suit le cadre sans etre coupe par lui : son trait couvre le bord du bas, qui laissait une ligne claire. */
  bord: HTMLElement;
  trait: HTMLElement;
  titre: HTMLImageElement;
  /** Le haut de la page, et le titre a l'arrivee. */
  H: Boite;
  T: Boite;
  tuile: HTMLElement | null;
  /** Le haut de la page, cache tant que l'image n'est pas posee dessus. */
  tete?: HTMLElement;
  debut: number;
  fin: Promise<unknown>;
  filet: number;
  retour?: boolean;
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

/* ── L'image de la page ouverte, prete avant le clic ── */
const grandes = new Map<string, HTMLImageElement>();
/** Au survol ou a l'appui : telechargee et decodee. */
export function prepare(cle: string): HTMLImageElement {
  let i = grandes.get(cle);
  if (!i) {
    i = new Image();
    i.src = image(cle, "g");
    // Quelques-unes : decodee, une image pese 8 Mo.
    if (grandes.size > 5) grandes.delete(grandes.keys().next().value!);
    grandes.set(cle, i);
  }
  void i.decode().catch(() => {});
  return i;
}
/** Une tuile qu'on voit : son image arrive dans le cache du navigateur, sans etre decodee. Une seule a la fois : seize d'un
    coup prenaient la place des tuiles suivantes (01/01/2027). */
const demandees = new Set<string>();
const file: string[] = [];
let occupe = false;
function suivante() {
  // La derniere vue d'abord : les autres sont peut-etre deja loin.
  const cle = file.pop();
  occupe = !!cle;
  if (!cle) return;
  const i = new Image();
  (i as any).fetchPriority = "low";
  i.onload = i.onerror = suivante;
  i.src = image(cle, "g");
}
export function enCache(cle: string) {
  const c = (navigator as any).connection;
  if (demandees.has(cle) || c?.saveData || /2g|3g/.test(c?.effectiveType ?? "")) return;
  demandees.add(cle);
  file.push(cle);
  if (!occupe) suivante();
}

export const enVol = (cle: string) => vol?.p.cle === cle && !vol.retour;

/* ── Le mouvement ── */

/** cubic-bezier(.32,.72,0,1) : part tout de suite, se pose en douceur. */
const COURBE = "cubic-bezier(.32,.72,0,1)";
function avance(x: number): number {
  const c = (t: number, a: number, b: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  let [g, d] = [0, 1];
  for (let i = 0; i < 24; i++) {
    const t = (g + d) / 2;
    if (c(t, 0.32, 0) < x) g = t;
    else d = t;
  }
  return c((g + d) / 2, 0.72, 1);
}
const entre = (a: Boite, b: Boite, e: number): Boite => ({ x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, w: a.w + (b.w - a.w) * e, h: a.h + (b.h - a.h) * e });

/** Le navigateur pose une image sur des pixels entiers : viser a cote la ferait sauter d'un pixel a l'arrivee. */
const entiere = (b: Boite): Boite => {
  const d = devicePixelRatio || 1;
  const r = (x: number) => Math.round(x * d) / d;
  const [x, y] = [r(b.x), r(b.y)];
  return { x, y, w: r(b.x + b.w) - x, h: r(b.y + b.h) - y };
};
/** Le cadre dans la boite `b`, et l'image (`S`, a l'ecran) qui s'y contre-deforme pour rester droite. */
function etat(v: Vol, b: Boite, S = couvre(b, v.p.cadre)): [string, string] {
  const { H } = v;
  const [sx, sy] = [b.w / H.w, b.h / H.h];
  const F = couvre(H, v.p.cadre);
  return [
    `translate(${b.x - H.x}px, ${b.y - H.y}px) scale(${sx}, ${sy})`,
    `translate(${(S.x - b.x) / sx - (F.x - H.x)}px, ${(S.y - b.y) / sy - (F.y - H.y)}px) scale(${S.w / F.w / sx}, ${S.h / F.h / sy})`,
  ];
}
const coins = (v: Vol, b: Boite, r: number) => `${(r * v.H.w) / b.w}px / ${(r * v.H.h) / b.h}px`;
const etatTitre = (v: Vol, b: Boite) => `translate(${b.x - v.T.x}px, ${b.y - v.T.y}px) scale(${b.w / v.T.w})`;

/** Une propriete va ou on lui dit depuis l'endroit ou elle en est, meme en plein vol. */
function va(el: HTMLElement, vers: Record<string, string>, duree: number, delai = 0, courbe = COURBE) {
  const s = getComputedStyle(el);
  const de = Object.fromEntries(Object.keys(vers).map((k) => [k, (s as any)[k]]));
  el.getAnimations().forEach((a) => a.cancel());
  Object.assign(el.style, vers);
  return el.animate([de, vers], { duration: duree, delay: delai, easing: courbe, fill: "backwards" }).finished.catch(() => {});
}
/** Le cadre, l'image et ses coins, d'ou ils en sont jusqu'a la boite `b`. */
function vaCadre(v: Vol, b: Boite, r: number, duree: number) {
  const s = getComputedStyle(v.cadre);
  const m = new DOMMatrixReadOnly(s.transform);
  const de: Boite = { x: v.H.x + m.e, y: v.H.y + m.f, w: v.H.w * m.a, h: v.H.h * m.d };
  const radius = s.borderRadius;
  [v.cadre, v.fond, v.bord].forEach((e) => e.getAnimations().forEach((a) => a.cancel()));
  // Vers une tuile (`r`) : l'image finit la ou la tuile la pose, au pixel pres.
  const S = couvre(b, v.p.cadre);
  const ecart = r ? entiere(S) : S;
  const pas = Array.from({ length: ETAPES + 1 }, (_, i) => {
    const e = avance(i / ETAPES);
    const k = entre(de, b, e);
    const s = couvre(k, v.p.cadre);
    return etat(v, k, { x: s.x + (ecart.x - S.x) * e, y: s.y + (ecart.y - S.y) * e, w: s.w + (ecart.w - S.w) * e, h: s.h + (ecart.h - S.h) * e });
  });
  const o = { duration: duree, fill: "backwards" as const };
  [v.cadre.style.transform, v.fond.style.transform] = pas[ETAPES];
  v.bord.style.transform = pas[ETAPES][0];
  v.cadre.style.borderRadius = coins(v, b, r);
  // A part : un coin se redessine, le deplacement ne doit pas l'attendre.
  v.cadre.animate([{ borderRadius: radius }, { borderRadius: coins(v, b, r) }], { ...o, easing: COURBE });
  v.fond.animate(pas.map((x) => ({ transform: x[1] })), o);
  v.bord.animate(pas.map((x) => ({ transform: x[0] })), o);
  return v.cadre.animate(pas.map((x) => ({ transform: x[0] })), o).finished.catch(() => {});
}

function construit(p: Playlist, l: "fr" | "en"): Vol {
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
  const [f, ratio, w] = p.titre[l];
  const titre = document.createElement("img");
  titre.className = "as-pl-titre";
  titre.src = `/playlists/${f}`;
  titre.alt = "";
  Object.assign(titre.style, { width: `calc(var(--as-pl-ref) * ${w / 100})`, aspectRatio: String(ratio) });
  for (const [k, c] of Object.entries(ombreTitre(p))) titre.style.setProperty(k, c);
  tete.appendChild(titre);
  document.body.appendChild(couche);
  const [H, T] = [boite(tete), boite(titre)];
  const F = couvre(H, p.cadre);
  const cadre = cree("as-envol-cadre");
  couche.insertBefore(cadre, tete);
  Object.assign(cadre.style, { left: `${H.x}px`, top: `${H.y}px`, width: `${H.w}px`, height: `${H.h}px` });
  const fond = cree("as-envol-fond", cadre);
  Object.assign(fond.style, { left: `${F.x - H.x}px`, top: `${F.y - H.y}px`, width: `${F.w}px`, height: `${F.h}px`, backgroundImage: `url(${image(p.cle, "t")})` });
  // La grande par-dessus la petite, en fondu, une fois decodee.
  const grande = prepare(p.cle).cloneNode() as HTMLImageElement;
  grande.alt = "";
  fond.appendChild(grande);
  grande.decode().then(() => (grande.dataset.la = ""), () => {});
  const ombre = cree("as-tuile-voile", cadre);
  const degrade = cree("as-pl-degrade", cadre);
  const bord = cree("as-envol-bord");
  couche.insertBefore(bord, tete);
  Object.assign(bord.style, { left: `${H.x}px`, top: `${H.y}px`, width: `${H.w}px`, height: `${H.h}px` });
  const trait = cree("", bord);
  return { p, couche, voile, cadre, fond, ombre, degrade, bord, trait, titre, H, T, tuile: null, debut: performance.now(), fin: Promise.resolve(), filet: 0 };
}

/** L'image et le titre de la page, caches tant que ceux du calque volent. */
const montre = (tete: HTMLElement | undefined, oui: boolean) => tete?.closest(".as-pl")?.toggleAttribute("data-vole", !oui);

const rayon = (t: Element) => parseFloat(getComputedStyle(t).borderTopLeftRadius) || 0;

function enleve(v: Vol) {
  window.clearTimeout(v.filet);
  if (v.tuile) v.tuile.style.visibility = "";
  montre(v.tete, true);
  v.couche.remove();
  if (vol === v) vol = null;
}

/** Le clic sur une tuile : l'image part, la page change quand l'accueil n'est plus visible. */
export function decolle(tuile: HTMLElement, p: Playlist, l: "fr" | "en", adresse: string) {
  if (vol) enleve(vol);
  origines.set(p.slug, { page: nue(location.pathname), rangee: tuile.closest<HTMLElement>("[data-rangee]")?.dataset.rangee });
  const v = (vol = construit(p, l));
  const b = boite(tuile);
  const t = tuile.querySelector("[data-titre]");
  [v.cadre.style.transform, v.fond.style.transform] = etat(v, b);
  v.cadre.style.borderRadius = coins(v, b, rayon(tuile));
  if (t) v.titre.style.transform = etatTitre(v, boite(t));
  v.voile.style.opacity = "0";
  v.degrade.style.opacity = "0";
  v.trait.style.opacity = "0";
  v.tuile = tuile;
  tuile.style.visibility = "hidden";
  v.fin = Promise.all([
    vaCadre(v, v.H, 0, DUREE),
    va(v.titre, { transform: etatTitre(v, v.T) }, DUREE),
    va(v.voile, { opacity: "1" }, NOIR, 0, "ease-in-out"),
    va(v.ombre, { opacity: "0" }, 380, 40, "ease-out"),
    va(v.degrade, { opacity: "1" }, 380, 40, "ease-out"),
    va(v.trait, { opacity: "1" }, 380, 40, "ease-out"),
  ]);
  void Router.prefetch(adresse);
  window.setTimeout(() => {
    if (vol === v) void Router.push(adresse).then((ok) => ok || (vol === v && !v.tete && enleve(v)));
  }, NOIR);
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
  if (!v || v.retour || v.p.cle !== p.cle) return null;
  v.tete = tete;
  montre(tete, false);
  void v.fin.then(async () => {
    const img = tete.closest(".as-pl")?.querySelector<HTMLImageElement>(".as-pl-image");
    await Promise.race([img?.decode().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    if (vol !== v || v.retour) return;
    // La page montre la meme chose dessous : seule la barre du haut revient, en fondu.
    montre(tete, true);
    await va(v.couche, { opacity: "0" }, 180, 0, "linear");
    if (vol === v && !v.retour) enleve(v);
  });
  return new Promise<void>((r) => setTimeout(r, Math.max(0, BAS - (performance.now() - v.debut)))).then(() => {
    if (!v.retour) v.voile.style.visibility = "hidden";
  });
}
export function quitte(p: Playlist) {
  if (ici?.p === p) ici = null;
}

/* ── Le retour ── */

/** La croix, Echap : l'image repart tout de suite, la page d'avant revient dessous. */
export function ferme(p: Playlist) {
  if (vol?.retour) return;
  const o = origines.get(p.slug);
  rentre(o ?? { page: "/en" });
  if (o) Router.back();
  else void Router.push("/en");
}

function rentre(origine: { page: string; rangee?: string }) {
  if (!ici) return;
  const { p, tete, langue } = ici;
  let v = vol;
  if (!v) {
    const y = tete.getBoundingClientRect().top;
    v = vol = construit(p, langue);
    v.ombre.style.opacity = "0";
    /* On a fait defiler : l'image n'a pas bouge, le titre reprend d'ou il est ; hors de l'ecran, il
       reparait a sa place. */
    const d = y + v.H.h < 120 ? 0 : y - v.H.y;
    [v.cadre.style.transform, v.fond.style.transform] = etat(v, v.H);
    v.titre.style.transform = etatTitre(v, { ...v.T, y: v.T.y + d });
    v.couche.style.opacity = "0";
  }
  const w = v;
  w.retour = true;
  w.voile.style.visibility = "";
  // Le contenu s'efface sous le calque ; l'image, elle, est deja a sa place.
  void va(w.voile, { opacity: "1" }, 130, 0, "linear");
  void va(w.couche, { opacity: "1" }, 130, 0, "linear");
  window.clearTimeout(w.filet);
  w.filet = window.setTimeout(() => enleve(w), 12_000);
  const debut = performance.now();
  // La page change : ce qui reste de la playlist est deja cache, ou l'est maintenant.
  const couvert = () => [w.voile, w.couche].forEach((e) => e.getAnimations().forEach((a) => a.finish()));
  const fini = () => {
    Router.events.off("beforeHistoryChange", couvert);
    Router.events.off("routeChangeComplete", arrive);
    Router.events.off("routeChangeError", rate);
  };
  const rate = () => (fini(), enleve(w));
  const arrive = () => {
    fini();
    // Deux images : la page est peinte, son defilement et ses rangees sont a leur place.
    const suite = () => requestAnimationFrame(() => requestAnimationFrame(() => vol === w && seRange(w, origine)));
    window.setTimeout(suite, Math.max(0, 110 - (performance.now() - debut)));
  };
  Router.events.on("beforeHistoryChange", couvert);
  Router.events.on("routeChangeComplete", arrive);
  Router.events.on("routeChangeError", rate);
}

/** La tuile d'ou elle vient. Hors de l'ecran, la page se remet dessus : personne ne la voit encore. */
function cherche(cle: string, rangee?: string): HTMLElement | null {
  const toutes = [...document.querySelectorAll<HTMLElement>(`[data-playlist="${cle}"]`)].filter((e) => e.getBoundingClientRect().width > 0);
  const vue = (e: Element) => {
    const r = e.getBoundingClientRect();
    return r.top > -r.height / 2 && r.bottom < innerHeight + r.height / 2 && r.left > -r.width / 2 && r.right < innerWidth + r.width / 2;
  };
  const sienne = toutes.find((e) => e.closest<HTMLElement>("[data-rangee]")?.dataset.rangee === rangee);
  if (sienne && !vue(sienne)) sienne.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
  return sienne ?? toutes.find(vue) ?? null;
}

function seRange(v: Vol, o: { page: string; rangee?: string }) {
  if (v.tuile) v.tuile.style.visibility = "";
  const t = cherche(v.p.cle, o.rangee);
  if (!t) {
    void va(v.couche, { opacity: "0" }, 240, 0, "ease-out").then(() => enleve(v));
    return;
  }
  const b = boite(t);
  const titre = t.querySelector("[data-titre]");
  v.tuile = t;
  t.style.visibility = "hidden";
  void Promise.all([
    vaCadre(v, b, rayon(t), RETOUR),
    titre ? va(v.titre, { transform: etatTitre(v, boite(titre)) }, RETOUR) : null,
    va(v.voile, { opacity: "0" }, 340, 0, "ease-out"),
    va(v.degrade, { opacity: "0" }, 260, 0, "ease-out"),
    va(v.trait, { opacity: "0" }, 260, 0, "ease-out"),
    va(v.ombre, { opacity: "1" }, 300, 100, "ease-out"),
  ]).then(async () => {
    // La tuile est dessous, a la meme place : le calque s'efface dessus.
    t.style.visibility = "";
    await va(v.couche, { opacity: "0" }, 120, 0, "linear");
    enleve(v);
  });
}

if (typeof window !== "undefined") {
  Router.events.on("routeChangeStart", (url: string, o?: { shallow?: boolean }) => {
    /* Un retour du navigateur : l'adresse a DEJA change. Ecouter `popstate` ne le disait que si ce
       module etait charge avant le routeur (30/12/2026 : pas de retour anime en arrivant d'ailleurs). */
    if (o?.shallow || !ici || vol?.retour || gesteVisuel() || nue(location.pathname) !== nue(url)) return;
    const origine = origines.get(ici.p.slug);
    if (origine && origine.page === nue(url)) rentre(origine);
  });
  Router.events.on("routeChangeError", (_: unknown, url: string) => {
    // La playlist n'a pas pu s'ouvrir : on rend la page telle qu'elle etait.
    if (vol && nue(url).endsWith(`/playlist/${vol.p.slug}`)) enleve(vol);
  });
}
