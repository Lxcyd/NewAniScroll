/**
 * LA PILE DES PAGES (docs/mobile/GESTES.md).
 *
 * Le bord gauche recule d'une page ; la croix d'une fiche, ou la tirer vers le
 * bas, vide toute la pile et ramene a la page principale d'ou l'on est parti
 * (24/12/2026, Luc : profil -> A -> B -> video ; la croix de B rend le profil).
 *
 * Un site ne peut pas lire l'historique du navigateur. Chaque entree recoit donc
 * un numero, dans son propre etat, et l'on note lesquelles sont des pages
 * principales : la croix recule d'un coup jusqu'a la plus proche, et les fiches
 * fermees ne reviennent pas au geste retour.
 *
 * Importe par backStack.ts, donc avant que Next ne cree son routeur.
 */
const CLE = "__asIdx";
const MEMOIRE = "aniscroll:pile";
const PRINCIPALE = /^\/(en|fr)(\/(discover|search\/.*|my-list|profile\/[^/]+|schedule))?\/?$/;

let ici = 0;
/** Numero d'entree -> adresse, pour les pages principales seulement. */
let bases: Record<number, string> = {};

function garde() {
  try {
    sessionStorage.setItem(MEMOIRE, JSON.stringify({ ici, bases }));
  } catch {
    /* navigation privee : la pile vit le temps de la page */
  }
}

function note(panneau: boolean) {
  if (!panneau && PRINCIPALE.test(location.pathname)) bases[ici] = location.pathname + location.search + location.hash;
  else delete bases[ici];
  garde();
}

function installe() {
  let avant: { ici: number; bases: Record<number, string> } | null = null;
  try {
    avant = JSON.parse(sessionStorage.getItem(MEMOIRE) || "null");
  } catch {
    /* memoire illisible : pile neuve */
  }
  const numero = history.state?.[CLE];
  if (typeof numero === "number" && avant) {
    // Page rechargee, ou retour depuis un autre site.
    ici = numero;
    bases = avant.bases || {};
  } else if (avant && history.length > 1 && document.referrer.startsWith(location.origin + "/")) {
    // Page suivante du site, chargee en entier.
    ici = avant.ici + 1;
    bases = avant.bases || {};
  }
  for (const k of Object.keys(bases)) if (Number(k) > ici) delete bases[Number(k)];

  const { pushState, replaceState } = history;
  history.pushState = function (etat: any, titre: string, url?: string | URL | null) {
    pushState.call(history, { ...(etat || {}), [CLE]: ici + 1 }, titre, url);
    ici++;
    for (const k of Object.keys(bases)) if (Number(k) >= ici) delete bases[Number(k)];
    note(typeof etat?.__asLayer === "number");
  };
  history.replaceState = function (etat: any, titre: string, url?: string | URL | null) {
    replaceState.call(history, { ...(etat || {}), [CLE]: ici }, titre, url);
    note(typeof etat?.__asLayer === "number");
  };
  window.addEventListener(
    "popstate",
    (e) => {
      const n = e.state?.[CLE];
      if (typeof n !== "number") return;
      ici = n;
      garde();
    },
    true,
  );
  note(false);
}

if (typeof window !== "undefined") installe();

/** Le numero de l'entree affichee. */
export const indexPile = () => ici;

/** La page principale la plus proche sous la page affichee, et le nombre de pas
    pour y revenir ; null s'il n'y en a pas (arrivee par un lien direct). */
export function basePile(): { pas: number; adresse: string } | null {
  let trouve = -1;
  for (const k of Object.keys(bases)) if (Number(k) < ici && Number(k) > trouve) trouve = Number(k);
  return trouve < 0 ? null : { pas: ici - trouve, adresse: bases[trouve] };
}
