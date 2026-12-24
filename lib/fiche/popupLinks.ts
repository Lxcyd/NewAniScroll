/**
 * LES LIENS DE FICHE, INTERCEPTÉS (04/12/2026, docs/PRECHARGEMENT-PLAN.md §3).
 *
 * Un écouteur sur le document, posé par _app : un clic simple sur un lien
 * `/(en|fr)/anime/<id>` ouvre la fiche en pop-up au lieu de naviguer. Léger
 * exprès (il est dans le chunk de _app) : la feuille elle-même est chargée à
 * part (components/fiche/FicheSheet).
 *
 * Deux temps, pour laisser parler la carte cliquée :
 *  1. en CAPTURE, avant tout le monde : `preventDefault`, ce qui arrête aussi
 *     next/link (il ne navigue pas un clic déjà empêché) ;
 *  2. une fois l'événement fini : la pop-up s'ouvre, sauf si la carte a dit
 *     non (`noFichePopup(e)`) — le graphe des relations le dit pour une carte
 *     qu'on vient de glisser.
 *
 * Et `router.push` vers une fiche (les cartes-boutons de l'accueil, la palette
 * de recherche…) : même règle, sans clic à lire. `{ fichePage: true }` dans
 * les options force la vraie page.
 *
 * Pas d'interception : touche Ctrl/Cmd/Maj/Alt, autre bouton, `target`, lien
 * `data-no-popup`, page de lecture (la vidéo continuerait dessous),
 * préférence coupée.
 */
import { useSyncExternalStore } from "react";
import { baseGardee, LECTURE } from "@/lib/mobile/gardees";
import { isTouchUI } from "@/lib/mobile/useTouchUI";
import { getFichePopup } from "@/lib/prefs/fichePopup";

const ANIME_LINK = /^\/(?:en|fr)\/anime\/(\d+)(?:\/[^/?#]*)?\/?$/;
const NO_POPUP = "__noFichePopup";

/** Pour une carte qui garde son clic (glissée, pincée) : pas de pop-up. */
export function noFichePopup(e: Event | { nativeEvent: Event }) {
  const ev = "nativeEvent" in e ? e.nativeEvent : e;
  (ev as any)[NO_POPUP] = true;
}

type Open = (id: number, from: HTMLAnchorElement | null) => void;
let opener: Open | null = null;
let queued: { id: number; from: HTMLAnchorElement | null } | null = null;
let wanted: (() => void) | null = null;

/** La feuille s'enregistre à son montage (et reçoit un clic arrivé avant). */
export function registerOpener(fn: Open | null) {
  opener = fn;
  if (fn && queued) {
    const q = queued;
    queued = null;
    fn(q.id, q.from);
  }
}

/* LA FICHE OUVERTE DIRECTEMENT, ADOPTÉE (06/12/2026, Luc) : la page
   /en/anime/<id> rendue par le serveur la confie à la feuille, qui la montre
   telle quelle et charge l'accueil dessous (components/fiche/PageCloseButton). */
/** `surPlace` : fiche atteinte depuis une page du site (lecture ouverte par un lien) ; la
    page principale se prepare dessous sans rien ajouter a l'historique. */
type Adopt = (id: number, props: any, surPlace?: boolean) => void;
let adopter: Adopt | null = null;
let adoptQueued: { id: number; props: any; surPlace?: boolean } | null = null;
export function registerAdopter(fn: Adopt | null) {
  adopter = fn;
  if (fn && adoptQueued) {
    const q = adoptQueued;
    adoptQueued = null;
    fn(q.id, q.props, q.surPlace);
  }
}
export function adoptFiche(id: number, props: any, surPlace = false) {
  if (!pageAllows()) return;
  if (adopter) adopter(id, props, surPlace);
  else {
    adoptQueued = { id, props, surPlace };
    wanted?.();
  }
}

/* L'ACCUEIL SOUS UNE FICHE ADOPTÉE (07/12/2026, passe vitesse) : il est chargé
   dessous pour la fermeture, mais personne ne le voit tant que la feuille le
   couvre. Ses images (le héros, les carrousels : plusieurs Mo) attendent donc
   la fermeture ; elles devenaient aussi la « plus grande image » comptée de la
   fiche (0,7 → 2,2 s sur PC). Vrai de l'adoption à la fermeture de la feuille. */
let covering = false;
const coverSubs = new Set<() => void>();
export function setSheetCovering(v: boolean) {
  if (covering === v) return;
  covering = v;
  coverSubs.forEach((f) => f());
}
export function useSheetCovering(): boolean {
  return useSyncExternalStore(
    (f) => {
      coverSubs.add(f);
      return () => coverSubs.delete(f);
    },
    () => covering,
    () => false,
  );
}

/* LA PAGE DESSOUS DORT (07/12/2026, docs/FICHE-POIDS-PLAN.md §A) : vrai pour
   TOUTE fiche ouverte. Contrairement à `covering`, rien n'est démonté (la
   page reparaît telle quelle à la fermeture) : seul ce qui tourne en boucle
   s'arrête — avance du héros, barres de progression, vidéos. */
let asleep = false;
const sleepSubs = new Set<() => void>();
export function setUnderAsleep(v: boolean) {
  if (asleep === v) return;
  asleep = v;
  sleepSubs.forEach((f) => f());
}
export function useUnderAsleep(): boolean {
  return useSyncExternalStore(
    (f) => {
      sleepSubs.add(f);
      return () => sleepSubs.delete(f);
    },
    () => asleep,
    () => false,
  );
}

/** Ce que _app fait quand un clic veut la feuille et qu'elle n'est pas montée. */
export function onSheetWanted(fn: (() => void) | null) {
  wanted = fn;
}

function pageAllows(): boolean {
  const p = window.location.pathname;
  // Au doigt, la page principale est gardee sous la lecture : la fiche se pose dessus.
  if (LECTURE.test(p) && !(isTouchUI() && baseGardee())) return false;
  return getFichePopup();
}

/** L'id d'anime d'un clic éligible, sinon null. */
export function popupTarget(e: MouseEvent): { id: number; a: HTMLAnchorElement } | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download") || a.closest("[data-no-popup]")) return null;
  let url: URL;
  try {
    url = new URL(a.href, window.location.href);
  } catch {
    return null;
  }
  if (url.origin !== window.location.origin) return null;
  const m = url.pathname.match(ANIME_LINK);
  if (!m) return null;
  return { id: Number(m[1]), a };
}

function request(id: number, from: HTMLAnchorElement | null) {
  if (opener) opener(id, from);
  else {
    queued = { id, from };
    wanted?.();
  }
}

/** Le chemin d'une cible de `router.push` (chaîne ou objet d'URL). */
function pushPath(url: any, as: any): string | null {
  const t = as ?? url;
  if (typeof t === "string") {
    try {
      return new URL(t, window.location.href).pathname;
    } catch {
      return null;
    }
  }
  if (t && typeof t === "object") {
    if (typeof t.pathname === "string" && t.pathname.includes("[")) {
      const id = Array.isArray(t.query?.id) ? t.query.id[0] : t.query?.id;
      return id && /\/anime\/\[\.\.\.id\]$/.test(t.pathname) ? `/en/anime/${id}` : null;
    }
    return typeof t.pathname === "string" ? t.pathname : null;
  }
  return null;
}

function hookRouter(): () => void {
  const r = (window as any).next?.router;
  if (!r || r.__fichePopup) return () => {};
  const orig = r.push;
  r.__fichePopup = true;
  r.push = function (url: any, as?: any, options?: any) {
    const path = pushPath(url, as);
    const m = path?.match(ANIME_LINK);
    if (m && !options?.fichePage && pageAllows()) {
      request(Number(m[1]), null);
      return Promise.resolve(true);
    }
    return orig.call(this, url, as, options);
  };
  return () => {
    r.push = orig;
    r.__fichePopup = false;
  };
}

export function installPopupLinks(): () => void {
  const unhook = hookRouter();
  const onClick = (e: MouseEvent) => {
    const hit = popupTarget(e);
    if (!hit || !pageAllows()) return;
    /* Ceux qui passent APRÈS nous gardent la parole : un `preventDefault` sur ce
       clic veut dire « pas de navigation » — le `onClickCapture` des carrousels
       après un glissement (lib/ui/dragScroll, accueil), l'appui long de l'aperçu.
       On les écoute avant de rien empêcher nous-mêmes (notre propre
       `preventDefault` ne compte pas).
       `stopPropagation` ne le dit que d'un BOUTON posé dans le lien : une fenêtre
       ou un panneau arrête tous ses clics, et ses liens de fiche étaient morts
       (24/12/2026 : la cloche au doigt). */
    const ev = e as any;
    const bouton = (e.target as Element).closest?.("button,[role=button]");
    const veto = bouton && hit.a.contains(bouton) ? (["preventDefault", "stopPropagation", "stopImmediatePropagation"] as const) : (["preventDefault"] as const);
    for (const k of veto) {
      const orig = ev[k];
      ev[k] = function (this: Event) {
        ev[NO_POPUP] = true;
        return orig.call(this);
      };
    }
    Event.prototype.preventDefault.call(e);
    window.setTimeout(() => {
      if (!ev[NO_POPUP]) request(hit.id, hit.a);
    }, 0);
  };
  document.addEventListener("click", onClick, true);
  return () => {
    document.removeEventListener("click", onClick, true);
    unhook();
  };
}
