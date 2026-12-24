import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { usePreviewPrefs } from "@/lib/prefs/previewPrefs";
import { useDataSaver } from "@/lib/prefs/dataSaver";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { fetchPreview } from "@/lib/preview/previewStore";
import { isTrailerBlocked } from "@/lib/preview/trailerBlocked";

/**
 * LA CARTE QUI SE DEPLIE SUR SA BANDE-ANNONCE, sur PC (24/12/2026, Luc, a l'essai) : la souris
 * s'arrete sur une carte, elle s'ouvre. Memes reglages que l'apercu des affiches.
 *
 * ELLE RESTE OUVERTE TANT QU'UNE AUTRE NE LA REMPLACE PAS, ou que la souris n'a pas quitte la
 * liste. Repliee des la sortie, celles du dessous remontaient de sa hauteur et la souris tombait
 * sur une autre carte, qui s'ouvrait a son tour. Echangees dans le meme temps, la carte visee
 * grandit vers le haut et reste sous la souris.
 */
export type Depliee = { cle: string; trailer: string } | null;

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

  const bouge = (e: PointerEvent) => {
    if (!permis || e.pointerType !== "mouse") return;
    if (e.buttons) return annule(); // on la tire, ou on clique
    const ligne = (e.target as Element).closest<HTMLElement>("[data-deplie]");
    const cle = ligne?.dataset.ligne;
    const id = Number(ligne?.dataset.deplie);
    if (!cle || !id || cle === ouverte?.cle) return annule();
    window.clearTimeout(minuteur.current);
    if (visee.current !== cle) void fetchPreview(id); // la reponse arrive pendant l'attente
    visee.current = cle;
    minuteur.current = window.setTimeout(async () => {
      const trailer = (await fetchPreview(id))?.trailer?.id;
      if (visee.current !== cle || !trailer || isTrailerBlocked(trailer)) return;
      setOuverte({ cle, trailer });
    }, Math.max(350, delay));
  };
  return { ouverte, ferme, gestes: permis ? { onPointerMove: bouge, onPointerLeave: ferme } : {} };
}
