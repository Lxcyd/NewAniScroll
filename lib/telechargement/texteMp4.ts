/**
 * La piste de sous-titres d'un MP4, au format texte standard (tx3g, « mov_text »).
 *
 * Mediabunny n'ecrit que du WebVTT dans un MP4 : ffmpeg et mpv ne le lisent pas (essai du
 * 31/12/2026). On ajoute donc la piste nous-memes, a la fin du fichier : les textes, puis le
 * sommaire (moov) complete. L'image et le son ne bougent pas.
 */
export type Replique = { de: number; a: number; texte: string };

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", nbsp: " ", quot: '"', "#39": "'", lrm: "", rlm: "" };

/** Les repliques d'un .vtt ou d'un .srt ; vide si le fichier n'en est pas un (page d'erreur). */
export function lisRepliques(brut: string): Replique[] {
  const heure = (h: string) => h.replace(",", ".").split(":").reduce((s, x) => s * 60 + Number(x), 0);
  const out: Replique[] = [];
  for (const bloc of brut.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/)) {
    const l = bloc.split("\n");
    const i = l.findIndex((x) => /^\s*[\d:.,]+\s+-->\s+[\d:.,]+/.test(x));
    if (i < 0) continue;
    const [, de, a] = /^\s*([\d:.,]+)\s+-->\s+([\d:.,]+)/.exec(l[i])!;
    const texte = l.slice(i + 1).join("\n").replace(/<[^>]*>/g, "").replace(/\{\\[^}]*\}/g, "")
      .replace(/&(#?\w+);/g, (m, n) => ENTITES[n] ?? m).trim();
    const r = { de: heure(de), a: heure(a), texte };
    if (texte && r.a > r.de) out.push(r);
  }
  return out.sort((x, y) => x.de - y.de);
}

/** Un seul texte a la fois dans cette piste : les repliques qui se chevauchent se rejoignent. */
function lignes(repliques: Replique[], decalage: number, fin: number): { ms: number; texte: string }[] {
  const l = repliques.map((r) => ({ ...r, de: Math.round((r.de + decalage) * 1000), a: Math.round(Math.min(r.a + decalage, fin) * 1000) }))
    .map((r) => ({ ...r, de: Math.max(0, r.de) })).filter((r) => r.a > r.de);
  const bornes = [...new Set([0, ...l.flatMap((r) => [r.de, r.a])])].sort((x, y) => x - y);
  const out: { ms: number; texte: string }[] = [];
  let premiere = 0;
  for (let i = 0; i + 1 < bornes.length; i++) {
    const [de, a] = [bornes[i], bornes[i + 1]];
    while (premiere < l.length && l[premiere].a <= de) premiere++;
    const la: string[] = [];
    for (let k = premiere; k < l.length && l[k].de < a; k++) if (l[k].a > de && !la.includes(l[k].texte)) la.push(l[k].texte);
    const texte = la.join("\n"), avant = out[out.length - 1];
    if (avant?.texte === texte) avant.ms += a - de;
    else out.push({ ms: a - de, texte });
  }
  return out;
}

const u16 = (n: number) => [(n >> 8) & 255, n & 255];
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u64 = (n: number) => [...u32(Math.floor(n / 2 ** 32)), ...u32(n >>> 0)];
const nom = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const boite = (t: string, ...c: number[][]) => { const d = c.flat(); return [...u32(d.length + 8), ...nom(t), ...d]; };
const zeros = (n: number) => new Array<number>(n).fill(0);
const MATRICE = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);

/**
 * Ce qui remplace la fin du fichier a partir de `place` (la ou commence le moov d'origine).
 * Rend null si le sommaire n'a pas la forme attendue : le film reste alors sans sous-titres.
 */
export function finAvecTexte(moov: Uint8Array, place: number, repliques: Replique[],
  o: { decalage: number; langue: string; titre: string; largeur: number; hauteur: number }): Uint8Array | null {
  const v = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
  const t = (p: number) => String.fromCharCode(...moov.subarray(p + 4, p + 8));
  if (t(0) !== "moov" || v.getUint32(0) !== moov.length) return null;
  let mvhd = 0;
  for (let p = 8; p + 8 <= moov.length; ) {
    const n = v.getUint32(p);
    if (n < 8) return null;
    if (t(p) === "mvhd") mvhd = p;
    p += n;
  }
  if (!mvhd) return null;
  const large = moov[mvhd + 8] === 1;
  const echelle = v.getUint32(mvhd + (large ? 28 : 20));
  const dureeFilm = large ? Number(v.getBigUint64(mvhd + 32)) : v.getUint32(mvhd + 24);
  const l = lignes(repliques, o.decalage, dureeFilm / echelle);
  if (!l.length) return null;

  const enc = new TextEncoder();
  const morceaux = l.map((x) => { const b = enc.encode(x.texte).slice(0, 65535); return [...u16(b.length), ...b]; });
  const mdat = boite("mdat", ...morceaux);
  const total = l.reduce((s, x) => s + x.ms, 0);
  const piste = v.getUint32(mvhd + v.getUint32(mvhd) - 4); // next_track_ID
  const dureePiste = Math.round((total / 1000) * echelle);
  const [L, H] = [o.largeur, Math.round(o.hauteur * 0.15)];
  const matrice = MATRICE.slice();
  matrice.splice(7 * 4, 4, ...u32((o.hauteur - H) * 65536)); // en bas de l'image
  const code = [...o.langue].reduce((s, c) => (s << 5) | (c.charCodeAt(0) - 0x60), 0);

  const trak = boite("trak",
    boite("tkhd", [1, 0, 0, 3], zeros(16), u32(piste), zeros(4), u64(dureePiste), zeros(8), u16(0), u16(2), u16(0), u16(0), matrice, u32(L * 65536), u32(H * 65536)),
    boite("mdia",
      boite("mdhd", zeros(12), u32(1000), u32(total), u16(code), u16(0)),
      boite("hdlr", zeros(8), nom("sbtl"), zeros(12), Array.from(enc.encode(o.titre)), [0]),
      boite("minf",
        boite("nmhd", zeros(4)),
        boite("dinf", boite("dref", zeros(4), u32(1), boite("url ", [0, 0, 0, 1]))),
        boite("stbl",
          boite("stsd", zeros(4), u32(1), boite("tx3g", zeros(6), u16(1),
            zeros(4), [1, 255], zeros(4), // en bas, au centre, fond transparent
            u16(0), u16(0), u16(H), u16(L),
            u16(0), u16(0), u16(1), [0, Math.max(12, Math.min(255, Math.round(o.hauteur * 0.05)))], [255, 255, 255, 255],
            boite("ftab", u16(1), u16(1), [5], nom("Arial")))),
          boite("stts", zeros(4), u32(l.length), l.flatMap((x) => [...u32(1), ...u32(x.ms)])),
          boite("stsc", zeros(4), u32(1), u32(1), u32(l.length), u32(1)),
          boite("stsz", zeros(8), u32(l.length), morceaux.flatMap((m) => u32(m.length))),
          boite("co64", zeros(4), u32(1), u64(place + 8))))));

  const fin = new Uint8Array(mdat.length + moov.length + trak.length);
  fin.set(mdat, 0);
  fin.set(moov, mdat.length);
  fin.set(trak, mdat.length + moov.length);
  const w = new DataView(fin.buffer);
  w.setUint32(mdat.length, moov.length + trak.length);
  w.setUint32(mdat.length + mvhd + v.getUint32(mvhd) - 4, piste + 1);
  return fin;
}
