import { isTouchUI } from "@/lib/mobile/useTouchUI";
import { toutes } from "./boite";
import { ouvrePanneau } from "./panneau";

/** Ouvre le panneau des notifications de la barre du bas (BarreOnglets), d'ou que l'on soit. */
export const CLOCHE_EVENT = "aniscroll:cloche";
let demandee = false;
export const ouvreCloche = () => {
  demandee = true;
  window.dispatchEvent(new Event(CLOCHE_EVENT));
};
/** Demandee avant que la barre soit la (l'app s'ouvre par une alerte) : une fois, pas deux. */
export const clocheDemandee = () => {
  const d = demandee;
  demandee = false;
  return d;
};

/* ── L'appui sur une alerte : la cloche, sur cette carte ── */
export const VISE_EVENT = "aniscroll:cloche:vise";
let visee: { cle: string; t: number } | null = null;
/** Deux chemins peuvent dire le meme appui (message, adresse, note du service worker). */
let dernier = { cle: "", t: 0 };
export function ouvreSur(cle: string) {
  if (dernier.cle === cle && Date.now() - dernier.t < 6000) return;
  dernier = { cle, t: Date.now() };
  visee = { ...dernier };
  if (isTouchUI()) ouvreCloche();
  else ouvrePanneau("notifs");
  window.dispatchEvent(new Event(VISE_EVENT));
}
/** La carte demandee, une fois. */
export const prendsVisee = (): string | null => {
  const v = visee;
  visee = null;
  return v && Date.now() - v.t < 30_000 ? v.cle : null;
};

/** La carte de cette cle, ou celle qui l'a remplacee (un anime n'a qu'une carte). `null` = elle a ete
    enlevee ; `undefined` = pas encore arrivee. */
function trouve(racine: HTMLElement, cle: string): HTMLElement | null | undefined {
  const l = toutes().find((x) => x.n.cle === cle);
  const id = l?.n.oeuvre?.id ?? Number(cle.match(/^(?!test|ami)[a-z]+:(\d+)/)?.[1]);
  const el = racine.querySelector<HTMLElement>(`[data-ligne="${CSS.escape(cle)}"]`) ?? (id && !l?.n.test ? racine.querySelector<HTMLElement>(`[data-ani="${id}"]`) : null);
  return el ?? (l?.retire ? null : undefined);
}

/** Descend jusqu'a la carte et l'eclaire. Elle peut arriver apres nous. Rend de quoi arreter. */
export function vise(racine: HTMLElement, cle: string): () => void {
  let id = 0;
  let essais = 0;
  const va = () => {
    const el = trouve(racine, cle);
    if (el === null || essais++ > 40) return;
    if (!el) {
      if (essais === 8) void import("@/lib/list/cloudSync").then((m) => m.pullAll()).catch(() => {});
      return void (id = window.setTimeout(va, 250));
    }
    let b: HTMLElement | null = el.parentElement;
    while (b && !/auto|scroll/.test(getComputedStyle(b).overflowY)) b = b.parentElement;
    if (b) {
      const [r, c] = [el.getBoundingClientRect(), b.getBoundingClientRect()];
      b.scrollTo({ top: b.scrollTop + r.top - c.top - Math.max(12, (c.height - r.height) / 2), behavior: "smooth" });
    }
    el.dataset.visee = "";
    const bord = el.querySelector("[data-bord]");
    const eteint = "inset 0 0 0 3px rgba(255,255,255,0)";
    const vif = "inset 0 0 0 3px rgba(255,255,255,.92)";
    bord?.animate([{ boxShadow: eteint }, { boxShadow: vif, offset: 0.12 }, { boxShadow: vif, offset: 0.7 }, { boxShadow: eteint }], { duration: 2400, delay: 250, easing: "ease-in-out" });
  };
  id = window.setTimeout(va, 480); // le menu finit de s'ouvrir
  return () => window.clearTimeout(id);
}
