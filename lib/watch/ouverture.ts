/**
 * CE QU'ON VOIT AVANT LA LECTURE (Luc, 29/12/2026) : la premiere image de la
 * video ; la vignette de l'episode si, et seulement si, cette image est toute
 * noire. Jamais l'une puis l'autre.
 *
 *   noir → image → video        noir → video        noir → vignette
 *
 * Il n'y a pas d'autre passage : une fois la vignette ou la premiere image a
 * l'ecran, aucun fait nouveau ne la remplace par l'autre. La vignette part au
 * lancement, par le CSS (`data-started`). Verifie par tools/checks/check-ouverture.ts.
 */
import { useRef } from "react";

/** Ce qui est A L'ECRAN avant la lecture, donc ce que la lumiere projette. */
export type Ecran = "noir" | "image" | "vignette" | "video";

export type FaitsOuverture = {
  /** L'image preparee (lib/watch/premiereImage) : `lit`, ou `undefined` sans elle. */
  prepare: boolean | null | undefined;
  /** La video a peint une image a la position de l'image preparee. */
  peinte: boolean;
  /** La video a une image decodee. */
  videoAUneImage: boolean;
  /** Mesure de cette image : `false` = toute noire, `null` = illisible,
      `undefined` = pas encore mesuree. */
  verdict: boolean | null | undefined;
  autoplay: boolean;
};

export function ecranSuivant(avant: Ecran, f: FaitsOuverture): Ecran {
  if (avant === "video" || avant === "vignette") return avant;
  if (avant === "image") return f.peinte ? "video" : "image";
  if (f.prepare !== undefined) {
    if (f.prepare === false && !f.autoplay) return "vignette";
    return f.peinte ? "video" : "image";
  }
  if (!f.videoAUneImage || f.verdict === undefined) return "noir";
  return f.verdict === false ? "vignette" : "video";
}

/** Une ouverture = un montage du lecteur (sa cle porte lecteur et episode). */
export function useOuverture(f: FaitsOuverture): Ecran {
  const ref = useRef<Ecran>("noir");
  ref.current = ecranSuivant(ref.current, f);
  return ref.current;
}
