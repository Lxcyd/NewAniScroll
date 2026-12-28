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
 * Barre de défilement tenue au doigt (24/12/2026) : rien ne part, la page en
 * traverse des centaines et chacune coûtait une requête en plein geste. Au
 * lâcher, celles qui sont là.
 *
 * Les données suffisent pour tout le visible (~6 Ko par titre) ; les images
 * (~0,5 Mo par titre) n'ont lieu qu'à l'intention.
 */
import { P } from "@/lib/fiche/scheduler";
import { barreTenue, suitBarre } from "@/lib/mobile/barre";
import { intent, loadFiche, warmImages } from "@/lib/fiche/store";

const VISIBLE_MS = 300;
const INTENT_MS = 80;
/** Pointeur arrêté depuis REST_MS : les images des REST_CARDS cartes les plus
    proches partent (tour 2, 05/12/2026). */
const REST_MS = 300;
const REST_CARDS = 4;
/** Carte vue dans un carrousel : ses NEXT_CARDS voisines suivantes aussi. */
const NEXT_CARDS = 2;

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
  /** Les cartes à l'écran en ce moment (pour la règle du pointeur au repos). */
  const onScreen = new Set<Element>();

  const visible = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) onScreen.add(e.target);
        else onScreen.delete(e.target);
        if (e.isIntersecting && !paused?.()) {
          if (timers.has(e.target)) continue;
          timers.set(
            e.target,
            window.setTimeout(() => {
              timers.delete(e.target);
              if (paused?.() || barreTenue()) return;
              const id = idOf(e.target);
              if (id) void loadFiche(id, P.VISIBLE, true);
              nextInRow(e.target);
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
  /* LES SUIVANTES D'UN CARROUSEL (07/12/2026). L'observateur « à moins d'un
     écran » ne voit que l'écran : une carte cachée par le cadre d'un carrousel
     (overflow) n'est jamais « proche », et ne partait qu'une fois visible
     300 ms. Une carte vue précharge donc ses voisines suivantes dans son
     défileur horizontal. */
  const scrollerOf = (el: Element): Element | null => {
    for (let p = el.parentElement; p && p !== root; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if ((ox === "auto" || ox === "scroll") && p.scrollWidth > p.clientWidth + 4) return p;
    }
    return null;
  };
  const nextInRow = (el: Element) => {
    if (paused?.()) return;
    const sc = scrollerOf(el);
    if (!sc) return;
    const cards = Array.from(sc.querySelectorAll(selector));
    const i = cards.indexOf(el);
    if (i < 0) return;
    for (const c of cards.slice(i + 1, i + 1 + NEXT_CARDS)) {
      const id = idOf(c);
      if (id) void loadFiche(id, P.NEAR, true, "vue");
    }
  };

  const croisees = new Set<Element>();
  let laches = 0;
  const lache = suitBarre(() => {
    window.clearTimeout(laches);
    if (barreTenue()) return;
    laches = window.setTimeout(() => {
      if (paused?.()) return;
      const charge = (el: Element, prio: typeof P.VISIBLE | typeof P.NEAR) => {
        const id = el.isConnected ? idOf(el) : null;
        if (id) void loadFiche(id, prio, true);
      };
      onScreen.forEach((el) => charge(el, P.VISIBLE));
      croisees.forEach((el) => charge(el, P.NEAR));
      croisees.forEach((el) => near.unobserve(el));
      croisees.clear();
    }, VISIBLE_MS);
  });

  /* À moins d'un écran (au-dessus et au-dessous). */
  const near = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (barreTenue()) {
          if (e.isIntersecting) croisees.add(e.target);
          else croisees.delete(e.target);
          continue;
        }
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
  /* Le pointeur au repos (souris) : les cartes les plus proches de lui ont
     leurs images prêtes avant même d'être survolées. */
  let restT: number | null = null;
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    if (restT != null) window.clearTimeout(restT);
    const x = e.clientX;
    const y = e.clientY;
    restT = window.setTimeout(() => {
      restT = null;
      if (paused?.() || !onScreen.size) return;
      const near: { d: number; id: number }[] = [];
      onScreen.forEach((el) => {
        const id = idOf(el);
        if (!id || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        near.push({ d: Math.hypot(r.x + r.width / 2 - x, r.y + r.height / 2 - y), id });
      });
      near.sort((a, b) => a.d - b.d);
      const ids = new Set<number>();
      for (const n of near) {
        if (ids.size >= REST_CARDS) break;
        ids.add(n.id);
      }
      ids.forEach(warmImages);
    }, REST_MS);
  };
  root.addEventListener("pointermove", onMove as EventListener, { passive: true });

  if (intents) {
    root.addEventListener("pointerover", onOver as EventListener, { passive: true });
    root.addEventListener("pointerout", onOut as EventListener, { passive: true });
    root.addEventListener("pointerdown", onDown as EventListener, { passive: true });
  }

  return () => {
    lache();
    window.clearTimeout(laches);
    visible.disconnect();
    near.disconnect();
    mo.disconnect();
    if (scan) window.cancelAnimationFrame(scan);
    timers.forEach((t) => window.clearTimeout(t));
    if (hoverT != null) window.clearTimeout(hoverT);
    if (restT != null) window.clearTimeout(restT);
    root.removeEventListener("pointermove", onMove as EventListener);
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
