/**
 * LA VIDEO DE LA FICHE, VERSION HLS.JS (12/12/2026) — cf. lib/watch/videoGardee.
 *
 * Meme idee que pour anizone : un <video> cache, muet, en pause sur l'image de
 * depart, que le lecteur reprend tel quel. Ici c'est aussi l'INSTANCE hls.js
 * qui passe de l'un a l'autre, avec la configuration du lecteur
 * (lib/watch/hlsConfig) : une autre donnerait une autre qualite ou une autre
 * horloge (OP/ED).
 *
 * Appuis dans Vidstack 1.9.8 (a revoir a chaque mise a jour) : le fournisseur
 * HLS fait `new library(config)`, pose ses ecouteurs, `attachMedia`, puis
 * `loadSource(src)`. On lui donne une fabrique qui rend l'instance existante ;
 * `attachMedia` et `loadSource` ne font rien cette fois-la ; puis on rappelle
 * ses ecouteurs (`rejoueHls`) avec ce qu'ils ont manque.
 */

import { configHls, gardeUneFamille, noteInitPts, poseePlancher, choisisPisteSon, progressifActif } from "./hlsConfig";
import { getLoaderMemoire, loadHlsLibrary } from "./playerCode";
import { DEBUT_PARTIEL_S, FragAvecMemoire } from "./segmentPreload";
import { estGardee, estPrise, gardeVideo, lacheVideo, videoGardeeActive, type VideoGardee } from "./videoGardee";

type Ecoute = { nom: string; fn: (...a: any[]) => void; ctx: any };
export type HlsGarde = {
  instance: any;
  /** Dernier `LEVEL_LOADED`, `MANIFEST_PARSED`, `FRAG_BUFFERED`. */
  vus: Record<string, any>;
  ecoutes: Ecoute[];
  /** Rend au tampon sa taille normale et retire nos ecouteurs. */
  libere: () => void;
};

/** Ordinateur seulement, comme decide au depart ; `0` dans localStorage coupe. */
export function peutGarderHls(): boolean {
  return (
    typeof window !== "undefined" && videoGardeeActive() && !window.matchMedia?.("(pointer: coarse)").matches
  );
}

/** Monte la video cachee. `false` : impossible ici, prendre l'ancien chemin. */
export async function gardeVideoHls(o: {
  cle: string;
  url: string;
  at: number;
  serveur: string;
  direct: boolean;
  audioLang?: string | null;
  /** L'image de `at` decodee (lib/watch/premiereImage) ; rappele tant qu'il rend `false`. */
  surImage?: (v: HTMLVideoElement) => boolean;
}): Promise<boolean> {
  const deja = () => estGardee(o.cle, o.at, o.url) || estPrise(o.cle);
  if (deja()) return true;
  const Hls: any = await loadHlsLibrary().then((m: any) => m.default || m, () => null);
  if (!Hls?.isSupported?.()) return false;
  if (deja()) return true;
  const config = configHls({
    serveur: o.serveur,
    direct: o.direct,
    position: o.at,
    pLoader: getLoaderMemoire(),
    fLoader: FragAvecMemoire,
  });
  /* Cachee, elle ne prend que le debut : ~10 s d'un CDN direct, un seul segment
     par le Worker (megaplay), comme le prechauffage qu'elle remplace. */
  /* Lecture progressive d'un CDN direct (ansembed, vidmoly) : DEBUT_PARTIEL_S
     seulement, segments pris « debut seul » (segmentPreload) ; la suite au clic
     (Luc, 15/12/2026 : « réduit un max la taille du segment récupéré en amont »). */
  const cache = o.direct ? (progressifActif(o.serveur) ? DEBUT_PARTIEL_S : 10) : 1;
  const hls = new Hls({ ...config, maxBufferLength: cache, maxMaxBufferLength: cache, asGroupe: o.cle });
  const E = Hls.Events;
  const vus: Record<string, any> = {};
  const note = (nom: string, d: any) => (vus[nom] = d);
  const poses: [string, (...a: any[]) => void][] = [
    [E.MANIFEST_PARSED, note],
    [E.LEVEL_LOADED, note],
    [E.FRAG_BUFFERED, note],
    [
      E.MANIFEST_PARSED,
      () => {
        if (o.serveur === "megaplay") gardeUneFamille(hls);
        poseePlancher(hls);
      },
    ],
    [E.INIT_PTS_FOUND, (_: any, d: any) => noteInitPts(hls, d)],
    [E.ERROR, (_: any, d: any) => d?.fatal && lacheVideo()],
  ];
  if (o.audioLang) {
    const son = () => choisisPisteSon(hls, o.audioLang!);
    poses.push([E.MANIFEST_PARSED, son], [E.AUDIO_TRACKS_UPDATED, son]);
  }
  poses.forEach(([nom, fn]) => hls.on(nom, fn));

  const v = document.createElement("video");
  v.muted = true;
  v.preload = "auto";
  v.crossOrigin = "anonymous";
  let vu = 0;
  const horloge = window.setInterval(() => {
    if (v.parentNode) return window.clearInterval(horloge);
    if (v.readyState < 2 || v.seeking || !v.videoWidth || Math.abs(v.currentTime - o.at) > 1) return;
    // `readyState` dit « decodable », pas « peinte » : un tour de plus.
    if (!vu++) return;
    if (o.surImage && !o.surImage(v) && vu < 150) return;
    window.clearInterval(horloge);
  }, 80);
  gardeVideo(
    {
      cle: o.cle,
      pos: o.at,
      video: v,
      flux: o.url,
      hls: {
        instance: hls,
        vus,
        ecoutes: [],
        libere: () => {
          poses.forEach(([nom, fn]) => hls.off(nom, fn));
          hls.config.maxBufferLength = config.maxBufferLength;
          hls.config.maxMaxBufferLength = config.maxMaxBufferLength;
        },
      },
    },
    () => {
      window.clearInterval(horloge);
      hls.destroy();
      v.removeAttribute("src");
      v.load();
    },
  );
  hls.loadSource(o.url);
  hls.attachMedia(v);
  return true;
}

/** Le fournisseur HLS de Vidstack recevra cette instance au lieu d'en creer une. */
export function donneHls(provider: any, g: VideoGardee, src: string): void {
  const { instance: hls, ecoutes, libere } = g.hls!;
  function Reprise() {
    libere();
    for (const pose of ["on", "once"]) {
      const normal = hls[pose];
      hls[pose] = function (nom: string, fn: any, ctx: any = hls) {
        ecoutes.push({ nom, fn, ctx });
        return normal.call(hls, nom, fn, ctx);
      };
    }
    hls.attachMedia = () => {
      delete hls.attachMedia;
    };
    hls.loadSource = (url: string) => {
      delete hls.loadSource;
      if (url !== src) hls.loadSource(url);
    };
    return hls;
  }
  // `Events`, `isSupported`… : ceux du vrai constructeur.
  Object.setPrototypeOf(Reprise, hls.constructor);
  provider.library = () => Promise.resolve({ default: Reprise });
}

/** Rappelle les ecouteurs arrives apres coup. `_onLevelLoaded` de Vidstack y
    prend la duree, les qualites et les pistes, puis annonce `canplay`. */
export function rejoueHls(g: VideoGardee): void {
  const { instance: hls, vus, ecoutes } = g.hls!;
  delete hls.on;
  delete hls.once;
  const E = hls.constructor.Events;
  const dis = (nom: string, d: any) => {
    if (!d) return;
    for (const e of ecoutes)
      if (e.nom === nom) {
        try {
          e.fn.call(e.ctx, nom, d);
        } catch {
          /* un ecouteur ne doit pas empecher les suivants */
        }
      }
  };
  dis(E.MANIFEST_PARSED, vus[E.MANIFEST_PARSED]);
  /* Vidstack ne passe en qualite « auto » que si `currentLevel` vaut -1, comme
     au tout debut. Sinon il fige le niveau et VIDE le tampon. */
  const niveau = hls.currentLevel;
  Object.defineProperty(hls, "currentLevel", { configurable: true, get: () => -1, set: () => {} });
  try {
    dis(E.LEVEL_LOADED, vus[E.LEVEL_LOADED]);
    if (niveau >= 0) dis(E.LEVEL_SWITCHED, { level: niveau });
  } finally {
    delete hls.currentLevel;
  }
  if (vus[E.LEVEL_LOADED] && hls.audioTrack >= 0) dis(E.AUDIO_TRACK_SWITCHED, { id: hls.audioTrack });
  dis(E.FRAG_BUFFERED, vus[E.FRAG_BUFFERED]);
  if (hls.__initPtsS != null) g.video.dispatchEvent(new Event("aniscroll:initpts"));
}
