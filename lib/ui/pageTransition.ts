/*
 * LE PASSAGE D'UNE PAGE A L'AUTRE (docs/FLUIDITE-PLAN.md, phase 1 ; 07/12/2026).
 *
 * Avant : un clic laissait l'ancienne page figee, puis la nouvelle la remplacait
 * en un seul cadre. Maintenant l'ancienne se fond dans la nouvelle (View
 * Transitions, Chrome/Edge/Safari 18 ; ailleurs, rien ne change).
 *
 * LE MOMENT EST TOUT. `document.startViewTransition` fige l'ecran (une image de
 * l'ancienne page) jusqu'a ce que son rappel ait fini de peindre la nouvelle.
 * Le lancer au clic figerait donc l'ecran pendant toute l'attente reseau (pas
 * de squelette, pas de barre rose) : pire qu'avant. On l'accroche a
 * `router.sub`, que le routeur Next appelle UNE FOIS LES DONNEES ARRIVEES,
 * pour peindre (next/dist/shared/lib/router/router.js, `set()`), et dont la
 * promesse se resout au commit React, defilement compris
 * (next/dist/client/index.js, `doRender` -> `onRootCommit`). Le gel ne dure que
 * le rendu lui-meme.
 *
 * Exclus : navigations shallow, une page vers elle-meme (filtres de recherche,
 * onglet), lecture -> lecture (EpisodeTransitionOverlay la couvre en plein
 * ecran), onglet cache, et ce que `skipNextPageTransition` ecarte (la fiche
 * pop-up qui recharge l'accueil SOUS elle : rien a montrer).
 *
 * Le squelette de navigation (RouteSkeleton) est dans l'image de l'ancienne
 * page quand la navigation a ete lente : `as-vt-commit` le retire de la
 * nouvelle, si bien que c'est lui qui se fond dans la page — et non la page
 * qui apparait, puis le squelette qui disparait une image plus tard.
 *
 * Un fondu enchaine PUR (opacite) et pas une montee : la barre du haut est la
 * meme sur les deux pages, et le fondu `plus-lighter` de deux pixels
 * identiques les laisse identiques. Elle ne bouge donc pas. Pas de garde
 * `prefers-reduced-motion` (regle du vocabulaire de mouvement, globals.css).
 */

let skipNext = false;

/** La prochaine navigation du routeur se fera sans fondu. */
export function skipNextPageTransition() {
  skipNext = true;
}

const WATCH_RE = /^\/(?:en|fr)\/anime\/watch\//;

function pathOf(url: string) {
  return url.split("#")[0].split("?")[0].replace(/\/$/, "") || "/";
}

function worthIt(from: string, to: string) {
  const a = pathOf(from);
  const b = pathOf(to);
  if (a === b) return false;
  if (WATCH_RE.test(a) && WATCH_RE.test(b)) return false;
  return true;
}

type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => Promise<void> | void) => {
    updateCallbackDone: Promise<void>;
    finished: Promise<void>;
    ready: Promise<void>;
  };
};

export function installPageTransitions(router: any) {
  if (typeof document === "undefined" || !router || router.__asPageTransition) return;
  const doc = document as ViewTransitionDoc;
  if (typeof doc.startViewTransition !== "function" || typeof router.sub !== "function") return;
  router.__asPageTransition = true;

  let pending = false;
  router.events.on("routeChangeStart", (url: string, opts?: { shallow?: boolean }) => {
    const skip = skipNext;
    skipNext = false;
    pending =
      !skip &&
      !opts?.shallow &&
      document.visibilityState === "visible" &&
      worthIt(window.location.pathname, url);
  });
  router.events.on("routeChangeError", () => {
    pending = false;
  });

  const orig = router.sub;
  router.sub = function (this: unknown, ...args: unknown[]) {
    /* L'image d'une playlist est en vol (lib/playlists/envol.ts) : elle fait la transition. Lu ici et
       pas annonce avant : l'ordre des ecouteurs dependait de la premiere page visitee (30/12/2026). */
    if (!pending || document.querySelector(".as-envol")) return (pending = false), orig.apply(this, args);
    pending = false;
    const root = document.documentElement;
    const vt = doc.startViewTransition!(() => {
      root.classList.add("as-vt-commit");
      return orig.apply(this, args);
    });
    // Une transition sautee (une autre navigation l'a remplacee) rejette
    // `ready` / `finished` : ce n'est pas une erreur de la page.
    vt.ready.catch(() => {});
    vt.finished.catch(() => {}).finally(() => root.classList.remove("as-vt-commit"));
    // Les erreurs du rendu (navigation annulee) remontent au routeur comme avant.
    return vt.updateCallbackDone;
  };
}
