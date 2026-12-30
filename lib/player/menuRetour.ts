/**
 * Menu des reglages du lecteur : dire au CSS qu'on REVIENT d'une section.
 *
 * Le glissement d'arrivee se lit dans le HTML (`data-open`, `data-panel`) ; celui du retour non :
 * une fois la section fermee, rien ne distingue la liste qui revient de celle d'un menu qu'on
 * vient d'ouvrir. On pose donc `data-retour` sur le menu, le temps qu'il reste ouvert.
 */
export function suisRetour(menu: HTMLElement): () => void {
  const enSection = () =>
    !!menu.querySelector('.vds-menu[data-open], [data-slot="moopa-settings-host"][data-panel]');
  const ouvert = () => menu.getAttribute("aria-hidden") === "false";
  let avant = enSection();
  let pret = 0;
  const regarde = () => {
    const la = enSection();
    /* `data-pret` : le menu est arrive, sa hauteur peut s'animer d'une section a l'autre. */
    if (!ouvert()) {
      window.clearTimeout(pret);
      pret = 0;
      menu.removeAttribute("data-pret");
    } else if (!pret) pret = window.setTimeout(() => menu.setAttribute("data-pret", ""), 160);
    if (!ouvert() || la) menu.removeAttribute("data-retour");
    else if (avant) menu.setAttribute("data-retour", "");
    avant = la && ouvert();
  };
  // Avant la peinture suivante : le retour n'a pas d'image ou la liste est deja en place.
  const obs = new MutationObserver(regarde);
  obs.observe(menu, { subtree: true, attributes: true, attributeFilter: ["data-open", "data-panel", "aria-hidden"] });
  return () => {
    obs.disconnect();
    window.clearTimeout(pret);
    menu.removeAttribute("data-retour");
    menu.removeAttribute("data-pret");
  };
}

/** Le meme, a rappeler chaque fois que Vidstack a pu refaire son menu. */
export function gardeRetour() {
  let menu: HTMLElement | null = null;
  let arret: (() => void) | null = null;
  return {
    suit(m: HTMLElement | null) {
      if (m === menu) return;
      arret?.();
      menu = m;
      arret = m && suisRetour(m);
    },
    arrete() {
      arret?.();
      menu = arret = null;
    },
  };
}
