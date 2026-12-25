import Router from "next/router";

/**
 * LA PAGE QUE QUELQU'UN DEMANDE, sue des l'appel. `routeChangeStart` vient trop tard : Next attend ses
 * manifestes avant de l'emettre, et deux navigations lancees dans ce trou vont toutes deux au bout (la
 * derniere arrivee gagne). Celle de confort (l'accueil prepare sous une fiche, FicheSheet) ne compte pas.
 */
let compte = 0;
let vers: string | null = null;
let derniere: string | null = null;
let confort = false;

if (typeof window !== "undefined") {
  Router.ready(() => {
    const r = (Router as any).router;
    const change = r.change;
    r.change = function (...a: any[]) {
      const p = change.apply(this, a);
      const o = a[3];
      if (confort || o?.shallow || o?._h) return p;
      const moi = ++compte;
      vers = derniere = String(a[2] ?? a[1]);
      const fin = () => {
        if (moi === compte) vers = null;
      };
      p.then(fin, fin);
      return p;
    };
  });
}

/** Une page est demandee en ce moment. */
export const enRoute = () => vers;
/** Le nombre de pages demandees, et la derniere : a comparer avant et apres une attente. */
export const demandes = () => ({ n: compte, url: derniere });
/** Une navigation que personne n'a demandee. */
export function deConfort<T>(f: () => T): T {
  confort = true;
  try {
    return f();
  } finally {
    confort = false;
  }
}
