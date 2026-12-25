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

/** Une carte est demandee : la liste se dessine en entier, tout de suite (ListeNotifs). */
export const viseeLa = () => !!visee && Date.now() - visee.t < 30_000;

/** La carte de cette cle, ou celle qui l'a remplacee (un anime n'a qu'une carte). `null` = elle a ete
    enlevee ; `undefined` = pas encore arrivee. */
function trouve(racine: HTMLElement, cle: string): HTMLElement | null | undefined {
  const l = toutes().find((x) => x.n.cle === cle);
  const id = l?.n.oeuvre?.id ?? Number(cle.match(/^(?!test|ami)[a-z]+:(\d+)/)?.[1]);
  const el = racine.querySelector<HTMLElement>(`[data-ligne="${CSS.escape(cle)}"]`) ?? (id && !l?.n.test ? racine.querySelector<HTMLElement>(`[data-ani="${id}"]`) : null);
  return el ?? (l?.retire ? null : undefined);
}

/** Descend jusqu'a la carte et l'eclaire. Elle peut arriver apres nous. Rend de quoi arreter.
    `ouvre` : le menu s'ouvre a l'instant, donc il arrive deja a la bonne hauteur. */
export function vise(racine: HTMLElement, cle: string, ouvre: boolean): () => void {
  let id = 0;
  const t0 = Date.now();
  let relu = false;
  /** Le doigt ou la molette : c'est la personne qui defile. */
  let tenue = false;
  const prend = () => (tenue = true);
  const GESTES = ["touchstart", "wheel", "pointerdown"] as const;
  GESTES.forEach((g) => racine.addEventListener(g, prend, { passive: true }));
  const fin = () => {
    window.clearTimeout(id);
    GESTES.forEach((g) => racine.removeEventListener(g, prend));
  };
  const va = () => {
    const el = trouve(racine, cle);
    const age = Date.now() - t0;
    if (el === null || age > 10_000) return fin();
    if (!el) {
      if (!relu && age > 1200) {
        relu = true;
        void import("@/lib/list/cloudSync").then((m) => m.pullAll()).catch(() => {});
      }
      return void (id = window.setTimeout(va, age < 1200 ? 50 : 250));
    }
    let b: HTMLElement | null = el.parentElement;
    while (b && !/auto|scroll/.test(getComputedStyle(b).overflowY)) b = b.parentElement;
    const place = (doux: boolean) => {
      if (!b) return;
      const [r, c] = [el.getBoundingClientRect(), b.getBoundingClientRect()];
      const top = Math.max(0, Math.min(b.scrollHeight - b.clientHeight, b.scrollTop + r.top - c.top - Math.max(12, (c.height - r.height) / 2)));
      if (Math.abs(top - b.scrollTop) > 24) b.scrollTo({ top, behavior: doux ? "smooth" : "auto" });
    };
    const ouverture = ouvre && age < 600;
    if (!tenue) place(!ouverture);
    el.dataset.visee = "";
    const eteint = "inset 0 0 0 3px rgba(255,255,255,0)";
    const vif = "inset 0 0 0 3px rgba(255,255,255,.92)";
    el.querySelector("[data-bord]")?.animate([{ boxShadow: eteint }, { boxShadow: vif, offset: 0.12 }, { boxShadow: vif, offset: 0.7 }, { boxShadow: eteint }], { duration: 2400, delay: ouverture ? 350 : 250, easing: "ease-in-out" });
    /* L'app se reveille : d'autres cartes peuvent encore entrer au-dessus et la pousser. */
    let n = 0;
    const tient = () => {
      if (tenue || n++ > 7 || !el.isConnected) return fin();
      place(true);
      id = window.setTimeout(tient, 600);
    };
    id = window.setTimeout(tient, 900);
  };
  va();
  return fin;
}
