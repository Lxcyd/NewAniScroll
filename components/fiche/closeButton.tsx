/* Le bouton Fermer de la fiche, pop-up et page complÃ¨te (06/12/2026, Luc,
   proposition 5) : rond sombre SANS anneau, ombre douce. Le contour de focus
   par dÃ©faut de Chrome (blanc, Ã©pais : la pop-up donne le focus au bouton Ã 
   l'ouverture) est retirÃ©, et pas remplacÃ© par un anneau (le rose, jugÃ©
   moche par Luc le 06/12) : au clavier, le fond s'Ã©claircit seulement. Fichier Ã  part : la page complÃ¨te l'importe sans tirer
   FicheSheet, chargÃ© Ã  la demande par _app. */
export const X_ICON = (
  <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M4 4l10 10M14 4L4 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
  </svg>
);

export const CLOSE_BTN =
  "pointer-events-auto grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-[rgba(10,10,14,0.72)] text-white/90 shadow-[0_4px_14px_rgba(0,0,0,0.45)] backdrop-blur outline-none transition-[background-color,border-color,color,transform] duration-150 hover:border-transparent hover:bg-action hover:text-white active:scale-90 focus-visible:bg-[rgba(48,48,58,0.85)]";
