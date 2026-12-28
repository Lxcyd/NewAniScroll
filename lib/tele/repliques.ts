import { BASE_TELE } from "./adresse";
import type { Piste } from "./etat";

/**
 * Les sous-titres de la petite tele du site. Meme lecture que la page tele
 * (`lisVtt`, worker-tele/public/tele.js), qui reste a part : elle est en ES5, sans construction.
 */
export type Replique = { a: number; b: number; t: string; haut: boolean };

const secondes = (h: string) => h.replace(",", ".").split(":").reduce((n, x) => n * 60 + parseFloat(x), 0);

export function lisVtt(texte: string): Replique[] {
  const vues = new Set<string>();
  const out: Replique[] = [];
  const lit = document.createElement("textarea"); // seulement pour lire &amp; &nbsp;…
  for (const bloc of texte.replace(/\r/g, "").split(/\n\n+/)) {
    const lignes = bloc.split("\n");
    const k = lignes.findIndex((l) => l.includes("-->"));
    const m = k >= 0 && /([\d:.,]+)\s*-->\s*([\d:.,]+)(.*)/.exec(lignes[k]);
    if (!m) continue;
    lit.innerHTML = lignes.slice(k + 1).join("\n").replace(/<[^>]*>/g, "").replace(/\{\\[^}]*\}/g, "").trim();
    const cle = m[1] + m[2] + lit.value;
    if (!lit.value.trim() || vues.has(cle)) continue;
    vues.add(cle);
    const ligne = /line:(-?\d+(?:\.\d+)?)%/.exec(m[3]);
    out.push({ a: secondes(m[1]), b: secondes(m[2]), t: lit.value, haut: !!ligne && parseFloat(ligne[1]) < 40 });
  }
  return out;
}

export async function chargeRepliques(p: Piste, signal: AbortSignal): Promise<Replique[]> {
  // Un .ass (anizone) passe par notre Worker, qui n'en garde que le texte.
  const r = await fetch(p.ass ? `${BASE_TELE}/st.vtt?p=0&u=${encodeURIComponent(p.src)}` : p.src, { signal });
  return r.ok ? lisVtt(await r.text()) : [];
}
