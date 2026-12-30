/**
 * Les images du menu Chapitres (Luc, 30/12/2026) : l'image gardee est la premiere du
 * chapitre, jamais une d'avant ; la planche d'AniZone donne la case prise apres son debut.
 *   npx tsx tools/checks/check-chapitres.ts
 */
import { coupeMp4, enteteMuet, heureMp4, heureTs } from "../../lib/watch/coupeMp4";
import { assezVu, cale, choisitImage, vise, viseLeger, type Vue } from "../../lib/watch/imagesChapitres";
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
const bandes = (g: number[]) => g.map((v, i) => (i < 96 || i >= 480 ? 0 : v));
egal(instant(suite(() => bandes(uni(250))), 10), -1, "blanc entre deux bandes noires : rien");
egal(instant(suite((t) => bandes(t < 10.5 ? uni(250) : plan(2))), 10), 10.56, "puis l'image suivante");
const rapide = instant(suite((t) => { const k = Math.min(1, Math.max(0, (t - 10) / 0.7)); return plan(2).map((v) => v * k + 255 * (1 - k)); }), 10);
egal(rapide >= 10.5 && rapide <= 10.8, true, `fondu rapide depuis le blanc : l'image une fois visible (${rapide})`);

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

/* Trop lourd : le debut d'un morceau du chapitre, jamais d'avant ni d'apres. */
const lourds = [0, 8, 16, 24].map((start) => ({ url: "", start, duration: 8 }));
const ouLeger = (d: number, f: number, r = 0) => { const x = viseLeger(lourds, d, f, r); return x && [x.m.start, x.depuis ? Math.round((x.m.start + x.depuis * 8) * 10) / 10 : 0]; };
egal([ouLeger(8, 20), ouLeger(9, 24), ouLeger(9, 32, 1), ouLeger(9, 20, 1)], [[8, 0], [16, 0], [24, 0], null], "image legere : morceau suivant");
egal([ouLeger(26, 32), ouLeger(9, 14)], [[24, 27.8], [8, 10.5]], "aucun morceau ne commence dans le chapitre : dans le sien, apres son debut");

/* Vidmoly : « 20 s » partout, vraies heures lues dans les morceaux (Black Torch 2). */
const vingt = [1300, 1320, 1340].map((start) => ({ url: `m${start}`, start, duration: 20 }));
const reel = cale(vingt, new Map([["m1320", 1324.6]]));
egal(reel.map((m) => [m.start, Math.round(m.duration * 10) / 10]), [[1300, 24.6], [1324.6, 15.4], [1340, 20]], "liste remise a l'heure");
egal([1335, 1322].map((d) => { const x = vise(reel, d, 1400); return x && [x.m.url, Math.round(x.debut * 10) / 10]; }), [["m1320", 10.4], ["m1300", 22]], "chapitre dans le bon morceau, au bon endroit");
const paquet = new Uint8Array(188).fill(255); // une image a 2 s : 180000 = 0x2bf20
paquet.set([0x47, 0x41, 0, 0x10, 0, 0, 1, 0xe0, 0, 0, 0x80, 0x80, 5, 0x21, 0, 0x0b, 0x7e, 0x41]);
egal(heureTs(paquet), 2, "heure d'un morceau ts");
egal(heureTs(new Uint8Array(188)), null, "ts illisible");

/* Un morceau mp4 fabrique (4 images de 10 octets, puis 2 sons), coupe apres 25 octets. */
const u32 = (...n: number[]) => n.flatMap((x) => [(x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255]);
const boite = (t: string, ...c: number[][]) => { const d = c.flat(); return [...u32(d.length + 8), ...[...t].map((x) => x.charCodeAt(0)), ...d]; };
const piste = (id: number, tailles: number[], ou: number) =>
  boite("traf", boite("tfhd", u32(0x20000, id)), boite("trun", u32(0x301, tailles.length, ou), tailles.flatMap((t) => u32(1, t))));
const table = (o: number) => boite("moof", piste(1, [10, 10, 10, 10], o), piste(2, [5, 5], o + 40));
const morceau = [...table(table(0).length + 8), ...boite("mdat", Array(50).fill(7))];
const recu = new Uint8Array(morceau.slice(0, morceau.length - 25));
const court = coupeMp4(recu, 1);
const vue32 = court && new DataView(court.buffer);
const cherche = (b: Uint8Array, t: string) => b.findIndex((_, i) => [...t].every((c, k) => b[i + k] === c.charCodeAt(0)));
egal(court && vue32!.getUint32(cherche(court, "trun") + 8), 2, "deux images entieres recues : deux annoncees");
egal(court && vue32!.getUint32(cherche(court, "mdat") - 4), 33, "contenu a sa taille recue");
egal(court && [cherche(court, "traf") > 0, cherche(court.slice(cherche(court, "traf") + 4), "traf")], [true, -1], "son retire");
egal(coupeMp4(recu, 9), null, "piste absente : on renonce");
egal(heureMp4(new Uint8Array(boite("moof", boite("traf", boite("tfhd", u32(0, 2)), boite("tfdt", u32(0, 5))), boite("traf", boite("tfhd", u32(0, 1)), boite("tfdt", u32(1 << 24, 0, 48000))))), 1), 48000, "heure d'un morceau mp4");
const pisteInit = (id: number, g: string) => boite("trak", boite("tkhd", u32(0, 0, 0, id)), boite("mdia", boite("hdlr", u32(0, 0), [...g].map((c) => c.charCodeAt(0)))));
egal(enteteMuet(new Uint8Array(boite("moov", pisteInit(3, "soun"), pisteInit(4, "vide"))))?.piste, 4, "piste d'image reconnue");

if (ko) process.exit(1);
console.log("chapitres OK");
