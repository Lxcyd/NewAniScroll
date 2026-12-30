import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  BellIcon,
  CircleStackIcon,
  CursorArrowRaysIcon,
  ListBulletIcon,
  PlayCircleIcon,
  LanguageIcon,
  SwatchIcon,
  TrophyIcon,
  UserCircleIcon,
  ChevronLeftIcon,
} from "@heroicons/react/24/outline";
import AccountSection from "@/components/auth/AccountSection";
import FenetreConfirme from "@/components/auth/Confirme";
import { CLOSE_BTN, X_ICON } from "@/components/fiche/closeButton";
import { usePageBack } from "@/components/fiche/PageCloseButton";
import BoutonPlein from "@/components/notifications/BoutonPlein";
import BarreListe from "@/components/shared/BarreListe";
import { recordFlag } from "@/lib/badges/facts";
import AniList from "./AniList";
import Apparence from "./Apparence";
import Badges from "./Badges";
import Donnees from "./Donnees";
import Langue from "./Langue";
import Lecture from "./Lecture";
import { Fenetres } from "./Lignes";
import MaListe from "./MaListe";
import Navigation from "./Navigation";
import Notifications from "./Notifications";

/**
 * LES REGLAGES, UNE SEULE FOIS : la page /en/settings (telephone, liens directs) et le panneau de
 * droite du PC (`panneau`, components/notifications/PanneauPC) montrent ce composant.
 *
 * Dans le panneau, la liste defile dans sa boite et les sections sont une barre en haut. Les
 * sections se cherchent dans `racine` : « profile » ou « list » existent aussi dans les pages.
 *
 * Une section = un fichier de ce dossier, toutes les lignes viennent de `Lignes.tsx`.
 */

/* Le sommaire, dans l'ordre de la page. `id` : l'ancre de la section. */
type SectionDef = { id: string; labelKey: string; Icon: (p: { className?: string }) => React.ReactNode };

/** Le « A » d'AniList, d'une seule couleur comme les autres icones. */
const LogoAniList = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 41 30" fill="none" aria-hidden="true" className={className}>
    <path fill="currentColor" d="M27.825 21.773V2.977c0-1.077-.613-1.672-1.725-1.672h-3.795c-1.111 0-1.725.595-1.725 1.672v8.927c0 .251 2.5 1.418 2.565 1.665 1.904 7.21.414 12.982-1.392 13.251 2.952.142 3.277 1.517 1.078.578.337-3.848 1.65-3.84 5.422-.142.032.032.774 1.539.82 1.539h8.91c1.113 0 1.726-.594 1.726-1.672v-3.677c0-1.078-.614-1.672-1.725-1.672H27.825z" />
    <path fill="currentColor" d="M12.07 1.306l-9.966 27.49h7.743l1.687-4.756h8.433l1.649 4.755h7.705l-9.929-27.49H12.07zm1.227 16.642l2.415-7.615 2.645 7.615h-5.06z" />
  </svg>
);

const SECTIONS: SectionDef[] = [
  { id: "account", labelKey: "auth.sectionTitle", Icon: UserCircleIcon },
  { id: "sync", labelKey: "settings.sync.title", Icon: LogoAniList },
  { id: "language", labelKey: "language.label", Icon: LanguageIcon },
  { id: "appearance", labelKey: "settings.appearance.title", Icon: SwatchIcon },
  { id: "browsing", labelKey: "settings.browsing.title", Icon: CursorArrowRaysIcon },
  { id: "player", labelKey: "settings.player.title", Icon: PlayCircleIcon },
  { id: "notifications", labelKey: "settings.notif.title", Icon: BellIcon },
  { id: "badges", labelKey: "settings.badges.title", Icon: TrophyIcon },
  { id: "list", labelKey: "settings.maListe.title", Icon: ListBulletIcon },
  { id: "data", labelKey: "settings.donnees.title", Icon: CircleStackIcon },
];

/* Fixed left-rail navigation (Jikan-docs style): pinned to the left edge for
   the full viewport height and does NOT scroll with the page. Highlights the
   section currently in view and
   smooth-scrolls to a section on click. Hidden below 1280 px, where it would
   sit ON TOP of the content (260 px of rail, 48rem of page): the horizontal
   bar takes over. */
const SIDEBAR_WIDTH = 260; // px — kept in sync with the content's left margin

function SettingsNav({
  sections,
  active,
  va,
}: {
  sections: SectionDef[];
  active: string;
  va: (id: string) => void;
}) {
  const { t } = useTranslation();
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const NATURAL_TOP = 176; // top-44 — resting position
    const MARGIN = 16; // breathing room above the footer
    let raf = 0;
    const measure = () => {
      raf = 0;
      const nav = navRef.current;
      if (!nav) return;
      const footer = document.querySelector("footer");
      if (!footer) {
        nav.style.transform = "translateY(0px)";
        return;
      }
      const footerTop = footer.getBoundingClientRect().top;
      // The panel rests at NATURAL_TOP; its bottom sits at NATURAL_TOP +
      // navHeight. Once the footer rises into that zone, shift the whole
      // panel up by exactly the overlap so its bottom tracks the footer
      // 1:1 — perfectly glued to the page as it scrolls.
      const overlap = NATURAL_TOP + nav.offsetHeight - (footerTop - MARGIN);
      nav.style.transform = `translateY(-${Math.max(0, overlap)}px)`;
    };
    // Write the transform straight onto the node every animation frame so the
    // panel moves in lockstep with the page — no React re-render in the loop.
    const update = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    measure();
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <nav
      ref={navRef}
      className="as-settings-rail hidden xl:flex flex-col gap-1 fixed left-[max(1rem,calc((100vw-var(--as-dock,0px)-48rem)/2-20.25rem))] top-44 z-30 overflow-y-auto"
      style={{
        width: SIDEBAR_WIDTH,
        maxHeight: "calc(100vh - 12rem)",
      }}
    >
      {sections.map(({ id, labelKey, Icon }) => {
        const selected = active === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => va(id)}
            className={`flex items-start gap-3 px-3 py-2 rounded-lg text-sm text-left transition-colors ${
              selected ? "text-action" : "text-white/60 hover:text-white hover:bg-white/5"
            }`}
          >
            <Icon className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{t(labelKey)}</span>
          </button>
        );
      })}
    </nav>
  );
}

/* Le meme sommaire, en barre horizontale sous la barre du haut (< xl, la ou le
   rail de gauche est masque). La page compte une quinzaine de sections : sans
   lui, un telephone n'avait que le defilement pour aller aux Notifications.
   La puce active suit la section a l'ecran (meme `active` que le rail) et se
   ramene dans la barre quand elle en sort. */
function SettingsNavMobile({ sections, active, va, panneau }: { sections: SectionDef[]; active: string; va: (id: string) => void; panneau?: boolean }) {
  const { t } = useTranslation();
  const barRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const chip = barRef.current?.querySelector<HTMLElement>(`[data-sec="${active}"]`);
    chip?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [active]);
  return (
    <div
      ref={barRef}
      className={panneau ? "flex shrink-0 gap-1.5 overflow-x-auto scrollbar-hide border-b border-white/10 px-4 pb-3 pt-1" : "as-settings-bar xl:hidden fixed left-0 right-0 top-0 lg:top-[var(--as-nav-h)] z-[895] flex gap-2 overflow-x-auto scrollbar-hide border-b border-white/10 bg-[#0c0d10] px-4 py-2 max-lg:pt-[calc(var(--as-nav-h)+0.5rem)]"}
      data-sections=""
    >
      {!panneau && <SettingsBack />}
      {sections.map(({ id, labelKey, Icon }) => (
        <button
          key={id}
          type="button"
          data-sec={id}
          onClick={() => va(id)}
          // Sur PC, `bg-action/15` ne donne rien et l'anneau vire au bleu (tailwind.config.js).
          style={panneau && active === id ? { background: "color-mix(in srgb, var(--brand-primary, #E94560) 15%, transparent)", ["--tw-ring-color" as string]: "color-mix(in srgb, var(--brand-primary, #E94560) 40%, transparent)" } : undefined}
          className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 min-h-[36px] text-[13px] font-medium ring-1 transition-colors ${
            active === id ? "bg-action/15 text-action ring-action/40" : "text-white/70 ring-white/10"
          }`}
        >
          <Icon className="h-4 w-4" />
          {t(labelKey)}
        </button>
      ))}
    </div>
  );
}

/** Retour, colle au bord de la barre des sections (il n'y a plus de barre du haut
    sous 1024 px). */
function SettingsBack() {
  const { t } = useTranslation();
  const back = usePageBack();
  return (
    <button type="button" onClick={back} aria-label={t("common.back")} className="sticky -left-4 z-10 -my-2 -ml-4 grid shrink-0 place-items-center bg-[#0c0d10] px-2 text-white lg:hidden">
      <ChevronLeftIcon className="h-6 w-6" strokeWidth={2.2} />
    </button>
  );
}

export default function Reglages({ panneau, onClose }: { panneau?: boolean; onClose?: () => void }) {
  const racine = useRef<HTMLDivElement>(null);
  const trouve = (id: string) => racine.current?.querySelector<HTMLElement>(`[id="${id}"]`) ?? null;
  /* La section cliquee reste allumee jusqu'au prochain geste : trop basse, elle ne monterait pas en haut. */
  const cible = useRef<string | null>(null);
  const va = (id: string) => {
    cible.current = id;
    setActiveSection(id);
    trouve(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  /* « Reglages » : simplement ouvrir cette page. `recordFlag` n'ecrit que la
     premiere fois, donc les visites suivantes ne coutent rien -- ni ecriture,
     ni evenement, ni poussee vers le compte (cf. lib/badges/facts.ts). */
  useEffect(() => {
    recordFlag("settings");
  }, []);
  const { t } = useTranslation();

  /* `?focus=<id>` : on arrive d'un lien qui vise UN reglage (ex. la page -18
     bloquee). On y defile, on le met en evidence, on donne le focus a son
     interrupteur. */
  useEffect(() => {
    const id = panneau ? null : new URLSearchParams(window.location.search).get("focus");
    if (!id) return;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`setting-${id}`);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.querySelector("button")?.focus({ preventScroll: true });
      el.animate(
        [
          { backgroundColor: "rgba(233,69,96,.22)", boxShadow: "0 0 0 2px rgba(233,69,96,.75), 0 0 24px rgba(233,69,96,.35)" },
          { backgroundColor: "rgba(233,69,96,.10)", boxShadow: "0 0 0 2px rgba(233,69,96,.45), 0 0 14px rgba(233,69,96,.15)", offset: 0.6 },
          { backgroundColor: "rgba(233,69,96,0)", boxShadow: "0 0 0 2px rgba(233,69,96,0), 0 0 0 rgba(233,69,96,0)" },
        ],
        { duration: 2600, easing: "ease-out" },
      );
    }, 400);
    return () => window.clearTimeout(timer);
  }, [panneau]);

  const [activeSection, setActiveSection] = useState<string>(SECTIONS[0].id);
  /* La derniere section dont le haut a passe un repere, juste sous la barre. Recalcule a chaque
     defilement : un IntersectionObserver ne dit que ce qui CHANGE, et en remontant de deux sections
     l'ancienne restait allumee (26/12/2026, Luc : « AniList alors que j'etais dans Compte »). */
  useEffect(() => {
    const boite = panneau ? racine.current! : document.documentElement;
    let raf = 0;
    const calcule = () => {
      raf = 0;
      if (cible.current) return;
      const els = SECTIONS.map((s) => trouve(s.id)).filter((el): el is HTMLElement => !!el);
      if (!els.length) return;
      const haut = panneau ? boite.getBoundingClientRect().top : 0;
      const hauts = els.map((el) => el.getBoundingClientRect().top - haut);
      let repere = (parseFloat(getComputedStyle(els[0]).scrollMarginTop) || 0) + 48;
      /* Tout en bas, la derniere n'atteint pas le repere : c'est lui qui descend a sa rencontre. */
      const reste = Math.max(0, boite.scrollHeight - boite.clientHeight - boite.scrollTop);
      const manque = hauts[hauts.length - 1] - reste - repere;
      if (manque > reste) repere += manque - reste + 2;
      let i = 0;
      while (i + 1 < els.length && hauts[i + 1] <= repere) i++;
      setActiveSection(els[i].id);
    };
    const demande = () => {
      raf ||= requestAnimationFrame(calcule);
    };
    const libere = () => {
      cible.current = null;
    };
    const defile = panneau ? boite : window;
    defile.addEventListener("scroll", demande, { passive: true });
    window.addEventListener("resize", demande);
    const GESTES = ["wheel", "touchmove", "pointerdown", "keydown"];
    GESTES.forEach((g) => window.addEventListener(g, libere, { passive: true }));
    // Une section qui grandit (compte charge, liste depliee) deplace les suivantes.
    const taille = new ResizeObserver(demande);
    SECTIONS.forEach((s) => { const el = trouve(s.id); if (el) taille.observe(el); });
    demande();
    return () => {
      cancelAnimationFrame(raf);
      taille.disconnect();
      defile.removeEventListener("scroll", demande);
      window.removeEventListener("resize", demande);
      GESTES.forEach((g) => window.removeEventListener(g, libere));
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sections = (
    <div className="divide-y divide-white/10">
      <AccountSection />
      <AniList />
      <Langue />
      <Apparence panneau={panneau} />
      <Navigation />
      <Lecture />
      <Notifications />
      <Badges />
      <MaListe />
      <Donnees />
    </div>
  );

  if (panneau)
    return (
      <>
        <div className="as-plein-large flex shrink-0 items-center gap-2 px-4 pb-3 pt-4 font-karla">
          <h2 className="min-w-0 flex-1 truncate font-outfit text-[28px] font-bold leading-tight">{t("settings.title")}</h2>
          <BoutonPlein />
          <button type="button" data-ferme="" onClick={onClose} aria-label={t("notifications.fermer")} title={t("notifications.fermer")} className={`${CLOSE_BTN} shrink-0`}>
            {X_ICON}
          </button>
        </div>
        <div className="as-reglages-corps relative flex min-h-0 flex-1 flex-col">
        <SettingsNavMobile sections={SECTIONS} active={activeSection} va={va} panneau />
        <div ref={racine} data-defile="" data-reglages="" className="as-settings as-reglages-panneau scrollbar-hide min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-4 pb-6">
          {sections}
        </div>
        <BarreListe />
        </div>
        {/* Hors du panneau : une fenetre s'ouvre au milieu du site. */}
        <Fenetres><FenetreConfirme /></Fenetres>
      </>
    );
  return (
    <>
      <Fenetres><FenetreConfirme /></Fenetres>
      {/* Fixed full-height left rail (desktop). Out of normal flow, so the
          content below is pushed right by a matching margin. */}
      <SettingsNav sections={SECTIONS} active={activeSection} va={va} />
      <SettingsNavMobile sections={SECTIONS} active={activeSection} va={va} />

      <div ref={racine} className="as-settings as-fade-in min-h-screen py-16 md:py-0">
        <div className="max-w-screen-md w-full mx-auto px-4 pt-28 max-xl:pt-36 pb-10">
          <h1 className="mb-6 text-center text-4xl font-bold">{t("settings.title")}</h1>
          {sections}
        </div>
      </div>
    </>
  );
}
