import Head from "next/head";
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { ChevronDownIcon, ClockIcon, GlobeAltIcon, HeartIcon, MagnifyingGlassIcon, PaintBrushIcon, SparklesIcon, TagIcon, TvIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import BoutonDensite, { useDensite, type Densite } from "@/components/shared/Densite";
import { ColonneSommaire, PucesSommaire, useSommaire } from "@/components/shared/Sommaire";
import Tuile from "@/components/playlists/Tuile";
import { deFamille, FAMILLES, image, playlist, type Famille } from "@/lib/playlists";
import { regrille } from "@/lib/ui/regrille";
import { glisse } from "@/lib/ui/repli";
import { useColle } from "@/lib/mobile/useColle";
import { cherche } from "@/lib/playlists/recherche";

/** Retenu dans l'onglet : en revenant d'une playlist, sa tuile est la et l'image y retourne (envol.ts). */
const memoire = { q: "", reduites: [] as Famille[] };

/** Une bande : une image de tuile (sa cle), ou un logo sur la couleur du service. */
type Bande = string | { logo: string; fond: string };
const logo = (cle: string, fond: string): Bande => ({ logo: cle, fond });

/** Les bandes de chaque section : des images de ses tuiles (Luc, 01/01/2027 : « remets les anciennes »), et de vrais logos
    pour Plateformes. Au telephone, seulement les quatre premieres. */
const BANNIERES: Record<Famille, Bande[]> = {
  genres: ["action", "romance", "scifi", "comedie", "horreur", "sport", "drame"],
  envies: ["rire", "pleurer", "film", "debuter", "court", "pepites", "incont"],
  themes: ["isekai", "samourai", "pirate", "espace", "cyber", "ninja", "cuisine"],
  studios: ["ghibli", "mappa", "ufotable", "kyoani", "bones", "madhouse", "trigger"],
  univers: ["onepiece", "naruto", "dragonball", "demonslayer", "jjk", "aot", "mha"],
  plateformes: [logo("crunchyroll", "#1b1b1f"), logo("netflix", "#0b0b0b"), logo("prime", "#1377c9"), logo("disney", "#0e2a6b"), logo("adn", "#e9eef5")],
  epoques: ["a90", "yuyu", "eva", "a00", "naruto", "a20", "a10"],
};

const ICONES: Record<Famille, typeof TagIcon> = {
  genres: TagIcon,
  envies: HeartIcon,
  themes: SparklesIcon,
  studios: PaintBrushIcon,
  univers: GlobeAltIcon,
  plateformes: TvIcon,
  epoques: ClockIcon,
};
const laSection = (f: string) => document.querySelector<HTMLElement>(`.as-pl-bloc[data-rangee="${f}"]`);

/** Une categorie : sa banniere en bandes penchees, puis toutes ses tuiles ; reduite, la banniere seule (Luc, 01/01/2027 : « ca doit
    vraiment tout cacher »). */
function Categorie({ f, ouverte, bascule, densite }: { f: Famille; ouverte: boolean; bascule: () => void; densite: Densite }) {
  const { t } = useTranslation();
  const l = deFamille(f);
  const boite = useRef<HTMLElement>(null), grille = useRef<HTMLDivElement>(null);
  const clic = () => glisse(boite.current!, grille.current!, !ouverte, () => flushSync(bascule));
  const banniere = (
    <>
      <span className="as-pl-ban-nom">{t(`playlists.familles.${f}`)}</span>
      <span className={`as-pl-bandes${f === "plateformes" ? " as-pl-logos" : ""}`} aria-hidden>
        <span>
          {BANNIERES[f].map((b, i) =>
            typeof b === "string" ? (
              <span key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image(b, "t")} alt="" loading={f === "genres" ? "eager" : "lazy"} decoding="async" draggable={false} />
              </span>
            ) : (
              <span key={i} style={{ background: b.fond }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="as-pl-bande-logo" src={`/playlists/${playlist(b.logo).titre.fr[0]}`} alt="" loading="lazy" decoding="async" draggable={false} />
              </span>
            ),
          )}
        </span>
      </span>
    </>
  );
  return (
    <section ref={boite} data-rangee={f} data-pliee={!ouverte || undefined} className="as-pl-bloc">
      <h2>
        <button type="button" className="as-pl-ban" aria-expanded={ouverte} aria-controls={`liste-${f}`} onClick={clic}>
          {banniere}
          <span className="as-pl-ban-action">
            <span className="max-sm:sr-only">{t(ouverte ? "playlists.reduire" : "playlists.toutVoir")}</span>
            <ChevronDownIcon className="h-5 w-5" strokeWidth={2.2} aria-hidden />
          </span>
        </button>
      </h2>
      <div ref={grille} className="as-tuiles" id={`liste-${f}`}>
        {l.map((p) => (
          <Tuile key={p.cle} p={p} densite={densite} />
        ))}
      </div>
    </section>
  );
}

/**
 * LA RECHERCHE ET LA DENSITE SUIVENT LA PAGE (Luc, 01/01/2027) : des que l'en-tete passe sous la barre du haut, elles
 * glissent au-dessus du sommaire de gauche, et y restent ; en remontant, elles reviennent. C'est le MEME element qui
 * change de place : on garde ce qu'on ecrit. Sous 1280 px, pas de colonne : deux boutons entrent dans la barre de puces.
 */
function useOutils(page: React.RefObject<HTMLElement>, place: React.RefObject<HTMLElement>, outils: React.RefObject<HTMLElement>) {
  const [ranges, setRanges] = useState(false);
  useEffect(() => {
    let raf = 0;
    let la = false;
    let premier = true;
    const mesure = () => {
      raf = 0;
      const [m, p, o] = [page.current, place.current, outils.current];
      if (!m || !p || !o) return;
      const barre = parseFloat(getComputedStyle(m).paddingTop) - (window.innerWidth < 1024 ? 78 : 32);
      const v = p.getBoundingClientRect().bottom < barre + 8;
      if (v !== la) {
        la = v;
        const a = o.getBoundingClientRect();
        flushSync(() => setRanges(v));
        const b = o.getBoundingClientRect();
        // Joue aussi en animations reduites : le PC de Luc les annonce.
        if (!premier && Math.abs(a.left - b.left) > 4)
          o.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px)`, width: `${a.width}px` }, { transform: "none", width: `${b.width}px` }], { duration: 460, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
      }
      premier = false;
      // Le pied de page les pousse avec le sommaire, du meme nombre de pixels (ColonneSommaire).
      const nav = m.querySelector<HTMLElement>(".as-pl-rail") ?? o;
      const pied = document.querySelector("footer");
      const trop = la && pied ? (parseFloat(getComputedStyle(nav).top) || 0) + nav.offsetHeight - (pied.getBoundingClientRect().top - 16) : 0;
      o.style.setProperty("--pousse", `-${Math.max(0, trop)}px`);
    };
    const demande = () => {
      raf ||= requestAnimationFrame(mesure);
    };
    demande();
    window.addEventListener("scroll", demande, { passive: true });
    window.addEventListener("resize", demande);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", demande);
      window.removeEventListener("resize", demande);
    };
  }, [page, place, outils]);
  return ranges;
}

/** TOUTES LES PLAYLISTS (docs/COMPOSANTS.md) : une recherche, puis les categories depliees, chacune sous sa banniere, et un sommaire. */
export default function Playlists() {
  const { t } = useTranslation();
  const [q, setQ] = useState(memoire.q);
  const [reduites, setReduites] = useState(memoire.reduites);
  const champ = useRef<HTMLInputElement>(null);
  const ecrit = (v: string) => {
    // Une recherche commencee plus bas : ses resultats se lisent depuis le haut.
    if (!q.trim() && v.trim()) window.scrollTo({ top: 0, behavior: "instant" });
    setQ((memoire.q = v));
  };
  const bascule = (f: Famille) => setReduites((memoire.reduites = reduites.includes(f) ? reduites.filter((x) => x !== f) : [...reduites, f]));
  const trouvees = useMemo(() => (q.trim() ? cherche(q, (f) => t(`playlists.familles.${f}`)) : null), [q, t]);
  const { active, va } = useSommaire(FAMILLES, laSection, undefined, !trouvees);
  const sommaire = { sections: FAMILLES.map((f) => ({ id: f, label: t(`playlists.familles.${f}`), Icon: ICONES[f] })), active, va };
  const barre = useRef<HTMLDivElement>(null);
  useColle(barre);
  const page = useRef<HTMLElement>(null), place = useRef<HTMLDivElement>(null), outils = useRef<HTMLDivElement>(null);
  const ranges = useOutils(page, place, outils);
  const [choisie, setDensite] = useDensite("playlists");
  const densite = choisie ?? 2;
  const change = (d: Densite) => regrille(() => [...page.current!.querySelectorAll<HTMLElement>(".as-tuile")], () => flushSync(() => setDensite(d)));
  const boutonDensite = <BoutonDensite d={densite} onChange={change} label={t(`densite.${densite}`)} className="as-pl-densite" />;
  return (
    <>
      <Head>
        <title>{`${t("playlists.titre")} • AniScroll`}</title>
      </Head>
      <Navbar />
      <main ref={page} className="as-pl-toutes" data-densite={densite} data-ranges={ranges || undefined}>
        {/* Ou l'on est, comme dans les parametres (Luc, 01/01/2027) : une colonne a gauche, ou des puces qui collent en haut. */}
        {!trouvees && <ColonneSommaire {...sommaire} className="as-pl-rail" label={t("playlists.titre")} />}
        <div className="as-pl-corps">
        <div className="as-pl-entete">
          <h1>{t("playlists.titre")}</h1>
          <div ref={place} className="as-pl-place">
          <div ref={outils} className="as-pl-outils">
          <div className="as-pl-cherche" role="search">
            <MagnifyingGlassIcon className="h-5 w-5" strokeWidth={2.2} aria-hidden />
            <input
              ref={champ}
              type="search"
              value={q}
              onChange={(e) => ecrit(e.target.value)}
              placeholder={t(ranges ? "playlists.chercher" : "playlists.rechercher")}
              aria-label={t("playlists.rechercher")}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="search"
            />
            {q && (
              <button type="button" aria-label={t("playlists.effacer")} onClick={() => (ecrit(""), champ.current?.focus())}>
                <XMarkIcon className="h-5 w-5" strokeWidth={2.2} aria-hidden />
              </button>
            )}
          </div>
          {boutonDensite}
          </div>
          </div>
        </div>
        <p className="sr-only" role="status">
          {trouvees && t("playlists.resultats", { count: trouvees.length })}
        </p>
        <PucesSommaire
          {...sommaire}
          barre={barre}
          debut={
            ranges && (
              <div className="as-pl-puces-outils">
                <button type="button" aria-label={t("playlists.rechercher")} onClick={() => (window.scrollTo({ top: 0, behavior: "instant" }), champ.current?.focus({ preventScroll: true }))}>
                  <MagnifyingGlassIcon className="h-5 w-5" strokeWidth={2.2} aria-hidden />
                </button>
                {boutonDensite}
              </div>
            )
          }
          className={`as-pl-puces scrollbar-hide${trouvees ? " hidden" : ""}`} />
        {!trouvees && FAMILLES.map((f) => <Categorie key={f} f={f} ouverte={!reduites.includes(f)} bascule={() => bascule(f)} densite={densite} />)}
        {!!trouvees?.length && (
          <section data-rangee="recherche">
            <h2>
              <span className="as-pl-cat-nom">{t("playlists.resultats", { count: trouvees.length })}</span>
            </h2>
            <div className="as-tuiles">
              {trouvees.map((p) => (
                <Tuile key={p.cle} p={p} densite={densite} />
              ))}
            </div>
          </section>
        )}
        {trouvees?.length === 0 && <p className="as-pl-rien">{t("playlists.aucune", { q: q.trim() })}</p>}
        </div>
      </main>
      <Footer />
    </>
  );
}
