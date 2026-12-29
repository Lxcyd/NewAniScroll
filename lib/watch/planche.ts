/** Planche de vignettes fournie par l'hote (anizone) : une image, des cases
 *  de `width`×`height` rangees ligne par ligne, une case toutes `interval` s. */
export type Storyboard = {
  sprite: string;
  interval: number;
  width: number;
  height: number;
};

export const hms = (t: number) => {
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${s.toFixed(3).padStart(6, "0")}`;
};

/* La case i n'est pas prise a son debut mais 2,4 a 2,9 s plus tard : 11 cases comparees a la
   video image par image, sur Black Torch et Frieren (30/12/2026). */
const PRISE_S = 2.4;

/** La premiere case prise apres le debut d'un chapitre : jamais l'image d'avant. */
export const caseDuChapitre = (debut: number, interval: number) =>
  Math.max(0, Math.ceil((debut - PRISE_S) / interval));

/**
 * L'index VTT de la planche. A chaque debut de chapitre la case est coupee en deux : au
 * survol de la barre rien ne change avant lui ; a partir de lui, l'image du chapitre.
 */
export function indexPlanche(p: Storyboard, colonnes: number, cases: number, debuts: number[]): string {
  let out = "WEBVTT\n";
  const cue = (de: number, a: number, i: number) => {
    const n = Math.min(i, cases - 1);
    const x = (n % colonnes) * p.width;
    const y = Math.floor(n / colonnes) * p.height;
    out += `\n${hms(de)} --> ${hms(a)}\n${p.sprite}#xywh=${x},${y},${p.width},${p.height}\n`;
  };
  for (let i = 0; i < cases; i++) {
    let de = i * p.interval, n = i;
    const a = de + p.interval;
    for (const d of debuts) {
      if (d <= 0 || d < i * p.interval || d >= a) continue;
      // Vidstack cherche l'image a l'instant exact du chapitre : un centieme de marge.
      const coupe = Math.max(de, d - 0.01);
      if (coupe > de) cue(de, coupe, n);
      de = coupe;
      n = caseDuChapitre(d, p.interval);
    }
    cue(de, a, n);
  }
  return out;
}
