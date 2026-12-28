/**
 * LES PAGES GARDEES, AU DOIGT (24/12/2026, Luc : « un retour instantane » ;
 * docs/mobile/GESTES.md).
 *
 * Ouvrir la lecture ne demonte plus la page principale : elle reste dessous, endormie
 * (components/mobile/PagesGardees), avec la fiche en pop-up (FicheSheet). Revenir ne
 * demande donc rien au serveur et ne remonte rien : on rend au routeur de Next l'etat
 * qu'il avait, tel quel. Une seule page principale et deux fiches au plus : Safari
 * ferme une page trop lourde. Rien de tout ceci a la souris.
 */
import Router from "next/router";
import { skipNextPageTransition } from "@/lib/ui/pageTransition";
import { indexPile } from "./pile";
import { isTouchUI } from "./useTouchUI";

export const LECTURE = /^\/(?:en|fr)\/anime\/watch\//;

type Base = {
  /** Etat du routeur et resultat de route (composant + props), rendus tels quels. */
  etat: any;
  info: any;
  as: string;
  cle: string | null;
  idx: number;
  y: number;
};
let base: Base | null = null;
let lecture: { as: string; props: any } | null = null;

export const baseGardee = () => base;
export const lectureGardee = () => lecture;
/** La page de lecture est-elle celle du routeur ? */
export const surLecture = () => LECTURE.test(String((Router as any).router?.state?.route ?? ""));

/** Une adresse sans langue ni fragment, pour comparer deux entrees d'historique. */
export const memePage = (a?: string | null, b?: string | null) => !!a && !!b && nue(a) === nue(b);
const nue = (u: string) => {
  const [chemin, cherche = ""] = u.split("#")[0].split("?");
  return `${chemin.replace(/^\/fr(?=\/|$)/, "/en").replace(/\/+$/, "") || "/en"}?${cherche}`;
};

const boite = (nom: "base" | "lecture") => document.querySelector<HTMLElement>(`[data-page="${nom}"]`);

/** Ce qui se fige sous une fiche : la page seule au doigt (la barre du bas, elle,
    reste), tout `#__next` sur PC. */
export const racinePage = (): HTMLElement | null =>
  (isTouchUI() ? boite("base") : null) ?? document.getElementById("__next");

/* Next eteint le CSS propre a une page des qu'on la quitte : la page gardee a le sien,
   en copie (meme methode que la fiche, FicheSheet `loadFichePage`). */
function gardeCss(info: any) {
  for (const s of info?.styleSheets || []) {
    if (document.querySelector(`style[data-garde-css="${s.href}"]`)) continue;
    const el = document.createElement("style");
    el.setAttribute("data-garde-css", s.href);
    el.appendChild(document.createTextNode(s.text));
    document.head.appendChild(el);
  }
  if (!info?.initial) return;
  document.querySelectorAll<HTMLLinkElement>("link[data-n-p]").forEach((l) => {
    if (document.querySelector(`link[data-garde-css="${l.getAttribute("href")}"]`)) return;
    const copie = l.cloneNode() as HTMLLinkElement;
    copie.removeAttribute("data-n-p");
    copie.setAttribute("data-garde-css", l.getAttribute("href") || "");
    document.head.appendChild(copie);
  });
}

/** Une fois pour tout le site (MobileRuntime). */
export function installGardees(): () => void {
  const part = (url: string, o?: { shallow?: boolean }) => {
    const r = (Router as any).router;
    if (o?.shallow || !r?.state) return;
    const ici = r.components?.[r.state.route];
    if (surLecture()) {
      lecture = ici?.props?.pageProps ? { as: r.state.asPath, props: ici.props.pageProps } : null;
      return;
    }
    if (!LECTURE.test(url) || !ici?.Component) return;
    const boiteBase = boite("base");
    const fige = boiteBase?.getAttribute("data-fige") != null;
    base = {
      etat: r.state,
      info: ici,
      as: r.state.asPath,
      cle: window.history.state?.fichePopup ? null : window.history.state?.key ?? null,
      idx: indexPile(),
      y: fige ? Number(boiteBase!.style.getPropertyValue("--as-fige-y")) || 0 : window.scrollY,
    };
    gardeCss(ici);
  };
  const arrive = () => {
    if (!surLecture()) base = null;
  };
  Router.events.on("routeChangeStart", part);
  Router.events.on("routeChangeComplete", arrive);
  return () => {
    Router.events.off("routeChangeStart", part);
    Router.events.off("routeChangeComplete", arrive);
    base = null;
  };
}

/**
 * De la lecture a la page principale gardee, dans la meme image. `seule` : rien ne la
 * couvre (sinon la fiche en pop-up s'annonce elle-meme).
 */
export function revient(seule: boolean): boolean {
  const b = base;
  const r = (Router as any).router;
  const el = boite("base");
  if (!b || !r?.set || !el) return false;
  const devant = boite("lecture");
  if (devant) {
    devant.querySelectorAll<HTMLMediaElement>("video, audio").forEach((m) => m.pause());
    devant.style.display = "none";
  }
  el.removeAttribute("data-gardee");
  if (!el.hasAttribute("data-fige")) el.style.top = "";
  document.body.classList.remove("tabbar-watch");
  skipNextPageTransition();
  r.abortComponentLoad?.(b.as, { shallow: false });
  r._inFlightRoute = b.as;
  r.isSsr = false;
  const { initial: _, ...info } = b.info;
  void Promise.resolve(r.set(b.etat, { ...info, styleSheets: info.styleSheets ?? [] }, null))
    .then(() => {
      base = null;
      if (seule) Router.events.emit("routeChangeComplete", b.as, { shallow: false });
    })
    .catch(() => {});
  return true;
}
