import type { MediaPlayerInstance } from "@vidstack/react";
import { useEffect, useRef, type RefObject } from "react";
import { boucle } from "@/lib/player/boucle";
import { pixels } from "@/lib/player/lumieresDouces";
import { sourceAmbiante } from "./sourceAmbiante";

/**
 * LES LUMIERES D'AMBIANCE AU DOIGT (23/12/2026).
 *
 * Le moteur du PC (ambilightEngine) reduit a 15 images/s restait lourd sur un
 * telephone, et son repli 2D recalculait un flou plein ecran a chaque image.
 * Ici : la video est copiee dans une image de 16×9 pixels, dessinee avec un
 * bord fondu dans une toile de 80×64, que la puce graphique agrandit. C'est
 * l'agrandissement qui fait le flou : rien n'est recalcule.
 *
 * Les couleurs glissent de l'une a l'autre entre deux copies. Rien ne tourne en
 * pause, hors de l'ecran ou onglet cache. Les tailles sont en CSS : une rotation
 * n'a rien a remesurer.
 *
 * En plein ecran, c'est AmbiantBandes.
 */
const VL = 16;
const VH = 9;
const TL = 80;
const TH = 64;
/** Ce que la lumiere depasse du lecteur, de chaque cote (part de sa taille). */
const COTE = 0.3;
const HAUT = 0.75;
const COPIE_MS = 100;
const DESSIN_MS = 33;
const GLISSE = 0.16;

const toile = (l: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = l;
  c.height = h;
  return c;
};

export default function AmbiantLeger({
  playerRef,
  ecran,
  image,
  blur,
  eteint,
}: {
  /** On vient de les couper : elles s'effacent avant d'etre retirees. */
  eteint?: boolean;
  playerRef: RefObject<MediaPlayerInstance>;
  ecran: "noir" | "image" | "vignette" | "video";
  image: { canvas: HTMLCanvasElement } | null;
  /** 5-100, le reglage « flou » : plus il est haut, plus la lumiere s'etale. */
  blur: number;
}) {
  const sortie = useRef<HTMLCanvasElement>(null);
  const vue = useRef({ ecran, image, blur });
  vue.current = { ecran, image, blur };

  useEffect(() => {
    const out = sortie.current;
    const ctx = out?.getContext("2d");
    const cible = toile(VL, VH);
    const courant = toile(VL, VH);
    const masque = toile(TL, TH);
    const cc = cible.getContext("2d");
    const co = courant.getContext("2d");
    const cm = masque.getContext("2d");
    if (!out || !ctx || !cc || !co || !cm) return;
    ctx.imageSmoothingQuality = "high";

    let flouPose = -1;
    /** Le bord fondu, dessine une fois par reglage : une ellipse douce. */
    const poseMasque = () => {
      const f = vue.current.blur;
      if (f === flouPose) return;
      flouPose = f;
      cm.setTransform(1, 0, 0, 1, 0, 0);
      cm.clearRect(0, 0, TL, TH);
      cm.setTransform(TL / 2, 0, 0, TH / 2, TL / 2, TH / 2);
      const g = cm.createRadialGradient(0, 0, 0.3, 0, 0, 1);
      const coeur = 0.62 - Math.min(100, Math.max(5, f)) / 400;
      g.addColorStop(0, "rgba(0,0,0,0.95)");
      g.addColorStop(coeur, "rgba(0,0,0,0.75)");
      g.addColorStop((coeur + 1) / 2, "rgba(0,0,0,0.28)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      cm.fillStyle = g;
      cm.fillRect(-1, -1, 2, 2);
    };

    let visible = true;
    let copie = 0;
    let dessin = 0;
    let temps = -1;
    let source = "";
    let reste = 0; // dessins encore utiles apres la derniere copie
    let premier = true;
    const lecteur = playerRef.current?.el as HTMLElement | undefined;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.01 });
    if (lecteur) io.observe(lecteur);
    /** La source a copier, ou rien si elle n'a pas change. */
    const prends = (): CanvasImageSource | null => {
      const x = sourceAmbiante(playerRef.current?.el as HTMLElement | undefined, vue.current);
      if (!x) return null;
      if (x.cle === "video") {
        const video = x.source as HTMLVideoElement;
        // Pendant un saut, l'heure est deja la nouvelle mais l'image encore l'ancienne.
        if (video.seeking || video.currentTime === temps) return null;
        temps = video.currentTime;
      } else {
        if (x.cle === source) return null;
        temps = -1;
      }
      source = x.cle;
      return x.source;
    };

    const tour = (t: number): boolean => {
      if (document.hidden || !visible) return false;
      if (t - copie >= COPIE_MS) {
        copie = t;
        const s = prends();
        if (s) {
          try {
            cc.drawImage(pixels(s), 0, 0, VL, VH);
            reste = 30;
          } catch {
            /* image pas encore decodee : au tour suivant */
          }
        }
      }
      if (vue.current.blur !== flouPose) reste = Math.max(reste, 1);
      if (!reste) return false;
      if (t - dessin < DESSIN_MS) return true;
      dessin = t;
      reste--;
      co.globalAlpha = premier ? 1 : GLISSE;
      co.drawImage(cible, 0, 0);
      poseMasque();
      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(courant, 0, 0, TL, TH);
      ctx.globalCompositeOperation = "destination-in";
      ctx.drawImage(masque, 0, 0);
      if (premier) {
        premier = false;
        out.style.opacity = "1";
      }
      return true;
    };
    const marche = boucle(tour);
    // En pause, la boucle se repose : la lecture et un saut la relancent aussitot.
    for (const e of ["play", "seeked"]) lecteur?.addEventListener(e, marche.reveille, true);
    return () => {
      marche.arrete();
      for (const e of ["play", "seeked"]) lecteur?.removeEventListener(e, marche.reveille, true);
      io.disconnect();
    };
  }, [playerRef]);

  return (
    <canvas
      ref={sortie}
      width={TL}
      height={TH}
      aria-hidden
      data-eteint={eteint || undefined}
      className="as-ambiant-leger pointer-events-none absolute"
      style={{
        zIndex: -1,
        left: `${-COTE * 100}%`,
        top: `${-HAUT * 100}%`,
        width: `${100 + COTE * 200}%`,
        height: `${100 + HAUT * 200}%`,
        maxWidth: "none",
        opacity: 0,
        transition: "opacity 0.4s ease-out",
        willChange: "transform",
      }}
    />
  );
}
