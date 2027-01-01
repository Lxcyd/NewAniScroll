import Head from "next/head";
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import { Affiche, Note } from "@/components/home/Cartes";
import { deFamille, image, langue, type AnimePlaylist, type Playlist } from "@/lib/playlists";
import { enVol, ferme, pose, quitte } from "@/lib/playlists/envol";
import { aUneSuite, depart, suite, type Curseur, type Tri } from "@/lib/playlists/suite";
import { useUnderAsleep } from "@/lib/fiche/popupLinks";
import { useGel } from "@/lib/mobile/gel";
import { useVoileBanniere } from "@/lib/mobile/useVoileBanniere";
import { useNavFondu } from "@/components/anime/v2/CalqueBarre";
import { CLOSE_BTN, X_ICON } from "@/components/fiche/closeButton";
import Tuile, { TitrePlaylist } from "./Tuile";

const useAvantPeinture = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Chaque ordre dit ce qu'il est (Luc, 01/01/2027 : « Notre ordre » ne voulait rien dire). Un univers se regarde dans
    l'ordre de sortie ; le reste commence par les plus connus. */
const TRIS: Tri[] = ["pop", "note", "recents", "sortie"];
const TRIS_UNIVERS: Tri[] = ["sortie", "pop", "note", "recents"];
const trisDe = (p: Playlist) => (p.famille === "univers" ? TRIS_UNIVERS : TRIS);

const POIDS: Record<Tri, (a: AnimePlaylist) => number> = { pop: (a) => -a.pop, note: (a) => -(a.note ?? 0), recents: (a) => -(a.annee ?? 9999), sortie: (a) => a.annee ?? 9999 };
const range = (l: AnimePlaylist[], tri: Tri) => [...l].sort((a, b) => POIDS[tri](a) - POIDS[tri](b));

/** Ce qu'on voit, retenu dans l'onglet : on le retrouve en revenant d'une fiche. `n` : combien avant le dernier « Voir plus ». */
type Vue = { tri: Tri; liste: AnimePlaylist[]; n: number; c: Curseur };
const vues: Record<string, Vue> = {};

/** L'image du haut, son degrade, et l'ombre qui monte quand on defile. */
function Fond({ p, voile }: { p: Playlist; voile?: RefObject<HTMLDivElement> }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="as-pl-image" src={image(p.cle, "g")} alt="" decoding="async" style={{ objectPosition: `${p.cadre[0]}% ${p.cadre[1]}%` }} />
      <div className="as-pl-degrade" />
      <div ref={voile} className="as-hero-voile" />
    </>
  );
}

/** LA PLAYLIST OUVERTE (docs/COMPOSANTS.md) : grande image, titre, puis tous les animes a la suite. */
export default function Ouverte({ p, animes }: { p: Playlist; animes: AnimePlaylist[] }) {
  const { t, i18n } = useTranslation();
  const l = langue(i18n.language);
  const tete = useRef<HTMLDivElement>(null);
  /* `vol` : l'image arrive de la tuile, le reste attend cache. `pose` : il entre. `la` : rien a jouer. */
  const [etat, setEtat] = useState<"vol" | "pose" | "la">(() => (enVol(p.cle) ? "vol" : "la"));
  const tris = trisDe(p);
  const [vue, retient] = useState<Vue>(() => {
    const v = typeof window !== "undefined" && vues[p.cle];
    // Au retour, tout est deja la : rien ne rejoue son arrivee.
    return v ? (vues[p.cle] = { ...v, n: v.liste.length }) : { tri: tris[0], liste: range(animes, tris[0]), n: animes.length, c: depart() };
  });
  const { tri, liste } = vue;
  const setVue = (v: Vue) => retient((vues[p.cle] = v));
  const trie = (k: Tri) => k !== tri && setVue({ tri: k, liste: range(liste, k), n: liste.length, c: depart() });
  const [charge, setCharge] = useState<"" | "oui" | "rate">("");
  const plus = async () => {
    setCharge("oui");
    try {
      const { l: neufs, c } = await suite(p, tri, vue.c, new Set(liste.map((a) => a.id)));
      // Un autre ordre choisi entre-temps : ce qui arrive n'y a plus sa place.
      if ((vues[p.cle] ?? vue) === vue) setVue({ tri, liste: [...liste, ...neufs], n: liste.length, c });
      setCharge("");
    } catch {
      setCharge("rate");
    }
  };
  const voisines = useMemo(() => {
    const f = deFamille(p.famille);
    const i = f.indexOf(p);
    return [...f.slice(i + 1), ...f.slice(0, i)].slice(0, 8);
  }, [p]);

  useAvantPeinture(() => {
    let vivant = true;
    void pose(p, tete.current!, langue(i18n.language))?.then(() => vivant && setEtat("pose"));
    return () => {
      vivant = false;
      quitte(p);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);

  /* L'IMAGE NE BOUGE PAS (Luc, 30/12/2026 : « comme dans le menu d'information de l'anime ») : le contenu
     passe dessus et elle s'eteint. PC : les regles de la fiche (`as-hero-fixe`, globals.css) ; au doigt :
     `sticky`, qu'un <body> a `overflow` decollerait, d'ou la classe. */
  const voile = useRef<HTMLDivElement>(null);
  useVoileBanniere(voile, 340);
  useNavFondu();
  useEffect(() => {
    document.body.classList.add("as-pl-ouverte");
    return () => document.body.classList.remove("as-pl-ouverte");
  }, []);

  const dort = useUnderAsleep();
  const gele = useGel();
  useEffect(() => {
    if (dort || gele) return;
    const echap = (e: KeyboardEvent) => {
      // Une fenetre ouverte par-dessus garde sa touche.
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role=dialog], [data-preview-popup]")) ferme(p);
    };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [p, dort, gele]);

  return (
    <>
      <Head>
        <title>{`${p.nom[l]} • AniScroll`}</title>
        <meta name="description" content={p.phrase[l]} />
        <meta property="og:title" content={`${p.nom[l]} • AniScroll`} />
        <meta property="og:description" content={p.phrase[l]} />
        <meta property="og:image" content={`https://aniscroll.com${image(p.cle, "g")}`} />
      </Head>
      <Navbar />
      <main className="as-bleed as-pl" data-etat={etat}>
        {/* La croix du site, a la place de celle d'une fiche (docs/COMPOSANTS.md). */}
        <div className="as-fiche-chrome pointer-events-none fixed right-6 z-[60] lg:right-10" style={{ top: "calc(var(--as-nav-h) + 20px)" }}>
          <button type="button" onClick={() => ferme(p)} aria-label={t("common.close")} className={CLOSE_BTN}>
            {X_ICON}
          </button>
        </div>
        <div className="as-pl-fond" aria-hidden>
          <div className="as-hero-fixe as-hero-accueil as-pl-haut">
            <Fond p={p} voile={voile} />
          </div>
        </div>
        {/* PC : le contenu se dissout sous la barre du site, comme sur la fiche (CalqueBarre). */}
        <div className="as-calque-barre as-hero-accueil" aria-hidden>
          <div className="as-pl-haut">
            <Fond p={p} />
          </div>
        </div>
        <div className="as-pl-tete" ref={tete}>
          <h1 className="contents">
            <TitrePlaylist p={p} className="as-pl-titre" ref_="var(--as-pl-ref)" />
          </h1>
          <div className="as-pl-dessous as-pl-entre">
            <p>{p.phrase[l]}</p>
          </div>
        </div>
        <div className="as-pl-barre as-pl-entre">
          <span>{t("playlists.compte", { count: liste.length })}</span>
          <div className="as-seg scrollbar-hide" role="group" aria-label={t("playlists.trier")}>
            {tris.map((k) => (
              <button key={k} type="button" aria-pressed={tri === k} onClick={() => trie(k)}>
                {t(`playlists.tri.${k}`)}
              </button>
            ))}
          </div>
        </div>
        {/* `key` : un nouveau tri repasse les affiches en cascade. */}
        <div className="as-pl-grille" key={tri} data-trie={tri !== tris[0] || undefined}>
          {liste.map((a, i) => (
            <Affiche key={a.id} a={a} className={`as-pl-carte${i >= vue.n ? " as-pl-neuve" : ""}`} style={{ ["--i" as any]: Math.min(i >= vue.n ? i - vue.n : i, 24) }} sur={<Note note={a.note} l={i18n.language} />} sous={a.annee} />
          ))}
        </div>
        {aUneSuite(p) && !vue.c.fini && (
          <div className="as-pl-plus as-pl-entre">
            <button type="button" className="as-bouton" aria-disabled={charge === "oui"} onClick={() => charge !== "oui" && void plus()}>
              {t(charge === "oui" ? "playlists.charge" : "playlists.voirPlus")}
              <ChevronDownIcon className="h-5 w-5" strokeWidth={2.4} aria-hidden />
            </button>
            <p role="status">{charge === "rate" && t("playlists.rate")}</p>
          </div>
        )}
        <section className="as-pl-voisines as-pl-entre" data-rangee="voisines">
          <h2>{t("playlists.voisines")}</h2>
          <div className="as-tuiles">
            {voisines.map((v) => (
              <Tuile key={v.cle} p={v} />
            ))}
          </div>
          <Link href="/en/playlists" className="as-lien-tout">
            {t("playlists.toutes")}
          </Link>
        </section>
      </main>
      <Footer />
    </>
  );
}
