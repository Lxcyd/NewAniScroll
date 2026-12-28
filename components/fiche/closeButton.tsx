/* Le bouton Fermer de la fiche, pop-up et page complète (06/12/2026, Luc,
   proposition 5) : rond gris anthracite (piste 2 du 06/12 : le noir d'avant
   se perdait sur le fond de la fiche) SANS anneau, ombre douce. Le contour de focus
   par défaut de Chrome (blanc, épais : la pop-up donne le focus au bouton à
   l'ouverture) est retiré, et pas remplacé par un anneau (le rose, jugé
   moche par Luc le 06/12) : au clavier, le fond s'éclaircit seulement. Fichier à part : la page complète l'importe sans tirer
   FicheSheet, chargé à la demande par _app. */
export const X_ICON = (
  <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
  </svg>
);

/** Sans sa taille : les cartes de notification la prennent plus petite (25/12/2026, Luc : une
    seule croix pour tous les menus). */
export const CROIX =
  "pointer-events-auto grid place-items-center rounded-full bg-[rgba(48,48,58,0.66)] text-white/90 shadow-[0_4px_14px_rgba(0,0,0,0.45)] outline-none transition-[background-color,color,transform,opacity] duration-150 hover:bg-action hover:text-white active:scale-90 focus-visible:bg-[rgba(72,72,86,0.9)]";
export const CLOSE_BTN = `${CROIX} h-10 w-10 backdrop-blur`;
