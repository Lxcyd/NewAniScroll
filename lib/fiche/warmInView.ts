/**
 * UNE RANGÉE DE CARTES À L'ÉCRAN (tour 2, 05/12/2026) : vue VIEW_MS, les
 * images du haut des fiches de ses cartes visibles partent (`warmImages` :
 * bannière + couverture, bureau seulement, plafond par page). Sert aux
 * recommandations d'une fiche, le clic le plus probable après la fiche.
 */
import { warmImages } from "@/lib/fiche/store";
import { surLecture } from "@/lib/watch/surLecture";
import { animeIdOf } from "@/lib/fiche/viewport";

const VIEW_MS = 800;
const CARDS = 6;

export function warmImagesInView(row: HTMLElement | null): () => void {
  if (!row || typeof IntersectionObserver === "undefined") return () => {};
  let t: number | null = null;
  const fire = () => {
    t = null;
    if (surLecture()) return;
    const box = row.getBoundingClientRect();
    const ids: number[] = [];
    row.querySelectorAll('a[href*="/anime/"], [data-anime-preview]').forEach((el) => {
      if (ids.length >= CARDS) return;
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.right <= box.left || r.left >= box.right) return;
      const id = animeIdOf(el);
      if (id && !ids.includes(id)) ids.push(id);
    });
    ids.forEach(warmImages);
  };
  const io = new IntersectionObserver(
    ([e]) => {
      if (e?.isIntersecting) {
        if (t == null) t = window.setTimeout(fire, VIEW_MS);
      } else if (t != null) {
        window.clearTimeout(t);
        t = null;
      }
    },
    { threshold: 0.5 },
  );
  io.observe(row);
  return () => {
    io.disconnect();
    if (t != null) window.clearTimeout(t);
  };
}
