import type { MediaPlayerInstance } from "@vidstack/react";
import { useEffect, useRef, type RefObject } from "react";
import { boucle } from "@/lib/player/boucle";
import { pixels } from "@/lib/player/lumieresDouces";
import { zoomVu } from "@/lib/player/zoomPlein";
import { sourceAmbiante, type VueAmbiante } from "./sourceAmbiante";

/**
 * LE PLAFOND DE LUMIERE (30/12/2026, choisi par Luc parmi 20) : derriere les commandes, les
 * zones claires de l'image baissent d'un cran ; une scene sombre ne change pas. Les icones
 * restent blanches et se lisent sur de la neige.
 *
 * IL NE MONTE PAS (Luc) : pleine force derriere les boutons, puis un fondu qui s'arrete juste
 * au-dessus de la barre de progression. La barre est mesuree, pas l'image : meme hauteur sur
 * un grand ecran.
 *
 * Comment : la bande basse de l'image, copiee dans une toile minuscule et retournee (clair ->
 * gris, sombre -> blanc), est multipliee avec la video (`mix-blend-mode`, globals.css). La video
 * est dessinee, jamais lue : anizone aussi. Ni flou CSS ni `backdrop-filter`. Rien ne tourne
 * quand les commandes sont cachees.
 *
 * Il est a cote de `.vds-controls`, pas dedans : l'opacite d'un parent casserait le melange.
 */
/** Ce qui reste d'un blanc pur, de 0 a 1. Plus haut : plus leger, icones moins nettes. */
const RESTE = 0.53;
/** De combien la suite remonte : a 0,84 tout ce qui est sous 44 % de clarte est intact. */
const PENTE = 0.84;
/** Ce que le fondu depasse au-dessus de la barre, en px. Le dernier tiers ne se voit pas (moins de
 *  15 % de l'effet) : il est la pour qu'on ne devine pas ou ca s'arrete. */
const DESSUS = 58;
/** Et d'ou il part, sous la barre : au milieu des icones, dont le haut garde 95 % de l'effet. */
const FONDU_SOUS = 45;
const DESSUS_PETIT = 34;
const L = 64;
const H = 12;
const COPIE_H = 36;
const COPIE_MS = 100;
const DESSIN_MS = 33;
const GLISSE = 0.25;
const REVEILS = ["play", "seeked"];
/** Le clair deborde sur le sombre : sinon un personnage sombre laisse un halo autour de lui. */
const DEBORD = [-5, -3, 3, 5];

const toile = (l: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = l;
  c.height = h;
  const x = c.getContext("2d");
  if (x) x.imageSmoothingQuality = "medium";
  return { c, x };
};
const gris = (n: number) => `rgb(${Array(3).fill(Math.round(n * 255)).join(" ")})`;

export default function Plafond({
  playerRef,
  ecran = "video",
  image = null,
  aveugle,
}: {
  playerRef: RefObject<MediaPlayerInstance | null>;
  /** Bande-annonce : YouTube ne laisse pas copier son image. Un gris neutre, dans la meme bande. */
  aveugle?: boolean;
} & Partial<VueAmbiante>) {
  const sortie = useRef<HTMLCanvasElement>(null);
  const vue = useRef<VueAmbiante>({ ecran, image });
  vue.current = { ecran, image };

  useEffect(() => {
    const out = sortie.current;
    const lecteur = playerRef.current?.el as HTMLElement | null | undefined;
    if (!out || !lecteur) return;

    let haut = 0; // hauteur de la bande, en px
    const mesure = () => {
      const barre = lecteur.querySelector(".vds-time-slider")?.getBoundingClientRect();
      if (!barre?.width) return;
      const milieu = lecteur.getBoundingClientRect().bottom - (barre.top + barre.height / 2);
      const h = Math.round(milieu + (lecteur.clientHeight < 300 ? DESSUS_PETIT : DESSUS));
      if (h === haut || milieu <= 0) return;
      haut = h;
      out.style.height = `${h}px`;
      out.style.setProperty("--as-plein", `${Math.round(milieu - FONDU_SOUS)}px`);
    };

    const ctx = out.getContext("2d");
    const [entiere, bande, carte, demi, quart] = [toile(L, COPIE_H), toile(L, H), toile(L, H), toile(L / 2, H / 2), toile(L / 4, H / 4)];
    const dessinable = !aveugle && ctx && entiere.x && bande.x && carte.x && demi.x && quart.x;

    /** Ce qui est a l'ecran sous la bande, en multiplicateur. */
    const copie = (s: CanvasImageSource) => {
      const [sl, sh] = s instanceof HTMLVideoElement ? [s.videoWidth, s.videoHeight]
        : s instanceof HTMLImageElement ? [s.naturalWidth, s.naturalHeight]
          : [(s as HTMLCanvasElement).width, (s as HTMLCanvasElement).height];
      const l = lecteur.clientWidth;
      const h = lecteur.clientHeight;
      if (!sl || !sh || !l || !h) return;
      entiere.x!.drawImage(s, 0, 0, L, COPIE_H);
      // L'image entiere dans le lecteur, bandes noires et zoom du plein ecran compris.
      // La vignette, elle, remplit le cadre (`.as-poster`) : la croire entiere mettait des bandes
      // noires sous les boutons, et rien ne baissait avant la lecture (30/12/2026, A Silent Voice).
      const k = s instanceof HTMLImageElement ? Math.max(l / sl, h / sh) : Math.min(l / sl, h / sh) * zoomVu(lecteur);
      const b = bande.x!;
      b.fillStyle = "#000";
      b.fillRect(0, 0, L, H);
      b.drawImage(entiere.c, ((l - sl * k) / 2 / l) * L, (((h - sh * k) / 2 - (h - haut)) / haut) * H, ((sl * k) / l) * L, ((sh * k) / haut) * H);
      const c = carte.x!;
      c.globalCompositeOperation = "copy";
      c.drawImage(bande.c, 0, 0);
      c.globalCompositeOperation = "lighten";
      for (const d of DEBORD) {
        c.drawImage(bande.c, d, 0);
        c.drawImage(bande.c, 0, d / 2);
      }
      const applique = (mode: GlobalCompositeOperation, couleur: string) => {
        c.globalCompositeOperation = mode;
        c.fillStyle = couleur;
        c.fillRect(0, 0, L, H);
      };
      applique("saturation", "#808080"); // en gris
      applique("difference", "#fff"); // retournee
      applique("multiply", gris(PENTE));
      applique("lighter", gris(RESTE)); // borne a 1 : le sombre ne bouge pas
      // Reduite puis agrandie par etapes de deux : c'est le flou.
      demi.x!.drawImage(carte.c, 0, 0, L / 2, H / 2);
      quart.x!.drawImage(demi.c, 0, 0, L / 4, H / 4);
      demi.x!.drawImage(quart.c, 0, 0, L / 2, H / 2);
      c.globalCompositeOperation = "copy";
      c.drawImage(demi.c, 0, 0, L, H);
    };

    let marche: ReturnType<typeof boucle> | null = null;
    let faite = 0;
    let dessin = 0;
    let vues = ""; // ce que montre la derniere copie
    let reste = 0; // dessins encore utiles
    let premier = true;
    const tour = (t: number): boolean => {
      if (document.hidden) return false;
      if (premier || t - faite >= COPIE_MS) {
        faite = t;
        mesure();
        const s = sourceAmbiante(lecteur, vue.current);
        const v = s?.cle === "video" ? (s.source as HTMLVideoElement) : null;
        const cle = s && !v?.seeking ? `${s.cle} ${v?.currentTime} ${haut} ${lecteur.clientWidth}` : "";
        if (s && haut && cle && cle !== vues) {
          try {
            copie(pixels(s.source));
            vues = cle;
            reste = 20;
          } catch {
            /* image pas encore decodee : au tour suivant */
          }
        }
      }
      if (!reste) return false;
      if (!premier && t - dessin < DESSIN_MS) return true;
      dessin = t;
      reste--;
      ctx!.globalAlpha = premier ? 1 : GLISSE;
      ctx!.drawImage(carte.c, 0, 0);
      premier = false;
      return true;
    };

    let fin = 0;
    const suis = () => {
      window.clearTimeout(fin);
      if (lecteur.hasAttribute("data-controls")) {
        mesure();
        if (!marche && dessinable) {
          premier = true;
          vues = "";
          marche = boucle(tour);
        }
        return;
      }
      // Le temps du fondu de sortie.
      fin = window.setTimeout(() => {
        marche?.arrete();
        marche = null;
      }, 300);
    };
    const obs = new MutationObserver(suis);
    obs.observe(lecteur, { attributes: true, attributeFilter: ["data-controls"] });
    const taille = new ResizeObserver(mesure);
    taille.observe(lecteur);
    suis();
    // En pause, la boucle se repose : la lecture et un saut la relancent aussitot.
    const reveille = () => marche?.reveille();
    for (const e of REVEILS) lecteur.addEventListener(e, reveille, true);
    return () => {
      obs.disconnect();
      taille.disconnect();
      window.clearTimeout(fin);
      marche?.arrete();
      for (const e of REVEILS) lecteur.removeEventListener(e, reveille, true);
    };
  }, [playerRef, aveugle]);

  return <canvas ref={sortie} width={L} height={H} className={`as-plafond${aveugle ? " as-plafond-aveugle" : ""}`} aria-hidden />;
}
