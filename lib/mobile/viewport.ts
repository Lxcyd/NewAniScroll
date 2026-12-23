/**
 * LA ROTATION, une fois pour tout le site (montee par MobileRuntime, au doigt).
 *
 * Safari annonce la rotation AVANT d'avoir fini : `resize` part avec l'ancienne
 * largeur, ou avec la bonne et l'encoche de l'autre sens. Chaque composant qui
 * mesurait l'ecran gardait alors une taille fausse au retour en portrait. Ici on
 * attend que largeur, hauteur et zones sures ne bougent plus, puis on rejoue UN
 * `resize` : tout ce qui ecoute deja cet evenement remesure, au bon moment.
 *
 * On remet aussi le defilement : le retour dans un sens qu'on n'a pas quitte
 * d'un doigt rend la position exacte ; sinon, le meme contenu sous les yeux.
 */
const CALME_MS = 130;
const MAX_MS = 1200;

type Etat = { y: number; interieurs: [Element, number, number][] };
type Ancre = { el: Element; haut: number } | null;

export function installRotation(): () => void {
  const html = document.documentElement;
  let largeur = window.innerWidth;
  let enCours = false;
  let bouge = false; // le doigt a defile depuis la derniere rotation
  let doigt = false;
  let ancre: Ancre = null;
  let y = window.scrollY;
  let avant: { largeur: number; etat: Etat } | null = null;
  const interieurs = new Map<Element, [number, number]>();
  let minuterie = 0;
  let image = 0;

  // Les zones sures ne se lisent qu'a travers une regle CSS.
  const sonde = document.createElement("div");
  sonde.style.cssText =
    "position:fixed;visibility:hidden;pointer-events:none;width:0;height:0;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
  document.body.appendChild(sonde);
  const taille = () => `${window.innerWidth}x${window.innerHeight}x${html.clientWidth} ${getComputedStyle(sonde).padding}`;

  const releveAncre = () => {
    if (enCours) return;
    y = window.scrollY;
    ancre = null;
    if (y < 40) return;
    const h = window.innerHeight;
    let el = document.elementFromPoint(window.innerWidth / 2, h * 0.4);
    // Assez petit pour designer un endroit de la page, et dans le flux.
    while (el && el.parentElement && el.getBoundingClientRect().height < 24) el = el.parentElement;
    if (!el || el === document.body || el === html || el.getBoundingClientRect().height > h * 1.5) return;
    for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) if (/fixed|sticky/.test(getComputedStyle(n).position)) return;
    ancre = { el, haut: el.getBoundingClientRect().top / h };
  };

  const auDefilement = (e: Event) => {
    if (enCours || window.innerWidth !== largeur) return;
    if (doigt) bouge = true;
    const c = e.target;
    if (c instanceof Element && c !== html && c !== document.body) {
      if (c.scrollLeft || c.scrollTop) interieurs.set(c, [c.scrollLeft, c.scrollTop]);
      else interieurs.delete(c);
      return;
    }
    y = window.scrollY;
    window.clearTimeout(minuterie);
    /* Le geste fini, et juste apres une image : la mise en page est propre, la lire
       ne la force pas (180 ms sur le profil, processeur ralenti). */
    minuterie = window.setTimeout(() => {
      requestAnimationFrame(() => {
        window.clearTimeout(minuterie);
        minuterie = window.setTimeout(releveAncre, 0);
      });
    }, 260);
  };

  const replace = (etat: Etat | null) => {
    if (etat) {
      window.scrollTo({ top: etat.y, behavior: "instant" as ScrollBehavior });
      for (const [el, gauche, haut] of etat.interieurs) if (el.isConnected) el.scrollTo({ left: gauche, top: haut, behavior: "instant" as ScrollBehavior });
    } else if (ancre?.el.isConnected) {
      const r = ancre.el.getBoundingClientRect();
      if (r.height) window.scrollBy({ top: r.top - ancre.haut * window.innerHeight, behavior: "instant" as ScrollBehavior });
    }
  };

  const auChangement = (e: Event) => {
    if (!e.isTrusted || enCours || window.innerWidth === largeur) return;
    enCours = true;
    window.clearTimeout(minuterie);
    const depart: Etat = { y, interieurs: Array.from(interieurs, ([el, [g, h]]) => [el, g, h]) };
    const ancienne = largeur;
    // La video garde son image pendant qu'elle tourne : pas de fondu.
    if (!document.body.classList.contains("tabbar-watch")) html.setAttribute("data-tourne", "");

    const debut = performance.now();
    let vue = taille();
    let depuis = debut;
    const guette = () => {
      const t = performance.now();
      const v = taille();
      if (v !== vue) {
        vue = v;
        depuis = t;
      }
      if (t - depuis < CALME_MS && t - debut < MAX_MS) {
        image = requestAnimationFrame(guette);
        return;
      }
      largeur = window.innerWidth;
      window.dispatchEvent(new Event("resize"));
      const retour = avant && avant.largeur === largeur && !bouge ? avant.etat : null;
      // Deux images : React pose ce qu'il vient de remesurer, puis on replace.
      image = requestAnimationFrame(() => {
        replace(retour);
        image = requestAnimationFrame(() => {
          replace(retour);
          html.removeAttribute("data-tourne");
          avant = largeur === ancienne ? avant : { largeur: ancienne, etat: depart };
          bouge = false;
          enCours = false;
          y = window.scrollY;
          if (retour) releveAncre();
        });
      });
    };
    image = requestAnimationFrame(guette);
  };

  const pose = () => { doigt = true; };
  const leve = () => { doigt = false; };
  // L'elan defile apres le doigt : c'est encore lui.
  const fin = () => { if (!enCours) window.setTimeout(leve, 1500); };
  window.addEventListener("resize", auChangement);
  document.addEventListener("scroll", auDefilement, { capture: true, passive: true });
  document.addEventListener("touchstart", pose, { passive: true });
  document.addEventListener("touchend", fin, { passive: true });
  document.addEventListener("touchcancel", fin, { passive: true });
  releveAncre();
  return () => {
    cancelAnimationFrame(image);
    window.clearTimeout(minuterie);
    html.removeAttribute("data-tourne");
    sonde.remove();
    window.removeEventListener("resize", auChangement);
    document.removeEventListener("scroll", auDefilement, { capture: true } as any);
    document.removeEventListener("touchstart", pose);
    document.removeEventListener("touchend", fin);
    document.removeEventListener("touchcancel", fin);
  };
}
