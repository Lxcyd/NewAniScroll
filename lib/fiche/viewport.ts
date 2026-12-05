/**
 * LES CARTES D'UNE PAGE, OBSERVÉES (04/12/2026, docs/PRECHARGEMENT-PLAN.md §2 et §4).
 *
 * Chaque page qui active le préchargement appelle `watchCards` sur sa zone de
 * cartes. Les pages s'ouvrent une à une (§4) : rien n'est observé ailleurs.
 *
 *  - carte à l'écran depuis VISIBLE_MS : sa fiche (P.VISIBLE, budget de page) ;
 *  - carte à moins d'un écran : sa fiche, après les visibles (P.NEAR) ;
 *  - survol de INTENT_MS, ou appui : fiche + images du haut (`intent`).
 *
 * Les données suffisent pour tout le visible (~6 Ko par titre) ; les images
 * (~0,5 Mo par titre) n'ont lieu qu'à l'intention.
 */
import { P } from "@/lib/fiche/scheduler";
import { intent, loadFiche } from "@/lib/fiche/store";

const VISIBLE_MS = 300;
const INTENT_MS = 80;

type Opts = {
  /** Les cartes, dans la zone. */
  selector: string;
  /** L'id d'anime d'une carte (null : pas une carte de fiche). */
  idOf: (el: Element) => number | null;
  /** Survol et appui ici aussi (défaut). Coupé quand un écouteur du document
      s'en charge déjà (lib/navigation/warmAnimeData). */
  intents?: boolean;
  /** Vrai : la zone est cachée (page figée sous la fiche en pop-up) ; ce qui
      « entre » à l'écran à ce moment n'y est pas vraiment. */
  paused?: () => boolean;
};

export function watchCards(root: Element, { selector, idOf, intents = true, paused }: Opts): () => void {
  if (typeof IntersectionObserver === "undefined") return () => {};
  const timers = new Map<Element, number>();
  const seen = new WeakSet<Element>();

  const visible = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting && !paused?.()) {
          if (timers.has(e.target)) continue;
          timers.set(
            e.target,
            window.setTimeout(() => {
              timers.delete(e.target);
              if (paused?.()) return;
              const id = idOf(e.target);
              if (id) void loadFiche(id, P.VISIBLE, true);
            }, VISIBLE_MS),
          );
        } else {
          const t = timers.get(e.target);
          if (t != null) window.clearTimeout(t);
          timers.delete(e.target);
        }
      }
    },
    { threshold: 0.5 },
  );
  /* À moins d'un écran (au-dessus et au-dessous, ou à côté dans un carrousel). */
  const near = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting || paused?.()) continue;
        const id = idOf(e.target);
        if (id) void loadFiche(id, P.NEAR, true);
        near.unobserve(e.target);
      }
    },
    { rootMargin: "100% 100%" },
  );

  const add = (el: Element) => {
    if (seen.has(el) || !idOf(el)) return;
    seen.add(el);
    visible.observe(el);
    near.observe(el);
  };
  root.querySelectorAll(selector).forEach(add);
  /* Les cartes ajoutées (carrousels, défilement infini) : une passe par image
     au plus, quel que soit le nombre de mutations. */
  let scan = 0;
  const mo = new MutationObserver(() => {
    if (scan) return;
    scan = window.requestAnimationFrame(() => {
      scan = 0;
      root.querySelectorAll(selector).forEach(add);
    });
  });
  mo.observe(root, { childList: true, subtree: true });

  /* L'intention, déléguée sur la zone. */
  let hoverT: number | null = null;
  let hoverEl: Element | null = null;
  const cardOf = (t: EventTarget | null) => (t as Element | null)?.closest?.(selector) ?? null;
  const onOver = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const el = cardOf(e.target);
    if (!el || el === hoverEl) return;
    if (hoverT != null) window.clearTimeout(hoverT);
    hoverEl = el;
    const id = idOf(el);
    if (id) hoverT = window.setTimeout(() => intent(id), INTENT_MS);
  };
  const onOut = (e: PointerEvent) => {
    if (!hoverEl) return;
    const to = e.relatedTarget as Node | null;
    if (to && hoverEl.contains(to)) return;
    if (hoverT != null) window.clearTimeout(hoverT);
    hoverT = null;
    hoverEl = null;
  };
  const onDown = (e: PointerEvent) => {
    const el = cardOf(e.target);
    const id = el ? idOf(el) : null;
    if (id) intent(id);
  };
  if (intents) {
    root.addEventListener("pointerover", onOver as EventListener, { passive: true });
    root.addEventListener("pointerout", onOut as EventListener, { passive: true });
    root.addEventListener("pointerdown", onDown as EventListener, { passive: true });
  }

  return () => {
    visible.disconnect();
    near.disconnect();
    mo.disconnect();
    if (scan) window.cancelAnimationFrame(scan);
    timers.forEach((t) => window.clearTimeout(t));
    if (hoverT != null) window.clearTimeout(hoverT);
    root.removeEventListener("pointerover", onOver as EventListener);
    root.removeEventListener("pointerout", onOut as EventListener);
    root.removeEventListener("pointerdown", onDown as EventListener);
  };
}

/** L'id d'un lien de fiche (`/en|fr/anime/<id>`), ou de `data-anime-preview`. */
export function animeIdOf(el: Element): number | null {
  const a = el.getAttribute("data-anime-preview") ?? el.getAttribute("data-id");
  if (a && /^\d+$/.test(a)) return Number(a);
  const href = el.getAttribute("href") || el.querySelector("a[href]")?.getAttribute("href") || "";
  const m = href.match(/^\/(?:en|fr)\/anime\/(\d+)(?:[/?#]|$)/);
  return m ? Number(m[1]) : null;
}
