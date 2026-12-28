import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Scene, useEtapes } from "./scene";

/**
 * Un fond d'ecran anime, jamais un extrait d'anime (27/12/2026, Luc : le combat de Frieren divulgachait) :
 * des couleurs qui remplissent toute l'image et ondulent les unes dans les autres, sans rond visible.
 * Chaque pixel prend sa place dans la gamme, moyenne pesee par la distance des taches ; l'image, petite, est lissee par le
 * navigateur. La lumiere est cette meme image, floutee autour, comme dans le lecteur.
 */
const L = 96;
const H = 54;
/** Les couleurs, dans l'ordre ou elles se fondent : entre deux, on traverse celles du milieu. Melanger
    directement turquoise et rouge donnait du gris, un trou dans l'image (27/12/2026, Luc). */
const GAMME = [[255, 150, 20], [255, 80, 40], [255, 45, 110], [236, 40, 214], [120, 50, 255], [0, 110, 255], [0, 226, 214]];
/** Place dans la gamme ; puis la promenade de la couleur : vitesses et departs en x et y. */
const TACHES = [
  [2, 0.62, 0.47, 0.0, 1.2],
  [4, 0.41, 0.66, 2.1, 0.3],
  [5, 0.55, 0.38, 4.0, 2.6],
  [6, 0.36, 0.59, 1.1, 4.4],
  [0, 0.49, 0.71, 3.2, 5.3],
  [3, 0.68, 0.43, 5.2, 3.4],
  [1, 0.44, 0.52, 0.8, 2.0],
];

export default function Ambiance() {
  const { t } = useTranslation();
  const { n, pret, boite } = useEtapes([5000, 3000]);
  const ecran = useRef<HTMLCanvasElement>(null);
  const lumiere = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const e = ecran.current!;
    const c = e.getContext("2d")!;
    const l = lumiere.current!.getContext("2d")!;
    const pixels = c.createImageData(L, H);
    const d = pixels.data.fill(255);
    let id = 0;
    let tour = 0;
    const dessine = (ms: number) => {
      id = requestAnimationFrame(dessine);
      /* Une image sur deux : le mouvement est lent, le telephone se repose. */
      if (tour++ % 2) return;
      const s = ms / 1000;
      const ou = TACHES.map(([c, vx, vy, x, y]) => [c, 0.89 + 0.95 * Math.sin(s * vx + x), 0.5 + 0.55 * Math.sin(s * vy + y)]);
      for (let j = 0, o = 0; j < H; j++) {
        for (let i = 0; i < L; i++, o += 4) {
          const x0 = i / H;
          const y0 = j / H;
          /* L'ondulation : deux vagues croisees plient les couleurs. */
          const x = x0 + 0.16 * Math.sin(y0 * 5 + s * 0.9) + 0.07 * Math.sin(y0 * 11 - s * 1.3);
          const y = y0 + 0.16 * Math.sin(x0 * 4 - s * 0.8) + 0.07 * Math.sin(x0 * 9 + s * 1.1);
          let place = 0, p = 0;
          for (const k of ou) {
            const poids = Math.exp(-14 * ((x - k[1]) ** 2 + (y - k[2]) ** 2)) + 1e-12;
            place += k[0] * poids;
            p += poids;
          }
          place /= p;
          const a = Math.min(GAMME.length - 2, Math.floor(place));
          for (let q = 0; q < 3; q++) d[o + q] = GAMME[a][q] + (GAMME[a + 1][q] - GAMME[a][q]) * (place - a);
        }
      }
      c.putImageData(pixels, 0, 0);
      l.drawImage(e, 0, 0, 32, 18);
    };
    id = requestAnimationFrame(dessine);
    return () => cancelAnimationFrame(id);
  }, []);

  const allume = n === 0;
  return (
    <Scene boite={boite} pret={pret} allume={allume} etiquette={t(allume ? "settings.aide.scene.allume" : "settings.aide.scene.eteint")}>
      <div className="absolute left-[17%] top-1/2 aspect-video w-[66%] -translate-y-1/2">
        <canvas ref={lumiere} data-lumiere="" width={32} height={18} className={`absolute inset-0 h-full w-full scale-[1.12] transition-opacity duration-500 [filter:blur(34px)_saturate(1.4)] ${allume ? "" : "opacity-0"}`} />
        <canvas ref={ecran} data-ecran="" width={L} height={H} className="absolute inset-0 h-full w-full rounded-lg" />
      </div>
    </Scene>
  );
}
