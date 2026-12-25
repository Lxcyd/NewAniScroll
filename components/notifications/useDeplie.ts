import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { prepareTrailer } from "@/components/shared/HoverPreview/stageStore";
import { usePreviewPrefs } from "@/lib/prefs/previewPrefs";
import { useDataSaver } from "@/lib/prefs/dataSaver";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { fetchPreview } from "@/lib/preview/previewStore";
import { isTrailerBlocked } from "@/lib/preview/trailerBlocked";

/**
 * LA CARTE QUI SE DEPLIE SUR SA BANDE-ANNONCE, sur PC : la souris s'arrete sur une carte, elle
 * s'ouvre PAR LE BAS, avec le delai et le lecteur des affiches du site.
 *
 * LE HAUT DE LA CARTE NE BOUGE JAMAIS (25/12/2026) : depliee vers le haut, elle faisait descendre
 * ses boutons de 219 px entre l'arrivee de la souris et le clic, qui tombait sur la video. Et
 * rien ne s'ouvre tant que la souris est sur un bouton (Luc).
 *
 * Elle reste ouverte tant qu'une autre ne la remplace pas, ou que la souris n'a pas quitte la
 * liste. Celle qui se referme AU-DESSUS remonterait la carte visee : la liste defile d'autant.
 */
export type Depliee = { cle: string; trailer: string } | null;
/** Le lecteur est pose par-dessus la liste, pas dedans : y passer n'est pas la quitter. */
const DEDANS = "[data-liste],[data-preview-popup]";

export function useDeplie(actif: boolean) {
  const { enabled, delay } = usePreviewPrefs();
  const eco = useDataSaver();
  const doigt = useTouchUI();
  const permis = actif && enabled && !eco && !doigt;
  const [ouverte, setOuverte] = useState<Depliee>(null);
  const minuteur = useRef(0);
  const visee = useRef<string | null>(null);

  const annule = () => {
    window.clearTimeout(minuteur.current);
    if (visee.current) prepareTrailer(null);
    visee.current = null;
  };
  const ferme = useCallback(() => {
    annule();
    setOuverte(null);
  }, []);
  useEffect(() => annule, []);
  useEffect(() => {
    if (!permis) ferme();
  }, [permis, ferme]);

  useEffect(() => {
    if (!ouverte) return;
    const sort = (e: Event) => {
      if (!(e.target as Element).closest?.(DEDANS)) ferme();
    };
    document.addEventListener("pointerover", sort);
    document.documentElement.addEventListener("pointerleave", ferme);
    return () => {
      document.removeEventListener("pointerover", sort);
      document.documentElement.removeEventListener("pointerleave", ferme);
    };
  }, [ouverte, ferme]);

  const bouge = (e: PointerEvent) => {
    if (!permis || e.pointerType !== "mouse") return;
    const sur = e.target as Element;
    // On la tire, on clique, ou on vise un bouton.
    if (e.buttons || sur.closest("button, a:not([data-ouvre])")) return annule();
    const ligne = sur.closest<HTMLElement>("[data-deplie]");
    const cle = ligne?.dataset.ligne;
    const id = Number(ligne?.dataset.deplie);
    if (!cle || !id || cle === ouverte?.cle) return annule();
    window.clearTimeout(minuteur.current);
    if (visee.current !== cle) {
      visee.current = cle;
      // La video demarre cachee pendant l'attente, comme sous une affiche.
      void fetchPreview(id).then((p) => {
        const t = p?.trailer?.id;
        if (visee.current === cle && t && !isTrailerBlocked(t)) prepareTrailer(t);
      });
    }
    minuteur.current = window.setTimeout(async () => {
      const trailer = (await fetchPreview(id))?.trailer?.id;
      if (visee.current !== cle || !trailer || isTrailerBlocked(trailer)) return;
      visee.current = null;
      setOuverte({ cle, trailer });
      tiens(ligne!);
    }, delay);
  };
  const quitte = () => {
    if (!ouverte) annule();
  };
  return { ouverte, ferme, gestes: permis ? { onPointerMove: bouge, onPointerLeave: quitte } : {} };
}

/** Garde la carte a sa place a l'ecran pendant que celle d'au-dessus se referme. */
function tiens(ligne: HTMLElement) {
  let boite: HTMLElement | null = ligne.parentElement;
  while (boite && !/auto|scroll/.test(getComputedStyle(boite).overflowY)) boite = boite.parentElement;
  if (!boite) return;
  const b = boite;
  const y = ligne.getBoundingClientRect().top;
  const fin = performance.now() + 500;
  const pas = () => {
    const d = ligne.getBoundingClientRect().top - y;
    if (d < -0.5) b.scrollTop += d;
    if (ligne.isConnected && performance.now() < fin) requestAnimationFrame(pas);
  };
  requestAnimationFrame(pas);
}
