import React from "react";

/**
 * UN ELEMENT GLOBAL QUI PLANTE NE FAIT PLUS TOMBER LA PAGE (31/12/2026). Autour des fenetres,
 * bandeaux et apercus de `_app` : l'element disparait, la page reste. Une page qui plante, elle,
 * est deja reprise par `pages/_error.tsx`.
 *
 * Un morceau de code introuvable (onglet reste sur une version d'avant un deploiement) passe au
 * travers : la, c'est le rechargement de `_error` qui repare.
 */
export default class Isole extends React.Component<{ children: React.ReactNode }, { erreur: unknown }> {
  state = { erreur: null as unknown };

  static getDerivedStateFromError(erreur: unknown) {
    return { erreur: erreur ?? new Error("inconnue") };
  }

  render() {
    const e = this.state.erreur as { name?: string; message?: string } | null;
    if (!e) return this.props.children;
    if (/ChunkLoadError|Loading (CSS )?chunk/.test(`${e.name} ${e.message}`)) throw e;
    return null;
  }
}
