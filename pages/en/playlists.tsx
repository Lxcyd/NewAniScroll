import Head from "next/head";
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";
import { ChevronDownIcon, ClockIcon, GlobeAltIcon, HeartIcon, MagnifyingGlassIcon, PaintBrushIcon, SparklesIcon, TagIcon, TvIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import { ColonneSommaire, PucesSommaire, useSommaire } from "@/components/shared/Sommaire";
import Tuile from "@/components/playlists/Tuile";
import { deFamille, FAMILLES, image, playlist, type Famille } from "@/lib/playlists";
import { glisse } from "@/lib/ui/repli";
import { useColle } from "@/lib/mobile/useColle";
import { gouts } from "@/lib/playlists/gouts";
import { apresChargement } from "@/lib/ui/afterLoad";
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
function Categorie({ f, ouverte, bascule }: { f: Famille; ouverte: boolean; bascule: () => void }) {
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
          <Tuile key={p.cle} p={p} />
        ))}
      </div>
    </section>
  );
}

/** TOUTES LES PLAYLISTS (docs/COMPOSANTS.md) : une recherche, puis les categories depliees, chacune sous sa banniere, et un sommaire. */
export default function Playlists() {
  const { t } = useTranslation();
  /* Les gouts prets d'avance (une demande a AniList par jour) : une playlist s'ouvre alors tout de suite sur « Pour toi ». */
  const { data: session, status } = useSession();
  useEffect(() => {
    if (status !== "loading") void apresChargement().then(() => gouts(session?.user as any)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);
  const [q, setQ] = useState(memoire.q);
  const [reduites, setReduites] = useState(memoire.reduites);
  const champ = useRef<HTMLInputElement>(null);
  const ecrit = (v: string) => setQ((memoire.q = v));
  const bascule = (f: Famille) => setReduites((memoire.reduites = reduites.includes(f) ? reduites.filter((x) => x !== f) : [...reduites, f]));
  const trouvees = useMemo(() => (q.trim() ? cherche(q, (f) => t(`playlists.familles.${f}`)) : null), [q, t]);
  const { active, va } = useSommaire(FAMILLES, laSection, undefined, !trouvees);
  const sommaire = { sections: FAMILLES.map((f) => ({ id: f, label: t(`playlists.familles.${f}`), Icon: ICONES[f] })), active, va };
  const barre = useRef<HTMLDivElement>(null);
  useColle(barre);
  return (
    <>
      <Head>
        <title>{`${t("playlists.titre")} • AniScroll`}</title>
      </Head>
      <Navbar />
      <main className="as-pl-toutes">
        {/* Ou l'on est, comme dans les parametres (Luc, 01/01/2027) : une colonne a gauche, ou des puces qui collent en haut. */}
        {!trouvees && <ColonneSommaire {...sommaire} className="as-pl-rail" label={t("playlists.titre")} />}
        <div className="as-pl-corps">
        <div className="as-pl-entete">
          <h1>{t("playlists.titre")}</h1>
          <div className="as-pl-cherche" role="search">
            <MagnifyingGlassIcon className="h-5 w-5" strokeWidth={2.2} aria-hidden />
            <input
              ref={champ}
              type="search"
              value={q}
              onChange={(e) => ecrit(e.target.value)}
              placeholder={t("playlists.rechercher")}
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
        </div>
        <p className="sr-only" role="status">
          {trouvees && t("playlists.resultats", { count: trouvees.length })}
        </p>
        <PucesSommaire {...sommaire} barre={barre} className={`as-pl-puces scrollbar-hide${trouvees ? " hidden" : ""}`} />
        {!trouvees && FAMILLES.map((f) => <Categorie key={f} f={f} ouverte={!reduites.includes(f)} bascule={() => bascule(f)} />)}
        {!!trouvees?.length && (
          <section data-rangee="recherche">
            <h2>
              <span className="as-pl-cat-nom">{t("playlists.resultats", { count: trouvees.length })}</span>
            </h2>
            <div className="as-tuiles">
              {trouvees.map((p) => (
                <Tuile key={p.cle} p={p} />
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
