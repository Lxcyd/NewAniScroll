/**
 * LES LUMIERES D'AMBIANCE SUR ANDROID (30/12/2026).
 *
 * Un Lenovo Idea Tab Plus (Mali-G57, ecran 2560×1600) plantait au lancement d'un episode, sur
 * la prod comme sur dev. Suspect, pas prouve : la relecture de la video 1080p par la page.
 *
 *  1. `douces()` : tout ecran tactile hors iPhone et iPad. La video est lue UNE fois pour toutes
 *     les lumieres, au plus toutes les LECTURE_MS, dans un relais que la puce graphique garde.
 *     En plein ecran, l'image n'est pas repeinte (c'etait pour l'iPhone, cf. AmbiantBandes).
 *  2. `sobres()` : la page est morte pendant une lecture avec lumieres. Pendant DUREE_MS, elles
 *     prennent les couleurs de l'image de l'episode, sans plus jamais lire la video.
 *
 * Comment on sait qu'elle est morte : une marque posee pendant la lecture, retiree par toute
 * sortie normale (pause, arriere-plan, depart). Tuee, la page ne retire rien. Meme idee que
 * `trailerSobre`.
 */
const MARQUE = "as-lumieres-marque";
const SOBRE = "as-lumieres-sobres";
const DUREE_MS = 30 * 86_400_000;
/** Une page morte apres une longue lecture n'accuse plus les lumieres. */
const ACCUSE_MS = 10 * 60_000;
const BAT_MS = 2000;
export const LECTURE_MS = 200;
/** Assez grand pour viser une toile gardee par la puce graphique (Chrome confie les petites au processeur). */
const RELAIS_L = 384;

const lis = (cle: string): any => {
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

let doux: boolean | undefined;
export function douces(): boolean {
  if (doux !== undefined) return doux;
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return (doux = !ios && (/Android|CrOS/.test(ua) || window.matchMedia("(pointer: coarse)").matches));
}

let sobre: boolean | undefined;
export function sobres(): boolean {
  if (sobre !== undefined) return sobre;
  if (!douces()) return false;
  const m = lis(MARQUE);
  if (m) {
    ecris(MARQUE, null);
    if (m.t - m.debut < ACCUSE_MS) ecris(SOBRE, { quand: Date.now() });
  }
  const s = lis(SOBRE);
  return (sobre = !!s && Date.now() - s.quand < DUREE_MS);
}

/** Tient la marque pendant la lecture ; rend de quoi l'arreter. */
export function veille(joue: () => boolean): () => void {
  if (!douces() || sobres()) return () => {};
  let debut = 0;
  const leve = () => {
    if (!debut) return;
    debut = 0;
    ecris(MARQUE, null);
  };
  const bat = () => {
    if (document.hidden || !joue()) return leve();
    debut ||= Date.now();
    ecris(MARQUE, { debut, t: Date.now() });
  };
  const vue = () => (document.hidden ? leve() : bat());
  // Des la premiere image : le plantage arrive au lancement.
  bat();
  const id = window.setInterval(bat, BAT_MS);
  document.addEventListener("playing", bat, true);
  document.addEventListener("visibilitychange", vue);
  window.addEventListener("pagehide", leve);
  return () => {
    window.clearInterval(id);
    document.removeEventListener("playing", bat, true);
    document.removeEventListener("visibilitychange", vue);
    window.removeEventListener("pagehide", leve);
    leve();
  };
}

let relais: { c: HTMLCanvasElement; x: CanvasRenderingContext2D } | null = null;
let lue: { v: HTMLVideoElement; src: string; temps: number; a: number } | null = null;

/** Ce qu'il faut dessiner a la place de `s` : le relais pour une video sur Android, `s` sinon. */
export function pixels(s: CanvasImageSource): CanvasImageSource {
  if (!(s instanceof HTMLVideoElement) || !douces()) return s;
  if (!relais) {
    const c = document.createElement("canvas");
    const x = c.getContext("2d");
    if (!x) return s;
    relais = { c, x };
  }
  const { c, x } = relais;
  const a = performance.now();
  const autre = lue?.v !== s || lue.src !== s.currentSrc;
  if (!autre && (lue!.temps === s.currentTime || a - lue!.a < LECTURE_MS)) return c;
  const h = Math.max(1, Math.round((RELAIS_L * s.videoHeight) / s.videoWidth));
  if (c.width !== RELAIS_L || c.height !== h) [c.width, c.height] = [RELAIS_L, h];
  x.drawImage(s, 0, 0, RELAIS_L, h);
  lue = { v: s, src: s.currentSrc, temps: s.currentTime, a };
  return c;
}
