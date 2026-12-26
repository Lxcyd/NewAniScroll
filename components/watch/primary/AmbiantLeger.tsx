import type { MediaPlayerInstance } from "@vidstack/react";
import { useEffect, useRef, type RefObject } from "react";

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
 * EN PLEIN ECRAN COUCHE (`plein`) la toile passe DEVANT la video, evidee a la place
 * de l'image (`.as-ambiant-plein`, styles/mobile.css) : il ne reste que les deux
 * bandes. Derriere, elle restait noire sur l'iPhone (26/12/2026). Chaque bande est
 * le bord de l'image EN MIROIR, a la meme hauteur et aussi claire : etirer l'image
 * entiere collait contre elle un morceau de son interieur. Debout, ou quand la video
 * remplit l'ecran (`data-fill`), pas de bande laterale : rien ne tourne.
 */
const VL = 16;
const VH = 9;
/** En plein ecran, une copie plus fine, dont `BORD` colonnes font chaque bande. */
const PL = 32;
const PH = 18;
const BORD = 4;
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
  plein = false,
}: {
  playerRef: RefObject<MediaPlayerInstance>;
  ecran: "noir" | "image" | "vignette" | "video";
  image: { canvas: HTMLCanvasElement } | null;
  /** 5-100, le reglage « flou » : plus il est haut, plus la lumiere s'etale. */
  blur: number;
  /** Dans le lecteur en plein ecran, au lieu de derriere lui. */
  plein?: boolean;
}) {
  const sortie = useRef<HTMLCanvasElement>(null);
  const vue = useRef({ ecran, image, blur });
  vue.current = { ecran, image, blur };

  useEffect(() => {
    const out = sortie.current;
    const ctx = out?.getContext("2d");
    const [vl, vh] = plein ? [PL, PH] : [VL, VH];
    const cible = toile(vl, vh);
    const courant = toile(vl, vh);
    const masque = toile(TL, TH);
    const cc = cible.getContext("2d");
    const co = courant.getContext("2d");
    const cm = masque.getContext("2d");
    if (!out || !ctx || !cc || !co || !cm) return;
    ctx.imageSmoothingQuality = "high";
    if (plein) cc.imageSmoothingQuality = "high";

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

    /** Forme de l'ecran et de l'image : a elles deux, la largeur des bandes. */
    let formeEcran = 0;
    let formeImage = 16 / 9;
    const dessineBandes = () => {
      const bande = formeEcran ? Math.max(0, (1 - formeImage / formeEcran) / 2) * TL : 0;
      ctx.globalCompositeOperation = "source-over";
      // Sous l'image, la couleur du bord : la jointure n'a rien d'autre a melanger.
      ctx.drawImage(courant, 0, 0, 1, vh, 0, 0, TL / 2, TH);
      ctx.drawImage(courant, vl - 1, 0, 1, vh, TL / 2, 0, TL / 2, TH);
      if (!bande) return;
      ctx.setTransform(-1, 0, 0, 1, bande, 0);
      ctx.drawImage(courant, 0, 0, BORD, vh, 0, 0, bande, TH);
      ctx.setTransform(-1, 0, 0, 1, TL, 0);
      ctx.drawImage(courant, vl - BORD, 0, BORD, vh, 0, 0, bande, TH);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };

    let visible = true;
    let raf = 0;
    let copie = 0;
    let dessin = 0;
    let temps = -1;
    let source = "";
    let reste = 0; // dessins encore utiles apres la derniere copie
    let premier = true;
    const lecteur = playerRef.current?.el as HTMLElement | undefined;
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.01 });
    if (lecteur) io.observe(lecteur);
    const ro = new ResizeObserver(([e]) => {
      formeEcran = e.contentRect.height ? e.contentRect.width / e.contentRect.height : 0;
      reste = Math.max(reste, 1);
    });
    if (plein) ro.observe(out);

    /** Ce qui est A L'ECRAN, comme le moteur du PC (LiveAmbient). */
    const prends = (): CanvasImageSource | null => {
      const v = vue.current;
      const el = playerRef.current?.el as HTMLElement | undefined;
      const neuf = (cle: string, s: CanvasImageSource) => {
        if (cle === source) return null;
        source = cle;
        temps = -1;
        return s;
      };
      if (v.ecran === "image" && v.image) return neuf("image", v.image.canvas);
      const video = el?.querySelector("video");
      const prete = !!video && video.readyState >= 2 && video.videoWidth > 0;
      if (prete && (v.ecran === "video" || !video!.paused || video!.played.length > 0)) {
        // Pendant un saut, l'heure est deja la nouvelle mais l'image encore l'ancienne.
        if (video!.seeking || video!.currentTime === temps) return null;
        temps = video!.currentTime;
        source = "video";
        return video!;
      }
      if (v.ecran !== "vignette") return null;
      const img = el?.querySelector<HTMLImageElement>("img.as-poster");
      return img?.complete && img.naturalWidth ? neuf(img.currentSrc, img) : null;
    };

    const tour = (t: number) => {
      raf = requestAnimationFrame(tour);
      if (document.hidden || !visible) return;
      // Rempli, sauf pendant le pincement : les bandes se rouvrent sous les doigts.
      if (plein && (innerWidth < innerHeight || out.closest("[data-fill]:not([data-zoome])"))) return;
      if (t - copie >= COPIE_MS) {
        copie = t;
        const s = prends();
        if (s) {
          try {
            cc.drawImage(s, 0, 0, vl, vh);
            if (s instanceof HTMLVideoElement) formeImage = s.videoWidth / s.videoHeight;
            else if (s instanceof HTMLCanvasElement) formeImage = s.width / s.height;
            reste = 30;
          } catch {
            /* image pas encore decodee : au tour suivant */
          }
        }
      }
      if (!plein && vue.current.blur !== flouPose) reste = Math.max(reste, 1);
      if (!reste || t - dessin < DESSIN_MS) return;
      dessin = t;
      reste--;
      co.globalAlpha = premier ? 1 : GLISSE;
      co.drawImage(cible, 0, 0);
      if (plein) dessineBandes();
      else {
        poseMasque();
        ctx.globalCompositeOperation = "copy";
        ctx.drawImage(courant, 0, 0, TL, TH);
        ctx.globalCompositeOperation = "destination-in";
        ctx.drawImage(masque, 0, 0);
      }
      if (premier) {
        premier = false;
        out.style.opacity = "1";
      }
    };
    raf = requestAnimationFrame(tour);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
    };
  }, [playerRef, plein]);

  return (
    <canvas
      ref={sortie}
      width={TL}
      height={TH}
      aria-hidden
      className={`as-ambiant-leger pointer-events-none absolute${plein ? " as-ambiant-plein" : ""}`}
      style={{
        zIndex: plein ? 1 : -1,
        left: plein ? 0 : `${-COTE * 100}%`,
        top: plein ? 0 : `${-HAUT * 100}%`,
        width: plein ? "100%" : `${100 + COTE * 200}%`,
        height: plein ? "100%" : `${100 + HAUT * 200}%`,
        maxWidth: "none",
        opacity: 0,
        transition: "opacity 0.4s ease-out",
        willChange: "transform",
      }}
    />
  );
}
