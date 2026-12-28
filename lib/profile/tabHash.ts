/**
 * L'ONGLET DU PROFIL VIT DANS L'ADRESSE — comme sur la page d'un anime.
 *
 * Il n'y vivait pas : l'onglet était un `useState` local, donc un rechargement
 * ramenait toujours sur « Aperçu ». C'est la page d'info qui avait raison
 * (components/anime/v2/Tabs.tsx) et son patron est repris tel quel : lecture au
 * montage, synchronisation sur `hashchange` ET `popstate`, écriture en
 * `replaceState` pour ne pas empiler une entrée d'historique par clic d'onglet.
 *
 * ── LE FRAGMENT EST DÉJÀ HABITÉ, ET C'EST LE PIÈGE ──────────────────────────
 * Les badges s'en servaient avant nous : la notification envoie `#badge-<id>`
 * (ouvrir l'onglet ET montrer celui-là), la pastille des non-vus `#badge-`
 * (ouvrir l'onglet, sans élire personne) — cf. lib/badges/reveal.ts. Deux
 * conséquences, et aucune n'est facultative :
 *
 *   - `lireOnglet` doit rendre « badges » pour `#badges` COMME pour tout
 *     `#badge-…`, sinon arriver par la notification afficherait « Aperçu » ;
 *   - l'adresse ne se réécrit QUE sur un clic (`ecrireOnglet`), jamais à la
 *     restauration. Réécrire au montage remplacerait `#badge-<id>` par
 *     `#badges` et ProfileBadges perdrait la cible qu'il doit surligner.
 *
 * Les deux profils (celui d'un compte et celui d'un invité) partagent ce
 * module : même liste d'onglets, même comportement, un seul endroit à corriger.
 */
import { useEffect, type RefObject } from "react";
import { replaceUrlPreservingState } from "@/lib/navigation/replaceUrl";

export const PROFILE_TABS = ["overview", "list", "stats", "badges", "friends"] as const;
export type ProfileTabKey = (typeof PROFILE_TABS)[number];

/** L'onglet demandé par l'adresse. « overview » par défaut — c'est aussi celui
 *  qui ne s'écrit pas, pour garder l'URL propre. */
export function lireOnglet(): ProfileTabKey {
  if (typeof window === "undefined") return "overview";
  const h = window.location.hash.replace(/^#/, "");
  /* `#badge-…` vaut « badges » : c'est la même destination, avec en plus un
     badge à surligner, et ce travail-là appartient à ProfileBadges. */
  if (h.startsWith("badge-")) return "badges";
  return (PROFILE_TABS as readonly string[]).includes(h)
    ? (h as ProfileTabKey)
    : "overview";
}

/** Emis quand un clic change l'onglet : `replaceState` ne previent personne, et la
    barre du bas allume « Ma liste » ou « Profil » selon lui. */
export const TAB_EVENT = "aniscroll:profile-tab";

/** Poser l'onglet dans l'adresse. À n'appeler que sur un geste de l'utilisateur
 *  (cf. l'en-tête : la restauration, elle, ne doit rien réécrire). */
export function ecrireOnglet(tab: string): void {
  if (typeof window === "undefined") return;
  const fragment = tab === "overview" ? "" : `#${tab}`;
  replaceUrlPreservingState(
    window.location.pathname + window.location.search + fragment,
  );
  window.dispatchEvent(new Event(TAB_EVENT));
}

/* « Ma liste », dans la barre du bas (23/12/2026, Luc) : l'onglet s'ouvre ET la page
   y descend. Depuis une autre page, la demande attend que le profil soit monte. */
let versListe = false;
const LISTE_EVENT = "aniscroll:profile-vers-liste";

export function demandeListe(surPlace: boolean): void {
  versListe = true;
  if (!surPlace) return;
  ecrireOnglet("list");
  window.dispatchEvent(new Event(LISTE_EVENT));
}

/** A appeler par les deux profils : `cible` = le bloc sous la barre d'onglets. */
export function useVersListe(cible: RefObject<HTMLElement>, ouvre: () => void): void {
  useEffect(() => {
    let r = 0;
    let t = 0;
    const va = () => {
      if (!versListe) return;
      versListe = false;
      ouvre();
      const pose = (behavior: ScrollBehavior) => {
        const el = cible.current;
        if (!el) return;
        // La barre d'onglets reste en vue, sous l'encoche.
        const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY - 140);
        if (Math.abs(top - window.scrollY) > 4) window.scrollTo({ top, behavior });
      };
      /* Deux images plus tard : la liste (ou son squelette) a sa place, et Next a
         fini de ramener la page en haut. */
      r = requestAnimationFrame(() => {
        r = requestAnimationFrame(() => pose("instant" as ScrollBehavior));
      });
      t = window.setTimeout(() => pose("instant" as ScrollBehavior), 260);
    };
    const arrete = () => window.clearTimeout(t);
    va();
    window.addEventListener(LISTE_EVENT, va);
    window.addEventListener("touchstart", arrete, { passive: true });
    return () => {
      cancelAnimationFrame(r);
      arrete();
      window.removeEventListener(LISTE_EVENT, va);
      window.removeEventListener("touchstart", arrete);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- branche une fois
  }, []);
}
