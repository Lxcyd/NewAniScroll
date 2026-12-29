/**
 * Les images du menu Chapitres (Luc, 30/12/2026) : l'image gardee est la premiere du
 * chapitre, jamais une d'avant ; la planche d'AniZone donne la case prise apres son debut.
 *   npx tsx tools/checks/check-chapitres.ts
 */
import { assezVu, choisitImage, vise, type Vue } from "../../lib/watch/imagesChapitres";
import { caseDuChapitre, indexPlanche } from "../../lib/watch/planche";

let ko = 0;
const egal = (a: unknown, b: unknown, quoi: string) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) { ko++; console.error("KO", quoi, ":", a, "au lieu de", b); }
};

/* Des plans fabriques : un dessin par plan, attenue par `force` (fondu). */
const plan = (n: number, force = 1) => Array.from({ length: 576 }, (_, i) => 128 * force + force * 100 * Math.sin(i * (n + 1) * 0.37 + n));
const uni = (g: number) => Array.from({ length: 576 }, () => g);
const suite = (f: (t: number) => number[]): Vue[] => Array.from({ length: 28 }, (_, i) => { const t = 9.6 + i * 0.08; return { t, gris: f(t) }; });
const instant = (v: Vue[], d: number) => { const i = choisitImage(v, d); return i < 0 ? -1 : Math.round(v[i].t * 100) / 100; };

egal(instant(suite((t) => plan(t < 10 ? 1 : 2)), 10), 10, "coupe nette au debut");
egal(instant(suite((t) => plan(t < 10.3 ? 1 : 2)), 10), 10.32, "coupe un peu apres la mesure");
egal(instant(suite((t) => plan(t < 9.8 ? 1 : 2)), 10), 9.84, "coupe un peu avant la mesure");
egal(instant(suite((t) => plan(t < 10 ? 1 : t < 10.9 ? 2 : 3)), 10), 10, "un second plan ensuite : le premier");
egal(instant(suite(() => plan(1)), 10), 10, "aucune coupe : l'image du debut");
egal(instant(suite((t) => (t < 10 ? plan(1) : t < 10.5 ? uni(0) : plan(2))), 10), 10.56, "du noir au debut : l'image suivante");
egal(instant(suite((t) => (t < 10 ? plan(1) : t < 10.5 ? uni(255) : plan(2))), 10), 10.56, "du blanc au debut : l'image suivante");
const fondu = instant(suite((t) => (t < 10 ? plan(1) : plan(2, Math.min(1, (t - 10) / 1)))), 10);
egal(fondu >= 10.7 && fondu <= 11, true, `fondu : l'image une fois visible (${fondu})`);
egal(instant(suite(() => uni(0)), 10), -1, "tout noir : rien");
egal(choisitImage([], 10), -1, "aucune image");

/* S'arreter tot ne change jamais le choix. */
for (const d of [9.7, 9.8, 10, 10.2, 10.4, 10.7, 10.9, 11.2, 99])
  for (const noir of [0, 0.3, 0.8]) {
    const v = suite((t) => (t < d ? plan(1) : t < d + noir ? uni(0) : plan(2)));
    const k = v.findIndex((_, i) => assezVu(v.slice(0, i + 1), 10));
    if (k >= 0) egal(choisitImage(v.slice(0, k + 1), 10), choisitImage(v, 10), `arret anticipe, coupe a ${d}, noir ${noir}`);
  }

/* Ou regarder : morceaux de 6 s. */
const liste = Array.from({ length: 20 }, (_, i) => ({ url: `${i}`, start: i * 6, duration: 6 }));
const ou = (d: number, f: number) => { const o = vise(liste, d, f); return o && [o.m.url, +o.de.toFixed(2), +o.a.toFixed(2), +o.debut.toFixed(2)]; };
egal(ou(0, 90), ["0", 0, 1.8, 0], "tout debut");
egal(ou(38, 90), ["6", 1.6, 3.8, 2], "au milieu d'un morceau");
egal(ou(41, 90), ["7", 0, 1.8, -1], "le morceau suivant commence tout de suite");
egal(vise(liste, 41, 90, 1.8, true)?.m.url, "6", "petite qualite : le morceau meme du chapitre");
egal(ou(41, 42.5), ["6", 4.6, 5.95, 5], "chapitre trop court pour le morceau suivant");
egal(ou(500, 600), null, "hors de la video");

/* La planche : la case i est prise vers 3 i + 2,4 s. */
for (let d = 0; d < 60; d += 0.37) {
  const prise = caseDuChapitre(d, 3) * 3 + 2.4;
  if (prise < d || prise > d + 3.01) egal(prise, d, "case hors du chapitre");
}
const p = { sprite: "https://x/s.webp", interval: 3, width: 180, height: 101 };
const cues = indexPlanche(p, 16, 40, [0, 48.7, 59.9]).split("\n\n").slice(1).map((c) => {
  const [temps, img] = c.trim().split("\n");
  const [x, y] = img.split("xywh=")[1].split(",").map(Number);
  const s = (h: string) => h.split(":").reduce((a, b) => a * 60 + Number(b), 0);
  const [de, a] = temps.split(" --> ").map(s);
  return { de, a, n: (y / 101) * 16 + x / 180 };
});
const a = (t: number) => cues.find((c) => t >= c.de && t < c.a)?.n;
egal([a(0), a(48.2), a(48.7), a(50.9), a(51.1)], [0, 16, 16, 16, 17], "case du chapitre a 48,7 s");
egal([a(57), a(59.8), a(59.9), a(60)], [19, 19, 20, 20], "chapitre en fin de case : la suivante");
egal(cues.every((c, i) => !i || Math.abs(c.de - cues[i - 1].a) < 1e-6), true, "aucun trou ni recouvrement");
egal(cues.every((c) => c.n < 40), true, "jamais hors de la planche");

if (ko) process.exit(1);
console.log("chapitres OK");
