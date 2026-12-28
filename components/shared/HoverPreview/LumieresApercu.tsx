import { useEffect, useRef, type RefObject } from "react";

import { PLAYING, type Lecteur } from "@/lib/player/lecteurYoutube";

/**
 * LES LUMIERES DE L'APERCU AU DOIGT, QUI SUIVENT LA VIDEO (27/12/2026, Luc : « comme sur PC mais
 * optimise »). Le PC floute une seconde video YouTube ; l'iPhone n'y survivait pas. Ici les couleurs
 * sont preparees a l'avance (tools/trailer-lumieres/), une grille de 8×5 par seconde, et calees sur
 * l'heure du lecteur. Comme AmbiantLeger : une toile minuscule que la puce graphique agrandit, aucun
 * flou CSS. Rien ne se dessine en pause ni page cachee.
 */
const L = 8;
const H = 5;
const TL = 64;
const TH = 40;
const DESSIN_MS = 80;
const SATURE = 1.7;

const toile = (l: number, h: number) => Object.assign(document.createElement("canvas"), { width: l, height: h });

/** Deux octets par case, vers des couleurs plus vives (le `saturate` du PC, fait une fois). */
function decode(b: Uint8Array, n: number) {
  const o = new Uint8ClampedArray(n * L * H * 3);
  for (let i = 0; i < n * L * H; i++) {
    const v = b[i * 2] | (b[i * 2 + 1] << 8);
    const c = [((v >> 11) * 255) / 31, (((v >> 5) & 63) * 255) / 63, ((v & 31) * 255) / 31];
    const gris = c[0] * 0.213 + c[1] * 0.715 + c[2] * 0.072;
    for (let k = 0; k < 3; k++) o[i * 3 + k] = gris + (c[k] - gris) * SATURE;
  }
  return o;
}

export default function LumieresApercu({ ytId, lecteur, surPret }: { ytId: string; lecteur: RefObject<Lecteur>; surPret: (id: string) => void }) {
  const sortie = useRef<HTMLCanvasElement>(null);
  const pretRef = useRef(surPret);
  pretRef.current = surPret;
  useEffect(() => {
    const ctx = sortie.current?.getContext("2d");
    const petite = toile(L, H);
    const cp = petite.getContext("2d");
    if (!ctx || !cp) return;
    const arret = new AbortController();
    let raf = 0;
    void fetch(`/lumieres/${ytId}.bin`, { signal: arret.signal })
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((r) => {
        const n = Math.floor(((r?.byteLength ?? 0) - 2) / (L * H * 2));
        if (!r || n < 1 || arret.signal.aborted) return;
        const pas = new DataView(r).getUint16(0, true);
        const c = decode(new Uint8Array(r, 2), n);
        const im = cp.createImageData(L, H);
        const fondu = ctx.createLinearGradient(0, 0, 0, TH);
        for (const [a, o] of [[0, 0], [0.25, 0.1], [0.5, 0.45], [0.7, 0.85], [1, 0.95]]) fondu.addColorStop(a, `rgba(0,0,0,${o})`);
        ctx.imageSmoothingQuality = "high";
        let dernier = 0;
        let pret = false;
        const tour = (t: number) => {
          raf = requestAnimationFrame(tour);
          const v = lecteur.current;
          if (!v || v.id !== ytId || v.etat !== PLAYING || document.hidden || t - dernier < DESSIN_MS) return;
          dernier = t;
          // Entre deux images, les couleurs glissent de l'une a l'autre.
          const k = Math.min(n - 1, (v.heure() * 1000) / pas);
          const a = Math.floor(k);
          const b = Math.min(n - 1, a + 1);
          const f = k - a;
          for (let i = 0; i < L * H; i++) {
            for (let q = 0; q < 3; q++) im.data[i * 4 + q] = c[(a * L * H + i) * 3 + q] * (1 - f) + c[(b * L * H + i) * 3 + q] * f;
            im.data[i * 4 + 3] = 255;
          }
          cp.putImageData(im, 0, 0);
          ctx.globalCompositeOperation = "copy";
          // Une demi-case de debord : le bord de la toile reste une vraie couleur.
          ctx.drawImage(petite, -TL / L / 2, -TH / H / 2, TL + TL / L, TH + TH / H);
          ctx.globalCompositeOperation = "destination-in";
          ctx.fillStyle = fondu;
          ctx.fillRect(0, 0, TL, TH);
          if (!pret) {
            pret = true;
            pretRef.current(ytId);
          }
        };
        raf = requestAnimationFrame(tour);
      })
      .catch(() => {});
    return () => {
      arret.abort();
      cancelAnimationFrame(raf);
    };
  }, [ytId, lecteur]);
  return <canvas ref={sortie} width={TL} height={TH} className="as-apercu-suivi" />;
}
