/**
 * Le debut d'un morceau fMP4, rendu lisible seul.
 *
 * Sa table (moof) annonce toutes les images du morceau ; Chrome refuse de lire tant qu'il en
 * manque une. On la raccourcit aux images vraiment recues, pour ne pas telecharger 6 a 9 Mo la
 * ou 1 suffit (lib/watch/imagesChapitres.ts, 30/12/2026).
 *
 * Le son est retire : range apres toutes les images, il manque des qu'on coupe, et Chrome
 * attendrait qu'il arrive.
 *
 * Rend null si le format sort de l'ordinaire : l'appelant prend alors le morceau entier.
 */
const nom = (v: DataView, o: number) => String.fromCharCode(v.getUint8(o + 4), v.getUint8(o + 5), v.getUint8(o + 6), v.getUint8(o + 7));

type Boite = { t: string; o: number; n: number };
function boites(v: DataView, de: number, a: number): Boite[] {
  const l: Boite[] = [];
  for (let o = de; o + 8 <= a; ) {
    const n = v.getUint32(o);
    if (n < 8 || o + n > a) break;
    l.push({ t: nom(v, o), o, n });
    o += n;
  }
  return l;
}
const LIBRE = 0x66726565; // "free" : une boite que tout le monde saute

/** L'en-tete sans sa piste de son, le numero de la piste d'image et ses unites par seconde. */
export function enteteMuet(entree: Uint8Array): { init: Uint8Array; piste: number; echelle: number } | null {
  const b = entree.slice(), v = new DataView(b.buffer);
  const moov = boites(v, 0, b.length).find((x) => x.t === "moov");
  if (!moov) return null;
  let piste = 0, echelle = 0;
  for (const trak of boites(v, moov.o + 8, moov.o + moov.n).filter((x) => x.t === "trak")) {
    const dedans = boites(v, trak.o + 8, trak.o + trak.n);
    const tkhd = dedans.find((x) => x.t === "tkhd"), mdia = dedans.find((x) => x.t === "mdia");
    const hdlr = mdia && boites(v, mdia.o + 8, mdia.o + mdia.n).find((x) => x.t === "hdlr");
    if (!tkhd || !hdlr) return null;
    if (v.getUint32(hdlr.o + 16) === 0x76696465 && !piste) { // "vide"
      piste = v.getUint32(tkhd.o + (b[tkhd.o + 8] ? 28 : 20));
      const mdhd = boites(v, mdia.o + 8, mdia.o + mdia.n).find((x) => x.t === "mdhd");
      if (mdhd) echelle = v.getUint32(mdhd.o + (b[mdhd.o + 8] ? 28 : 20));
    } else v.setUint32(trak.o + 4, LIBRE);
  }
  return piste ? { init: b, piste, echelle } : null;
}

export function coupeMp4(entree: Uint8Array, piste: number): Uint8Array | null {
  const b = entree.slice();
  const v = new DataView(b.buffer);
  let moof = -1;
  for (let o = 0; o + 8 <= b.length; ) {
    const n = v.getUint32(o), t = nom(v, o);
    if (n < 8) return null; // taille sur 64 bits, ou inconnue
    if (o + n <= b.length) {
      if (t === "moof") {
        moof = o;
        if (!uneSeulePiste(v, o, piste)) return null;
      }
      if (t === "mdat") moof = -1;
      o += n;
      continue;
    }
    // La boite coupee : seul le contenu (mdat) d'une table deja lue peut servir.
    if (t !== "mdat" || moof < 0) return o ? b.slice(0, moof >= 0 ? moof : o) : null;
    if (!raccourcis(v, moof, b.length)) return null;
    v.setUint32(o, b.length - o);
    return b;
  }
  return b;
}

function uneSeulePiste(v: DataView, moof: number, piste: number): boolean {
  let vu = false;
  for (const traf of boites(v, moof + 8, moof + v.getUint32(moof)).filter((x) => x.t === "traf")) {
    const tfhd = boites(v, traf.o + 8, traf.o + traf.n).find((x) => x.t === "tfhd");
    if (tfhd && v.getUint32(tfhd.o + 12) === piste) vu = true;
    else v.setUint32(traf.o + 4, LIBRE);
  }
  return vu;
}

/** Ne garde de la table que les images dont les octets finissent avant `fin`. */
function raccourcis(v: DataView, moof: number, fin: number): boolean {
  let gardees = 0;
  for (const traf of boites(v, moof + 8, moof + v.getUint32(moof)).filter((x) => x.t === "traf")) {
    const dedans = boites(v, traf.o + 8, traf.o + traf.n);
    const tfhd = dedans.find((x) => x.t === "tfhd");
    if (!tfhd) return false;
    const df = v.getUint32(tfhd.o + 8) & 0xffffff;
    if (df & 1) return false; // adresses absolues
    const parDefaut = df & 0x10 ? v.getUint32(tfhd.o + 16 + (df & 2 ? 4 : 0) + (df & 8 ? 4 : 0)) : 0;
    for (const trun of dedans.filter((x) => x.t === "trun")) {
      const f = v.getUint32(trun.o + 8) & 0xffffff;
      if (!(f & 1) || (!(f & 0x200) && !parDefaut)) return false;
      const total = v.getUint32(trun.o + 12);
      let octet = moof + v.getInt32(trun.o + 16);
      let p = trun.o + 20 + (f & 4 ? 4 : 0);
      const pas = [0x100, 0x200, 0x400, 0x800].filter((x) => f & x).length * 4;
      let k = 0;
      for (; k < total; k++) {
        octet += f & 0x200 ? v.getUint32(p + (f & 0x100 ? 4 : 0)) : parDefaut;
        if (octet > fin) break;
        p += pas;
      }
      const reste = trun.o + trun.n - p;
      if (k < total && reste > 0) {
        if (reste < 8) p -= pas * Math.ceil((8 - reste) / pas), k -= Math.ceil((8 - reste) / pas);
        if (k < 0) return false;
        // La place liberee devient une boite vide.
        v.setUint32(trun.o, p - trun.o);
        v.setUint32(p, trun.o + trun.n - p);
        v.setUint32(p + 4, LIBRE);
      }
      v.setUint32(trun.o + 12, k);
      gardees += k;
    }
  }
  return gardees > 0;
}

/** L'heure de la premiere image d'un morceau mp4, en unites de sa piste. Son debut suffit. */
export function heureMp4(b: Uint8Array, piste: number): number | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const moof = boites(v, 0, b.length).find((x) => x.t === "moof");
  if (!moof) return null;
  for (const traf of boites(v, moof.o + 8, moof.o + moof.n).filter((x) => x.t === "traf")) {
    const dedans = boites(v, traf.o + 8, traf.o + traf.n);
    const tfhd = dedans.find((x) => x.t === "tfhd"), tfdt = dedans.find((x) => x.t === "tfdt");
    if (!tfhd || !tfdt || v.getUint32(tfhd.o + 12) !== piste) continue;
    return b[tfdt.o + 8] ? v.getUint32(tfdt.o + 12) * 2 ** 32 + v.getUint32(tfdt.o + 16) : v.getUint32(tfdt.o + 12);
  }
  return null;
}

/** L'heure de la premiere image d'un morceau MPEG-TS, en secondes. Son debut suffit. */
export function heureTs(b: Uint8Array): number | null {
  for (let o = 0; o + 188 <= b.length && b[o] === 0x47; o += 188) {
    if (!(b[o + 1] & 0x40)) continue;
    const p = o + 4 + (b[o + 3] & 0x20 ? 1 + b[o + 4] : 0);
    if (p + 14 > o + 188 || b[p] || b[p + 1] || b[p + 2] !== 1 || (b[p + 3] & 0xf0) !== 0xe0 || !(b[p + 7] & 0x80)) continue;
    return ((b[p + 9] & 14) * 2 ** 29 + b[p + 10] * 2 ** 22 + (b[p + 11] & 254) * 2 ** 14 + b[p + 12] * 128 + (b[p + 13] >> 1)) / 90000;
  }
  return null;
}
