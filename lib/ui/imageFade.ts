/*
 * LES IMAGES ARRIVENT EN FONDU (docs/FLUIDITE-PLAN.md, phase 2.1 ; 07/12/2026).
 *
 * Avant : chaque couverture se peignait d'un coup a son arrivee, si bien qu'une
 * rangee de cartes se remplissait tuile par tuile, en saccade.
 *
 * Un seul point pour tout le site, sans toucher aux ~150 balises : un
 * MutationObserver voit chaque <img> AJOUTEE apres le chargement de la page.
 * Si elle n'est pas encore chargee, elle attend a opacite 0 (style en ligne,
 * pose avant la peinture : le rappel d'un MutationObserver passe avant le
 * rendu), puis apparait en 200 ms a son `load`.
 *
 * Pourquoi Web Animations et pas une classe : les images du site ont deja leurs
 * propres `transition-*`, `hover:scale`, keyframes d'entree. Une classe qui
 * pose `transition` ou `animation` les ecraserait. `el.animate()` ne touche a
 * aucune regle, et son image-cle unique `{opacity: 0}` va vers la valeur
 * SOUS-JACENTE : une image cachee par dessein (opacite 0 jusqu'au survol) reste
 * cachee au lieu de clignoter.
 *
 * Jamais pour :
 *   - ce qui est la avant `load` : l'image principale (LCP) et tout le HTML du
 *     serveur se peignent tels quels (regle 1 du plan) ;
 *   - une image deja en cache (`complete` a l'insertion) ou deja peinte dans
 *     cet onglet (`seen`, pour les `srcset`) : un retour arriere ne clignote pas ;
 *   - `data-no-fade` sur l'image ou un ancetre.
 * Jamais de flou ni de miniature en attendant (memoire « pas de basse qualite ») :
 * la tuile de la carte, puis l'image entiere.
 */

const FADE_MS = 200;
const EASE = "cubic-bezier(0.2, 0.7, 0.2, 1)";
const waiting = new WeakSet<HTMLImageElement>();

/* Les adresses deja peintes dans cet onglet (15/12/2026). Une image en `srcset`
   n'est pas `complete` a son insertion, meme en cache : le navigateur choisit
   sa taille un peu plus tard. Sans cette liste, la banniere de la fiche, au
   retour du lecteur, repassait par le fondu (Luc : « elle s'enleve et
   reapparait »). */
const seen = new Set<string>();

function remember(img: HTMLImageElement) {
  if (img.currentSrc) seen.add(img.currentSrc);
}

function alreadyShown(img: HTMLImageElement): boolean {
  if (img.src && seen.has(img.src)) return true;
  if (!img.srcset) return false;
  return img.srcset.split(",").some((c) => {
    const u = c.trim().split(/\s+/)[0];
    try {
      return !!u && seen.has(new URL(u, document.baseURI).href);
    } catch {
      return false;
    }
  });
}

function reveal(img: HTMLImageElement, animate: boolean) {
  if (!waiting.has(img)) return;
  waiting.delete(img);
  img.style.removeProperty("opacity");
  if (animate && img.isConnected) {
    /* `offset: 0` : l'image-cle unique est le DEPART, l'arrivee est la valeur
       sous-jacente. Sans lui, une image-cle seule est l'ARRIVEE : l'image se
       montrait, s'effacait en 200 ms, puis revenait d'un coup (jusqu'au
       15/12/2026, sur tout le site). */
    img.animate([{ opacity: 0, offset: 0 }], { duration: FADE_MS, easing: EASE });
  }
}

function hold(img: HTMLImageElement) {
  if (waiting.has(img) || img.complete) return;
  if (img.closest("[data-no-fade]")) return;
  if (alreadyShown(img)) return;
  // Une opacite en ligne posee par le composant lui-meme : on n'y touche pas.
  if (img.style.opacity) return;
  waiting.add(img);
  img.style.opacity = "0";
  const done = () => reveal(img, true);
  const fail = () => reveal(img, false);
  img.addEventListener("load", done, { once: true });
  img.addEventListener("error", fail, { once: true });
  // Filet : une image qui ne dit jamais rien ne reste pas invisible.
  window.setTimeout(() => {
    if (img.complete) reveal(img, false);
  }, 10000);
}

function scan(node: Node) {
  if (node.nodeType !== 1) return;
  const el = node as Element;
  if (el.tagName === "IMG") hold(el as HTMLImageElement);
  else if (el.firstElementChild) el.querySelectorAll("img").forEach(hold);
}

let installed = false;

export function installImageFade() {
  if (installed || typeof window === "undefined" || typeof MutationObserver === "undefined") return;
  installed = true;
  const start = () => {
    // Ce qui est deja peint (le HTML du serveur), puis chaque image qui arrive.
    Array.from(document.images).forEach((img) => img.complete && img.naturalWidth && remember(img));
    document.addEventListener(
      "load",
      (e) => {
        if ((e.target as Element)?.tagName === "IMG") remember(e.target as HTMLImageElement);
      },
      true,
    );
    new MutationObserver((records) => {
      for (const r of records) r.addedNodes.forEach(scan);
    }).observe(document.body, { childList: true, subtree: true });
  };
  const idle = () => {
    const ric = (window as any).requestIdleCallback as ((cb: () => void, o?: any) => number) | undefined;
    if (ric) ric(start, { timeout: 2000 });
    else window.setTimeout(start, 300);
  };
  if (document.readyState === "complete") idle();
  else window.addEventListener("load", idle, { once: true });
}
