/**
 * LE CONTENU S'EFFACE SOUS LA BARRE DE NAVIGATION (16/12/2026, Luc : piste 4
 * de l'artefact « Barre de navigation de la fiche : pistes »).
 *
 * Sur la fiche, la barre reste TRANSPARENTE (globals.css, html.as-nav-fondu) :
 * pas de bande noire d'un coup. A la place, chaque bloc qui defile par-dessus
 * la banniere (haut de fiche, onglets, synopsis…) se dissout en approchant du
 * haut de l'ecran : transparent jusqu'au bas de la barre, opaque 64 px plus
 * bas. Rien ne passe net sous les liens, rien ne s'y superpose ; la banniere,
 * elle, n'est pas masquee et reste visible sous la barre.
 *
 * Comment : un masque en degrade sur le bloc (classe `as-fondu-barre`), cale
 * sur le haut de l'ECRAN. Un masque se place dans la boite du bloc, et c'est la
 * fenetre qui defile : on lui donne donc, a chaque image, sa distance au haut
 * de l'ecran (`--as-fo`). Une seule ecoute du defilement pour tous les blocs.
 */
const blocs = new Set<HTMLElement>();
let image = 0;

const pose = () => {
  image = 0;
  for (const b of blocs) b.style.setProperty("--as-fo", `${Math.round(-b.getBoundingClientRect().top)}px`);
};
const demande = () => {
  if (!image) image = requestAnimationFrame(pose);
};

/** Ref callback : `<div ref={fonduBarre} className="as-fondu-barre">`. */
export function fonduBarre(el: HTMLElement | null): void {
  if (typeof window === "undefined") return;
  // React rappelle la ref avec null au demontage : on retire les blocs detaches.
  for (const b of blocs) if (!b.isConnected) blocs.delete(b);
  if (el) blocs.add(el);
  const html = document.documentElement;
  if (blocs.size) {
    if (!html.classList.contains("as-nav-fondu")) {
      html.classList.add("as-nav-fondu");
      window.addEventListener("scroll", demande, { passive: true });
      window.addEventListener("resize", demande, { passive: true });
    }
    pose();
  } else if (html.classList.contains("as-nav-fondu")) {
    html.classList.remove("as-nav-fondu");
    window.removeEventListener("scroll", demande);
    window.removeEventListener("resize", demande);
  }
}
