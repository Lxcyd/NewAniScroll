import { createPortal } from "react-dom";
import type { Quoi } from "@/lib/notifications/panneau";

/**
 * LES MENUS AVANT LEUR CONTENU (25/12/2026, Luc : jamais « un panel noir vide »). Reseau lent, page encore
 * en route, compte qui n'a pas repondu : des formes grises, a la place des vraies, qui les remplacent sans
 * que rien ne bouge. Dans le premier code du site : ne rien importer de lourd ici.
 */
/** Ce qu'il leur reste a glisser, en px : les vraies reprennent de la. `null` = pas de cartes grises. */
export function resteAGlisser(): number | null {
  const el = document.querySelector("[data-attente-panneau]");
  if (!el) return null;
  const m = new DOMMatrix(getComputedStyle(el).transform);
  return Math.round(m.m41 || m.m42);
}

/* ── Notifications : les cotes de CarteNotif ── */
const CARTE = "as-attente flex h-[164px] gap-3.5 rounded-2xl bg-white/[0.05] p-3";
const POSTER = "h-[140px] w-[98px] shrink-0 rounded-[10px] bg-white/[0.07]";
/** La liste seule, dans le menu deja la : le compte n'a pas encore repondu (Cloche). */
export const CartesGrises = () => (
  <div data-attente="" aria-busy="true" className="pt-1">
    <div className="mb-3 ml-1 mt-1 h-3.5 w-24 rounded-full bg-white/[0.07]" />
    <div className="space-y-2.5">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className={CARTE} style={{ animationDelay: `${i * 90}ms` }}>
          <span className={POSTER} />
          <span className="flex flex-1 flex-col gap-2.5 pt-1">
            <span className="h-3 w-1/3 rounded-full bg-white/[0.07]" />
            <span className="h-4 w-4/5 rounded-full bg-white/[0.09]" />
            <span className="h-3 w-3/5 rounded-full bg-white/[0.07]" />
          </span>
        </div>
      ))}
    </div>
  </div>
);
const Titre = ({ children }: { children: string }) => <h2 className="flex min-h-[44px] items-center font-outfit text-[28px] font-bold leading-tight">{children}</h2>;
const Cartes = ({ titre }: { titre: string }) => (
  <div data-attente="" className="font-karla">
    <Titre>{titre}</Titre>
    <div className="h-[56px]" />
    <CartesGrises />
  </div>
);

/* ── Parametres ── */
const PUCES = [92, 78, 104, 88, 96, 84];
/** Une section : son titre, puis des lignes avec leur interrupteur. */
const Section = ({ n }: { n: number }) => (
  <div className="py-10">
    <div className="h-5 w-40 rounded-full bg-white/[0.1]" />
    <div className="mt-3 h-3 w-4/5 rounded-full bg-white/[0.06]" />
    <div className="mt-6 divide-y divide-white/5 rounded-xl bg-white/[0.04] px-4 ring-1 ring-white/[0.06]">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="as-attente flex items-center gap-4 py-4" style={{ animationDelay: `${i * 90}ms` }}>
          <span className="flex flex-1 flex-col gap-2.5">
            <span className="h-3.5 w-1/2 rounded-full bg-white/[0.09]" />
            <span className="h-3 w-4/5 rounded-full bg-white/[0.06]" />
          </span>
          <span className="h-6 w-11 shrink-0 rounded-full bg-white/[0.09]" />
        </div>
      ))}
    </div>
  </div>
);
const Sections = () => (
  <div className="divide-y divide-white/10">
    <Section n={2} />
    <Section n={3} />
    <Section n={3} />
  </div>
);
const Puces = ({ className }: { className: string }) => (
  <div className={`flex overflow-hidden border-b border-white/10 px-4 ${className}`}>
    {PUCES.map((w, i) => (
      <span key={i} className="as-attente h-9 shrink-0 rounded-full bg-white/[0.07]" style={{ width: w, animationDelay: `${i * 60}ms` }} />
    ))}
  </div>
);
/** Dans le panneau du PC, memes marges que Reglages. */
export const ReglagesGris = ({ titre }: { titre: string }) => (
  <div data-attente="" aria-busy="true" className="flex min-h-0 flex-1 flex-col overflow-hidden font-karla">
    <div className="shrink-0 px-4 pb-3 pt-4">
      <h2 className="flex min-h-[40px] items-center font-outfit text-[28px] font-bold leading-tight">{titre}</h2>
    </div>
    <Puces className="shrink-0 gap-1.5 pb-3 pt-1" />
    <div className="px-4">
      <Sections />
    </div>
  </div>
);
/** La page des parametres (RouteSkeleton). */
export const PageReglagesGrise = ({ titre, sousTitre }: { titre: string; sousTitre: string }) => (
  <div data-attente="" aria-busy="true" className="min-h-screen bg-primary font-karla text-white">
    <Puces className="fixed inset-x-0 top-0 gap-2 py-2 max-lg:pt-[calc(var(--as-nav-h)+0.5rem)] lg:top-[var(--as-nav-h)] xl:hidden" />
    <div className="mx-auto w-full max-w-screen-md px-4 pt-28 max-xl:pt-36">
      <h1 className="mb-2 text-center text-4xl font-bold">{titre}</h1>
      <p className="mb-12 text-center text-white/60">{sousTitre}</p>
      <Sections />
    </div>
  </div>
);

/* ── Le menu entier, son code encore en route ── */
export const AttentePC = ({ quoi, titre }: { quoi: Quoi; titre: string }) => createPortal(
  <aside className="as-panneau as-panneau-arrive text-white" data-attente-panneau="">
    <div className="as-panneau-boite flex flex-col">
      {quoi === "reglages" ? (
        <ReglagesGris titre={titre} />
      ) : (
        <div className="px-4 pt-4">
          <Cartes titre={titre} />
        </div>
      )}
    </div>
  </aside>,
  document.body,
);

const FEUILLE = "as-sheet as-sheet-fill as-sheet-arrive";
export const AttenteDoigt = ({ titre, onClose }: { titre: string; onClose: () => void }) => createPortal(
  <div className="as-sheet-root" data-open="" style={{ zIndex: 10004 }}>
    <div className="as-sheet-veil" style={{ opacity: 1 }} onClick={onClose} />
    <div className={FEUILLE} data-attente-panneau="">
      <span className="as-sheet-handle" aria-hidden />
      <div className="overflow-hidden px-4 pt-[13px]">
        <Cartes titre={titre} />
      </div>
    </div>
  </div>,
  document.body,
);

/* ── L'app s'ouvre par une alerte ── */
/** Dans le HTML (pages/_document.tsx), avant tout le code du site : le menu gris est la des la premiere
    image, au lieu de l'accueil. Hors de `#__next` : React n'y touche pas. BarreOnglets l'enleve. */
export const ID_PREMIERE = "as-attente-alerte";
export const PREMIERE_IMAGE = `(function(){try{if(!/[?&]groupe=/.test(location.search)||!matchMedia("(max-width: 767px), (pointer: coarse)").matches)return;var c="";for(var i=0;i<6;i++)c+='<div class="${CARTE}" style="animation-delay:'+i*90+'ms"><span class="${POSTER}"></span><span class="flex flex-1 flex-col gap-2.5 pt-1"><span class="h-3 w-1/3 rounded-full bg-white/[0.07]"></span><span class="h-4 w-4/5 rounded-full bg-white/[0.09]"></span><span class="h-3 w-3/5 rounded-full bg-white/[0.07]"></span></span></div>';var d=document.createElement("div");d.id="${ID_PREMIERE}";d.className="as-sheet-root text-white";d.setAttribute("data-open","");d.style.zIndex=10004;d.innerHTML='<div class="as-sheet-veil" style="opacity:1"></div><div class="as-sheet as-sheet-fill" data-attente-panneau=""><span class="as-sheet-handle"></span><div class="overflow-hidden px-4 pt-[13px]"><div data-attente="" class="font-karla"><h2 class="flex min-h-[44px] items-center font-outfit text-[28px] font-bold leading-tight">Notifications</h2><div class="h-[56px]"></div><div class="pt-1"><div class="mb-3 ml-1 mt-1 h-3.5 w-24 rounded-full bg-white/[0.07]"></div><div class="space-y-2.5">'+c+'</div></div></div></div></div>';document.body.appendChild(d);d.firstChild.onclick=function(){d.remove()};setTimeout(function(){d.remove()},12000)}catch(e){}})()`;
/** Rend `true` s'il etait la. */
export const premiereImage = () => typeof document !== "undefined" && !!document.getElementById(ID_PREMIERE);
export const enlevePremiere = () => document.getElementById(ID_PREMIERE)?.remove();
