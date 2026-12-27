import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Scene, useEtapes } from "./scene";

/**
 * Une image inventee, jamais un extrait d'anime (27/12/2026, Luc : le combat de Frieren divulgachait) :
 * des taches de couleur qui filent et rebondissent. La lumiere est cette meme image, floutee autour,
 * comme dans le lecteur.
 */
const L = 320;
const H = 180;
/** couleur, rayon, depart (x, y), vitesse en px par seconde (x, y) */
const TACHES: [string, number, number, number, number, number][] = [
  ["255,59,92", 88, 40, 40, 74, 52],
  ["38,132,255", 96, 280, 50, -66, 60],
  ["255,176,32", 74, 160, 150, 92, -58],
  ["22,214,140", 78, 60, 150, 58, -80],
  ["168,72,255", 92, 250, 140, -84, -46],
  ["0,212,255", 62, 150, 30, -98, 70],
  ["255,86,214", 66, 200, 90, 80, 88],
  ["255,112,32", 58, 100, 90, -70, -92],
];
/** Aller-retour entre 0 et `max` : le rebond. */
const rebond = (v: number, max: number) => {
  const m = ((v % (2 * max)) + 2 * max) % (2 * max);
  return m > max ? 2 * max - m : m;
};

export default function Ambiance() {
  const { t } = useTranslation();
  const { n, pret, boite } = useEtapes([5000, 3000]);
  const ecran = useRef<HTMLCanvasElement>(null);
  const lumiere = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const e = ecran.current!;
    const c = e.getContext("2d")!;
    const l = lumiere.current!.getContext("2d")!;
    let image = 0;
    let tour = 0;
    const dessine = (ms: number) => {
      const s = ms / 1000;
      c.fillStyle = "#1a1038";
      c.fillRect(0, 0, L, H);
      for (const [rgb, r, x0, y0, vx, vy] of TACHES) {
        const x = rebond(x0 + vx * s, L);
        const y = rebond(y0 + vy * s, H);
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(${rgb},1)`);
        g.addColorStop(0.45, `rgba(${rgb},.85)`);
        g.addColorStop(1, `rgba(${rgb},0)`);
        c.fillStyle = g;
        c.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      /* La copie est floutee par le navigateur : une image sur trois lui suffit. */
      if (tour++ % 3 === 0) l.drawImage(e, 0, 0, 32, 18);
      image = requestAnimationFrame(dessine);
    };
    image = requestAnimationFrame(dessine);
    return () => cancelAnimationFrame(image);
  }, []);

  const allume = n === 0;
  return (
    <Scene boite={boite} pret={pret} allume={allume} etiquette={t(allume ? "settings.aide.scene.allume" : "settings.aide.scene.eteint")}>
      <div className="absolute left-[17%] top-1/2 aspect-video w-[66%] -translate-y-1/2">
        <canvas ref={lumiere} data-lumiere="" width={32} height={18} className={`absolute inset-0 h-full w-full scale-[1.12] transition-opacity duration-500 [filter:blur(34px)_saturate(1.6)] ${allume ? "" : "opacity-0"}`} />
        <canvas ref={ecran} data-ecran="" width={L} height={H} className="absolute inset-0 h-full w-full rounded-lg" />
      </div>
    </Scene>
  );
}
