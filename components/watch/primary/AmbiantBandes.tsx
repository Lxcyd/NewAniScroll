import type { MediaPlayerInstance } from "@vidstack/react";
import { useEffect, useRef, type RefObject } from "react";
import { recaleZoom } from "@/lib/player/zoomPlein";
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
 * Et un peu d'avance : au rythme de la video, on repeint des le rafraichissement ou
 * l'image suivante est attendue ; le vrai signal corrige s'il arrive plus tard.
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
const TROP_LONG = 16;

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
    const sorties = Array.from(b.querySelectorAll("canvas"), (c) => c.getContext("2d"));
    const copie = toile(COPIE_L, COPIE_H);
    const [grande, moyenne, petite] = [1, 2, 4].map((n) => toile(BORD / n, COPIE_H / n));
    if (!copie.x || !grande.x || !moyenne.x || !petite.x || sorties.some((x) => !x)) return;
    copie.x.imageSmoothingQuality = "medium"; // la seule grande reduction
    recaleZoom(lecteur); // montee sur un ecran deja rempli

    const peins = (source: CanvasImageSource) => {
      copie.x!.drawImage(source, 0, 0, COPIE_L, COPIE_H);
      sorties.forEach((x, droite) => {
        grande.x!.drawImage(copie.c, droite ? COPIE_L - BORD : 0, 0, BORD, COPIE_H, 0, 0, BORD, COPIE_H);
        for (const [de, vers] of [[grande, moyenne], [moyenne, petite], [petite, moyenne], [moyenne, grande]])
          vers.x!.drawImage(de.c, 0, 0, vers.l, vers.h);
        x!.setTransform(-1, 0, 0, 1, SORTIE_L, 0); // le miroir
        x!.drawImage(grande.c, 0, 0, SORTIE_L, SORTIE_H);
      });
      b.style.opacity = "1";
    };

    let peinte = ""; // la source deja a l'ecran
    let temps = -1;
    let aRefaire = true;
    let cout = 0;
    let rang = 0;
    /** Debout ou rempli, pas de bande ; pendant le pincement, elles se rouvrent. */
    const utile = () => !document.hidden && innerWidth >= innerHeight && !b.closest("[data-fill]:not([data-zoome])");
    const dessine = (nouvelleImage: boolean) => {
      if (nouvelleImage) aRefaire = true;
      if (!utile()) return;
      const s = sourceAmbiante(lecteur, vue.current);
      if (!s || (!aRefaire && s.cle === peinte)) return;
      const video = s.cle === "video" ? (s.source as HTMLVideoElement) : null;
      if (video?.seeking) return;
      if (nouvelleImage && rang++ % Math.min(3, 1 + Math.floor(cout / TROP_LONG))) return;
      const t0 = performance.now();
      try {
        peins(s.source);
      } catch {
        return; // image pas encore decodee : au tour suivant
      }
      cout += (performance.now() - t0 - cout) * 0.1;
      peinte = s.cle;
      aRefaire = false;
    };

    /* Le rythme vient de la video. Le tour lent fait le reste : autre lecteur, image
       d'attente, premiere peinture en pause, image sautee juste avant une pause. */
    let suivie: HTMLVideoElement | null = null;
    let rappel = 0;
    let raf = 0;
    let attendue = Infinity; // l'heure de la prochaine image
    let periode = 0;
    let vue0 = { media: 0, rang: 0 };
    let guet = 0;
    const guette = (t: number) => {
      guet = 0;
      if (!suivie || suivie.paused || cout > TROP_LONG / 2) return;
      if (t < attendue - 4) return void (guet = requestAnimationFrame(guette));
      attendue = Infinity;
      aRefaire = true;
      dessine(false);
    };
    const suis = () => {
      rappel = suivie!.requestVideoFrameCallback((_, m) => {
        dessine(true);
        const p = ((m.mediaTime - vue0.media) * 1000) / (suivie?.playbackRate || 1) / Math.max(1, m.presentedFrames - vue0.rang);
        if (p > 8 && p < 100) periode = p; // sinon : un saut, une pause
        vue0 = { media: m.mediaTime, rang: m.presentedFrames };
        attendue = periode ? m.expectedDisplayTime + periode : Infinity;
        guet ||= requestAnimationFrame(guette);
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
        aRefaire = true;
        if (v && "requestVideoFrameCallback" in v) suis();
        else if (!raf) chaqueImage();
      }
      dessine(false);
    };
    tour();
    const id = window.setInterval(tour, 100);
    return () => {
      window.clearInterval(id);
      cancelAnimationFrame(raf);
      cancelAnimationFrame(guet);
      if (rappel) suivie?.cancelVideoFrameCallback(rappel);
    };
  }, [playerRef]);

  return (
    <div ref={boite} className="as-ambiant-bandes" aria-hidden>
      <canvas width={SORTIE_L} height={SORTIE_H} />
      <canvas width={SORTIE_L} height={SORTIE_H} />
    </div>
  );
}
