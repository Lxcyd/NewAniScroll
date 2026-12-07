/**
 * LE HAUT DE L'APERÇU OUVRE LA FICHE (07/12/2026, docs/AFFICHAGE-DIAGNOSTIC.md).
 *
 * L'aperçu s'ouvre 200 ms après l'arrêt du curseur, PAR-DESSUS l'affiche : le
 * clic que le visiteur donnait à l'affiche tombe donc sur la bannière de
 * l'aperçu ou sur la bande-annonce (TrailerStage), qui n'étaient pas des liens.
 * Mesuré : avec 450 ms de survol, 6 clics sur 6 n'ouvraient rien, re-clics
 * compris. Seuls le titre et les boutons du bas de l'aperçu marchaient.
 *
 * Plutôt qu'un deuxième chemin d'ouverture, on clique le lien du titre : le
 * même `<a href="/en/anime/<id>">` que celui qui marchait, donc la même
 * interception par la pop-up (lib/fiche/popupLinks) et le même refus quand la
 * préférence est coupée. Les touches de modification sont recopiées : Ctrl+clic
 * ouvre un onglet, comme sur le titre.
 */
const FICHE_LINK = /^\/(?:en|fr)\/anime\/\d+$/;

/** Les contrôles qui gardent leur clic (pause, son, volume, favoris…). */
const OWN_CLICK = "button, a, input, [role='slider'], [role='button']";

export function openFicheFromPreview(e: { target: EventTarget | null; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; button: number }, from: Element | null): boolean {
  if (e.button !== 0) return false;
  const t = e.target as Element | null;
  if (t?.closest?.(OWN_CLICK)) return false;
  const card = from?.closest("[data-preview-popup]");
  const link = card
    ? [...card.querySelectorAll<HTMLAnchorElement>("a[href]")].find((a) => FICHE_LINK.test(a.getAttribute("href") || ""))
    : null;
  if (!link) return false;
  link.dispatchEvent(
    new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      view: window,
      button: 0,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
    }),
  );
  return true;
}
