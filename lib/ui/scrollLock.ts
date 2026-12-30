import { useEffect } from "react";

/* LA PAGE NE DÉFILE PAS DERRIÈRE UNE FENÊTRE (Luc, 30/12/2026 : partout). C'est <html> qui
   défile : bloquer <body> ne bloque rien (`overflow-x: clip` sur html, globals.css). La
   largeur de la barre disparue est rendue en marge. Au doigt, `Sheet` retient déjà la page.
   UN COMPTEUR PARTAGÉ (21/11/2026, Luc) : deux fenêtres se croisent, l'une se ferme pendant
   que l'autre s'ouvre ; chacune restaurant ce qu'elle avait trouvé, la page restait bloquée. */
let locks = 0;
let saved: [string, string] = ["", ""];
/** Combien de fenêtres (et le plein écran du lecteur) retiennent la page. */
export const verrous = () => locks;
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const html = document.documentElement;
    if (locks++ === 0) {
      const bar = window.innerWidth - html.clientWidth;
      saved = [html.style.overflow, html.style.paddingRight];
      html.style.overflow = "hidden";
      if (bar > 0) html.style.paddingRight = `${bar}px`;
    }
    return () => {
      if (--locks === 0) [html.style.overflow, html.style.paddingRight] = saved;
    };
  }, [active]);
}
