/**
 * ESSAIS PAR LIEN, `?essai=0..5` (31/12/2026) — PROVISOIRE, a retirer une fois la cause trouvee.
 *
 * La Lenovo Idea Tab Plus d'un ami de Luc tombe entierement (pas la page : la tablette) au
 * lancement d'un episode, lumieres coupees comprises, et rien ne se reproduit ailleurs. Chaque
 * numero rallume UNE piece du lecteur de plus : le premier qui fait tomber la tablette la designe.
 * Sans ce parametre, rien ne change. `?essai=non` revient a la lecture normale.
 */
const CLE = "aniscroll:essai";

/** A partir de quel numero chaque piece tourne. */
const DES = {
  /** Notre lecteur ; en dessous, une balise <video> nue. */
  lecteur: 1,
  /** Les tampons de 100 a 120 Mo (lib/watch/hlsConfig). */
  tampons: 2,
  /** Les coins arrondis, qui decoupent la video (globals.css). */
  decoupe: 3,
  /** Relire les pixels de la video : plafond, premiere image. */
  pixels: 4,
  /** Une seconde video : apercu de la barre, images des chapitres. */
  apercus: 5,
  lumieres: 6,
};

let lu: number | null | undefined;
export function essai(): number | null {
  if (typeof window === "undefined") return null;
  if (lu !== undefined) return lu;
  let v = new URLSearchParams(window.location.search).get("essai");
  try {
    if (v === null) v = sessionStorage.getItem(CLE);
    else if (/^[0-5]$/.test(v)) sessionStorage.setItem(CLE, v);
    else sessionStorage.removeItem(CLE);
  } catch {
    /* stockage refuse : l'adresse suffit pour cette page */
  }
  return (lu = v !== null && /^[0-5]$/.test(v) ? Number(v) : null);
}

export function permis(piece: keyof typeof DES): boolean {
  const n = essai();
  return n === null || n >= DES[piece];
}

/** Tampons d'un petit lecteur, tant que les notres sont hors de l'essai. */
export function tamponsEssai() {
  return permis("tampons")
    ? null
    : { maxBufferLength: 20, maxMaxBufferLength: 20, maxBufferSize: 30_000_000, backBufferLength: 10 };
}
