/**
 * LA VIDEO DE LA FICHE, REPRISE TELLE QUELLE PAR LE LECTEUR (12/12/2026).
 *
 * Idee de Luc : lancer la video cachee et muette des la fiche, pour qu'elle soit
 * instantanee sur la page de lecture. La fiche preparait deja un <video>
 * invisible, mais le jetait au clic et le lecteur en remontait un autre : 1,2 s
 * de noir en reprise, clic 3 s apres l'ouverture. C'est maintenant la MEME
 * balise, avec son tampon, qui passe de l'une a l'autre. Elle attend en pause
 * sur la bonne image ; pas encore prete, elle continue au lieu de repartir.
 *
 * Deux points d'appui dans Vidstack 1.9.8 (a revoir a chaque mise a jour) :
 *  - React cree le <video> par `document.createElement` : on lui rend le notre
 *    (`prete`), il le possede ensuite comme un autre ;
 *  - `SourceSelection` ne recharge pas une source egale a `provider.currentSrc`
 *    (`isSameSrc`) : on la lui annonce (`annonceSource`), puis on rejoue les
 *    evenements qu'il a manques (`rejoue`).
 *
 * `localStorage["aniscroll:videoGardee"] = "0"` rend l'ancien chemin.
 */

import type { HlsGarde } from "./hlsGarde";
import { reprendsGroupe } from "./segmentPreload";

export type VideoGardee = {
  /** `sourceKey` : anime, episode, lecteur, langue. */
  cle: string;
  pos: number;
  video: HTMLVideoElement;
  /** Ce qui distingue deux flux sous la meme cle (texte du master, ou son adresse). */
  flux: string;
  /** hls.js : l'instance passe au lecteur avec la balise (lib/watch/hlsGarde). */
  hls?: HlsGarde;
  /** Detruit la video (posee par `gardeVideo`). */
  fin?: () => void;
};

const GARDE_MS = 10 * 60_000;
let gardee: (VideoGardee & { fin: () => void; minuterie: number }) | null = null;

/** La derniere passee au lecteur : ne pas en remonter une seconde a cote. */
let prise: { cle: string; video: HTMLVideoElement; a: number; pos: number; g: VideoGardee } | null = null;

/** Le lecteur s'est monte sans video gardee : il a la sienne. La fiche, encore
    en train d'attendre son manifeste, en montait alors une seconde a cote : deux
    hls.js sur le meme segment, le meme debit (12/12/2026). */
let sansGardee: { cle: string; a: number } | null = null;

const episodeDe = (cle: string) => cle.split(":").slice(0, 2).join(":");

export function videoGardeeActive(): boolean {
  try {
    return localStorage.getItem("aniscroll:videoGardee") !== "0";
  } catch {
    return true;
  }
}

/** Garde cette video ; la precedente est detruite. `fin` la detruit. */
export function gardeVideo(v: VideoGardee, fin: () => void): void {
  lacheVideo();
  gardee = { ...v, fin, minuterie: window.setTimeout(() => lacheVideo(), GARDE_MS) };
}

/* hls.js : meme fichier, jeton neuf dans la query (vidmoly, reextrait au
   survol). L'ancien tient comme il tiendrait pendant une lecture. */
const memeFlux = (a: string, b: string) =>
  a === b || (/^https?:/.test(a) && !/[?&]url=/.test(a) && a.split("?")[0] === b.split("?")[0]);

export function estGardee(cle: string, pos: number, flux: string): boolean {
  return !!gardee && gardee.cle === cle && memeFlux(gardee.flux, flux) && Math.abs(gardee.pos - pos) < 0.5;
}

/** Le lecteur a pris la video de cette cle et la tient (ou la pose, 3 s). */
export function estPrise(cle: string): boolean {
  if (
    sansGardee?.cle === cle &&
    (Date.now() - sansGardee.a < 3000 || !!document.querySelector("[data-media-player] video"))
  )
    return true;
  return !!prise && prise.cle === cle && (prise.video.isConnected || Date.now() - prise.a < 3000);
}

/** Detruit la video gardee, sauf si elle est celle de cet episode (`id:ep`). */
export function lacheVideo(saufEpisode?: string): void {
  if (!gardee || (saufEpisode && episodeDe(gardee.cle) === saufEpisode)) return;
  const g = gardee;
  gardee = null;
  window.clearTimeout(g.minuterie);
  g.fin();
}

/** Detruit la video gardee si elle est de cet anime (ou `id:ep`) : la fiche
    suivante a peut-etre deja la sienne. */
export function lacheVideoDe(aniId: number | string): void {
  if (gardee?.cle.startsWith(`${aniId}:`)) lacheVideo();
}

/** Le lecteur la prend : elle est a lui. Meme episode mais autre lecteur ou
    autre position : elle ne servira plus, on la detruit. */
export function prendsVideo(cle: string, pos: number, flux: string): VideoGardee | null {
  /* React peut rejouer un premier rendu et jeter le precedent (StrictMode, rendu
     interrompu) : la meme demande, tant que personne n'a pose la balise, rend la
     meme video. Rendre « rien » laissait la balise promise sans son hls.js, et la
     lecture retombait de 300 s a 0 (19/12/2026). */
  if (prise && prise.cle === cle && prise.pos === pos && !prise.video.parentNode && Date.now() - prise.a < 1000 && memeFlux(prise.g.flux, flux))
    return prise.g;
  sansGardee = { cle, a: Date.now() };
  // On va lire : la suite des segments que la fiche n'a pris qu'au debut.
  reprendsGroupe(cle);
  if (!gardee || episodeDe(gardee.cle) !== episodeDe(cle)) return null;
  if (!estGardee(cle, pos, flux) || gardee.video.error || !videoGardeeActive()) {
    lacheVideo();
    return null;
  }
  const g = gardee;
  gardee = null;
  sansGardee = null;
  window.clearTimeout(g.minuterie);
  prise = { cle, video: g.video, a: Date.now(), pos, g };
  return g;
}

/**
 * Le prochain <video> cree dans ce document sera celui-ci. Les essais de
 * Vidstack (`createElement("video").canPlayType`) le recoivent aussi, sans
 * effet ; des qu'il a un parent (React l'a pose) ou apres 3 s, tout redevient
 * normal. `jamais` : personne ne l'a pris.
 */
export function prete(video: HTMLVideoElement, jamais: () => void): void {
  const natif = Document.prototype.createElement;
  const rends = () => {
    if (Object.prototype.hasOwnProperty.call(document, "createElement")) delete (document as any).createElement;
  };
  (document as any).createElement = function (this: Document, nom: string, options?: any) {
    if (String(nom).toLowerCase() === "video" && !video.parentNode) return video;
    if (video.parentNode) rends();
    return natif.call(document, nom, options);
  };
  window.setTimeout(() => {
    rends();
    if (!video.parentNode) jamais();
  }, 3000);
}

/** `provider` croit avoir deja charge `source` ; toute autre passe par lui. */
export function annonceSource(provider: any, source: { src: string; type: string }): void {
  const charge = provider.loadSource.bind(provider);
  Object.defineProperty(provider, "currentSrc", { configurable: true, value: source });
  provider.loadSource = (s: any, preload: any) => {
    delete provider.currentSrc;
    delete provider.loadSource;
    return charge(s, preload);
  };
}

/** Les evenements de chargement deja passes, pour ceux qui viennent d'arriver. */
export function rejoue(video: HTMLVideoElement, avantCanplay?: () => void): void {
  /* PAS AVANT UNE DUREE (16/12/2026, Luc : « pas l'impression que ce soit le
     debut de l'anime »). Le fournisseur HLS de Vidstack declenche `canplay` des
     qu'il voit LEVEL_LOADED (rejoue par `rejoueHls`) et fixe alors sa duree a la
     fin de `seekable`. Repris trop tot, la MediaSource n'a pas encore de duree :
     `seekable` est vide, Vidstack retient Infinity, se croit en DIRECT, saute a
     `playing` vers la position de synchro du direct (fin - 30 s : 1 422 s sur
     1 452, banc) et refuse ensuite la vraie duree, qu'il tient pour celle d'un
     direct. `loadstart` part tout de suite (Vidstack se met a ecouter les vrais
     evenements), le reste attend une duree et un `seekable`, 2 s au plus. */
  const pret = () => Number.isFinite(video.duration) && video.seekable.length > 0;
  if (!pret()) {
    video.dispatchEvent(new Event("loadstart"));
    let fait = false;
    let limite = false;
    const go = () => {
      if (fait || (!pret() && !limite)) return;
      fait = true;
      video.removeEventListener("durationchange", go);
      window.clearTimeout(t);
      rejoueMaintenant(video, avantCanplay, true);
    };
    const t = window.setTimeout(() => ((limite = true), go()), 2000);
    video.addEventListener("durationchange", go);
    return;
  }
  rejoueMaintenant(video, avantCanplay);
}

function rejoueMaintenant(video: HTMLVideoElement, avantCanplay?: () => void, dejaLoadstart = false): void {
  const rs = video.readyState;
  const dis = (t: string) => video.dispatchEvent(new Event(t));
  const dits = dejaLoadstart ? [] : ["loadstart"];
  if (rs >= 1) dits.push("durationchange", "loadedmetadata");
  if (rs >= 2) dits.push("loadeddata", "progress");
  dits.splice(0).forEach(dis);
  avantCanplay?.();
  if (rs >= 3) dits.push("canplay");
  if (rs >= 4) dits.push("canplaythrough");
  /* Deja prete, notre lancement automatique l'a demarree avant que Vidstack
     n'ecoute : sans eux il se croit en pause (bouton, barre figes). */
  if (rs >= 3 && !video.paused) dits.push("play", "playing");
  dits.forEach(dis);
  /* Vu une fois sur cinq passages (12/12), cause non etablie : la video joue,
     Vidstack reste « en pause ». On les remet d'accord pendant 3 s. */
  let tours = 12;
  const accord = window.setInterval(() => {
    if (--tours < 0 || !video.isConnected) return window.clearInterval(accord);
    if (video.paused || video.readyState < 3) return;
    if (video.closest("[data-media-player]")?.hasAttribute("data-paused")) ["play", "playing"].forEach(dis);
  }, 250);
}
