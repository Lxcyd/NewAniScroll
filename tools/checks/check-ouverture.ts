/**
 * L'ouverture du lecteur : la premiere image, ou la vignette si elle est toute
 * noire, jamais l'une puis l'autre (Luc, 29/12/2026).
 *   npx tsx tools/checks/check-ouverture.ts
 */
import { ecranSuivant, type Ecran, type FaitsOuverture } from "../../lib/watch/ouverture";
import { jugePixels } from "../../lib/watch/premiereImage";

let ko = 0;
const dit = (ok: boolean, quoi: string) => { if (!ok) { ko++; console.error("KO", quoi); } };

/* 1. Toutes les suites de trois etats des faits : le plus long chemin (noir → image → video), et un de plus depuis chaque ecran final. */
const etats: FaitsOuverture[] = [];
for (const prepare of [undefined, null, true, false])
  for (const peinte of [false, true])
    for (const videoAUneImage of [false, true])
      for (const verdict of [undefined, null, true, false])
        etats.push({ prepare, peinte, videoAUneImage, verdict, autoplay: false });
let suites = 0;
const explore = (avant: Ecran, vus: Ecran[], reste: number, noir: boolean) => {
  if (!reste) return void suites++;
  for (const f of etats) {
    const e = ecranSuivant(avant, f);
    const n = noir || f.prepare === false || f.verdict === false;
    const v = [...vus, e];
    const vignette = v.includes("vignette");
    dit(!(vignette && (v.includes("image") || v.includes("video"))), `les deux dans une ouverture : ${v.join(" → ")}`);
    dit(!vignette || n, `vignette sans verdict noir : ${v.join(" → ")}`);
    dit(!(avant !== "noir" && e === "noir"), `retour au noir : ${v.join(" → ")}`);
    if (ko > 10) process.exit(1);
    explore(e, v, reste - 1, n);
  }
};
explore("noir", [], 3, false);

/* 2. Ce qui est noir. */
const image = (fond: number, points: [number, number][] = [], alpha = 255) => {
  const d = new Uint8ClampedArray(64 * 36 * 4);
  for (let i = 0; i < d.length; i += 4) d.set([fond, fond, fond, alpha], i);
  for (const [n, l] of points) d.set([l, l, l, 255], n * 4);
  return jugePixels(d);
};
const cas: [string, string, string][] = [
  ["noir pur", image(0), "noire"],
  ["noir imparfait", image(16), "noire"],
  ["petit titre blanc sur noir", image(0, [[1200, 180], [1201, 160]]), "image"],
  ["plan de nuit", image(9, [[40, 60], [900, 45]]), "image"],
  ["blanc", image(255), "image"],
  ["rien de peint (transparent)", image(0, [], 0), "rien"],
];
for (const [nom, lu, attendu] of cas) dit(lu === attendu, `${nom} : ${lu}, attendu ${attendu}`);

console.log(ko ? `${ko} erreur(s)` : `OK : ${suites} suites de faits, ${cas.length} images`);
process.exit(ko ? 1 : 0);
