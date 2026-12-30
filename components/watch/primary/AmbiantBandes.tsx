import type { MediaPlayerInstance } from "@vidstack/react";
import { useEffect, useRef, type RefObject } from "react";
import { cadreZoom, recaleZoom } from "@/lib/player/zoomPlein";
import { LECTURE_MS, douces, pixels } from "@/lib/player/lumieresDouces";
import { sourceAmbiante, type VueAmbiante } from "./sourceAmbiante";

/**
 * LES BANDES DE LUMIERE DU PLEIN ECRAN COUCHE, AU DOIGT (26/12/2026).
 *
 * A la place des bandes noires : a gauche et a droite, le bord de l'image en miroir,
 * a la meme hauteur et aussi clair. Devant la video, car derriere l'iPhone montrait du
 * noir. Tailles et place : `.as-ambiant-bandes` (styles/mobile.css).
 *
 * SANS RETARD : une copie par image de la video, peinte aussitot. Un glissement d'une
 * couleur a l'autre se voyait comme un retard (Luc).
 * Peindre aussi en avance, a l'heure ou l'image est attendue, doublait le travail :
 * 26 images/s au lieu de 49 sur un processeur ralenti quatre fois.
 *
 * L'IMAGE AUSSI. L'iPhone affiche la video sans attendre la page : une bande peinte
 * apres elle se voyait en retard a chaque changement de scene (Luc). La page peint donc
 * l'image par-dessus la video, et en tire les bandes : tout arrive a l'ecran ensemble.
 * Un telephone qui ne suit pas la perd jusqu'a la sortie, et garde les bandes seules.
 * SANS PAVES : le bord est reduit puis agrandi par etapes de deux, ce qui floute ;
 * l'agrandir d'un coup dessinait des facettes.
 */
const COPIE_L = 64;
const COPIE_H = 36;
/** La part de l'image que chaque bande reflete : 1/16 de sa largeur. Plus large, on y
 *  voyait bouger des choses encore loin du bord, et a l'envers. */
const BORD = COPIE_L / 16;
const SORTIE_L = 16;
const SORTIE_H = 72;
/** Au-dela, en ms par image, on saute une image sur deux, puis deux sur trois. */
const TROP_LONG = 8;
/** L'image peinte s'en va au-dela : ms par image en moyenne, ou part d'images manquees. */
const LOURD = 12;
const MANQUE = 0.2;
/** Secondes de lecture sans rien peindre (AirPlay, signal perdu) : elle montrerait une image figee. */
const FIGEE = 0.5;

const toile = (l: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = l;
  c.height = h;
  const x = c.getContext("2d");
  // « low » suffit d'une etape de deux a l'autre ; « high » coutait trois fois plus.
  if (x) x.imageSmoothingQuality = "low";
  return { c, x, l, h };
};

export default function AmbiantBandes({ playerRef, ecran, image }: { playerRef: RefObject<MediaPlayerInstance> } & VueAmbiante) {
  const boite = useRef<HTMLDivElement>(null);
  const vue = useRef<VueAmbiante>({ ecran, image });
  vue.current = { ecran, image };

  useEffect(() => {
    const b = boite.current;
    const lecteur = playerRef.current?.el as HTMLElement | undefined;
    if (!b || !lecteur) return;
    const plan = b.querySelector<HTMLCanvasElement>(".as-ambiant-image")!;
    const centre = plan.getContext("2d"); // transparente tant que rien n'y est peint, jamais noire
    const sorties = Array.from(b.querySelectorAll<HTMLCanvasElement>(".as-ambiant-bande"), (c) => c.getContext("2d"));
    const copie = toile(COPIE_L, COPIE_H);
    const [grande, moyenne, petite] = [1, 2, 4].map((n) => toile(BORD / n, COPIE_H / n));
    if (!copie.x || !grande.x || !moyenne.x || !petite.x || sorties.some((x) => !x)) return;
    copie.x.imageSmoothingQuality = "medium"; // la seule grande reduction
    recaleZoom(lecteur); // montee sur un ecran deja rempli

    // Android : les bandes seules, jamais l'image entiere a chaque image (lib/player/lumieresDouces).
    let tient = !douces() && !!centre && "requestVideoFrameCallback" in HTMLVideoElement.prototype;
    let montree = false;
    let peinteA = 0; // l'heure de la video sur l'image peinte
    let taille = [0, 0];
    const montre = (oui: boolean) => {
      if (oui !== montree) plan.style.visibility = (montree = oui) ? "visible" : "hidden";
    };
    /** Les pixels de la video, sans depasser ceux de l'ecran. Lit la mise en page : au tour lent. */
    const mesure = (v: HTMLVideoElement) => {
      const l = Math.round(Math.min(v.videoWidth, cadreZoom(lecteur).largeur * devicePixelRatio));
      taille = [l, Math.round((l * v.videoHeight) / v.videoWidth)];
    };

    const peins = (source: CanvasImageSource, video: HTMLVideoElement | null) => {
      if (video) {
        if (!taille[0]) mesure(video);
        if (plan.width !== taille[0] || plan.height !== taille[1]) [plan.width, plan.height] = taille;
        centre!.drawImage(video, 0, 0, plan.width, plan.height);
        peinteA = video.currentTime;
        source = plan; // jamais la video une seconde fois : elle a pu changer d'image
      }
      copie.x!.drawImage(pixels(source), 0, 0, COPIE_L, COPIE_H);
      sorties.forEach((x, droite) => {
        grande.x!.drawImage(copie.c, droite ? COPIE_L - BORD : 0, 0, BORD, COPIE_H, 0, 0, BORD, COPIE_H);
        for (const [de, vers] of [[grande, moyenne], [moyenne, petite], [petite, moyenne], [moyenne, grande]])
          vers.x!.drawImage(de.c, 0, 0, vers.l, vers.h);
        x!.setTransform(-1, 0, 0, 1, SORTIE_L, 0); // le miroir
        x!.drawImage(grande.c, 0, 0, SORTIE_L, SORTIE_H);
      });
      montre(!!video);
      b.style.opacity = "1";
    };

    let peinte = ""; // la source deja a l'ecran
    let temps = -1;
    let aRefaire = true;
    let faite = 0;
    let cout = 0;
    let rang = 0;
    /** Debout ou rempli, pas de bande ; pendant le pincement, elles se rouvrent. */
    const utile = () => !document.hidden && innerWidth >= innerHeight && !b.closest("[data-fill]:not([data-zoome])");
    const lache = () => {
      tient = false;
      montre(false);
      plan.width = plan.height = 0; // rend sa memoire
    };
    const dessine = (nouvelleImage: boolean) => {
      if (nouvelleImage) aRefaire = true;
      if (!utile()) return montre(false);
      const s = sourceAmbiante(lecteur, vue.current);
      if (s?.cle !== "video") montre(false);
      if (!s || (!aRefaire && s.cle === peinte)) return;
      const video = s.cle === "video" ? (s.source as HTMLVideoElement) : null;
      if (video?.seeking) return;
      const image = tient ? video : null;
      if (nouvelleImage && !image && rang++ % Math.min(3, 1 + Math.floor(cout / TROP_LONG))) return;
      const t0 = performance.now();
      if (video && douces() && t0 - faite < LECTURE_MS) return; // le tour lent la reprend
      faite = t0;
      try {
        peins(s.source, image);
      } catch {
        return; // image pas encore decodee : au tour suivant
      }
      cout += (performance.now() - t0 - cout) * 0.1;
      if (image && cout > LOURD) lache();
      peinte = s.cle;
      aRefaire = false;
    };

    /* Le rythme vient de la video. Le tour lent fait le reste : autre lecteur, image
       d'attente, premiere peinture en pause, image sautee juste avant une pause. */
    let suivie: HTMLVideoElement | null = null;
    let rappel = 0;
    let raf = 0;
    let vues = 0; // images affichees par la video, au dernier rappel
    let manque = 0;
    const suis = () => {
      rappel = suivie!.requestVideoFrameCallback((_, { presentedFrames }) => {
        if (montree && vues) manque += ((presentedFrames > vues + 1 ? 1 : 0) - manque) * 0.04;
        vues = presentedFrames;
        if (tient && manque > MANQUE) lache();
        dessine(true);
        suis();
      });
    };
    const chaqueImage = () => {
      raf = requestAnimationFrame(chaqueImage);
      const t = suivie?.currentTime ?? -1;
      if (t === temps) return;
      temps = t;
      dessine(true);
    };
    const tour = () => {
      const v = lecteur.querySelector("video");
      if (v !== suivie) {
        if (rappel) suivie?.cancelVideoFrameCallback(rappel);
        rappel = 0;
        suivie = v;
        vues = 0;
        aRefaire = true;
        if (v && "requestVideoFrameCallback" in v) suis();
        else if (!raf) chaqueImage();
      }
      if (v && tient && v.videoWidth && utile()) mesure(v);
      if (montree && v && !v.paused && !v.seeking && Math.abs(v.currentTime - peinteA) > FIGEE * Math.max(1, v.playbackRate)) montre(false);
      dessine(false);
    };
    tour();
    const id = window.setInterval(tour, 100);
    return () => {
      window.clearInterval(id);
      cancelAnimationFrame(raf);
      if (rappel) suivie?.cancelVideoFrameCallback(rappel);
    };
  }, [playerRef]);

  return (
    <div ref={boite} className="as-ambiant-bandes" aria-hidden>
      <canvas className="as-ambiant-image" />
      <canvas className="as-ambiant-bande" width={SORTIE_L} height={SORTIE_H} />
      <canvas className="as-ambiant-bande" width={SORTIE_L} height={SORTIE_H} />
    </div>
  );
}
