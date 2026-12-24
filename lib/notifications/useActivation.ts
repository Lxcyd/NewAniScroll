import { useEffect, useRef, useState } from "react";
import { allume, cetAppareil, guetteAutorisation, type AppareilVu } from "./push";

/**
 * « ACTIVER » EN UN APPUI (24/12/2026, Luc) : la question du navigateur, puis c'est fini.
 *
 *   `cachee` : la question tarde. Chrome la range parfois derriere une petite cloche dans la
 *              barre d'adresse ; il faut dire ou cliquer.
 *   `bloque` : le navigateur a retenu un refus, aucun site ne peut reposer la question. On dit
 *              ou l'autoriser, et des que c'est fait on termine sans autre appui.
 */
export function useActivation(uid: string | undefined, onOk: (l: AppareilVu[]) => void) {
  const [occupe, setOccupe] = useState(false);
  const [cachee, setCachee] = useState(false);
  const [bloque, setBloque] = useState(false);
  const ok = useRef(onOk);
  ok.current = onOk;

  /** Rend le code d'erreur a montrer, ou rien. `allume` part dans l'appui : Safari l'exige. */
  const active = async (): Promise<string | undefined> => {
    if (occupe || !uid) return;
    setOccupe(true);
    const id = window.setTimeout(() => setCachee(cetAppareil().sorte === "pc" && Notification.permission === "default"), 1500);
    try {
      const l = await allume(uid);
      setBloque(false);
      ok.current(l ?? []);
    } catch (e: any) {
      if (e?.message !== "refuse") return e?.message || "erreur";
      setBloque(true);
    } finally {
      window.clearTimeout(id);
      setCachee(false);
      setOccupe(false);
    }
  };
  const agis = useRef(active);
  agis.current = active;
  useEffect(() => (bloque && uid ? guetteAutorisation(() => void agis.current()) : undefined), [bloque, uid]);
  return { occupe, cachee, bloque, setBloque, active };
}
