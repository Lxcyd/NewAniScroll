import Head from "next/head";
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useSession } from "next-auth/react";
import { useTranslation } from "react-i18next";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import { Affiche, Note } from "@/components/home/Cartes";
import { deFamille, image, langue, type AnimePlaylist, type Playlist } from "@/lib/playlists";
import { enVol, ferme, pose, quitte } from "@/lib/playlists/envol";
import { gouts, listeProbable, type Gouts } from "@/lib/playlists/gouts";
import { aUneSuite, depart, suite, type Curseur, type Tri } from "@/lib/playlists/suite";
import { useUnderAsleep } from "@/lib/fiche/popupLinks";
import { useGel } from "@/lib/mobile/gel";
import { useVoileBanniere } from "@/lib/mobile/useVoileBanniere";
import { useNavFondu } from "@/components/anime/v2/CalqueBarre";
import { CLOSE_BTN, X_ICON } from "@/components/fiche/closeButton";
import Tuile, { TitrePlaylist } from "./Tuile";

const useAvantPeinture = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** « Pour toi » : notre selection, selon les gouts de celui qui regarde ; les autres, les vrais classements d'AniList
    (Luc, 01/01/2027). Un univers se regarde dans l'ordre de sortie ; ADN, qu'AniList ne connait pas, n'a que nos animes. */
const trisDe = (p: Playlist): Tri[] => (p.famille === "univers" ? ["sortie", "note"] : aUneSuite(p) ? ["toi", "tendances", "note", "recents"] : ["toi", "note", "recents"]);

const POIDS: Record<Tri, (a: AnimePlaylist) => number> = { toi: (a) => -a.pop, tendances: (a) => -a.pop, note: (a) => -(a.note ?? 0), recents: (a) => -(a.annee ?? 9999), sortie: (a) => a.annee ?? 9999 };
const range = (l: AnimePlaylist[], tri: Tri) => [...l].sort((a, b) => POIDS[tri](a) - POIDS[tri](b));

/** Un classement, aussi loin qu'on l'a deroule. `n` : combien avant le dernier « Voir plus » ; `g` : les gouts qui l'ont range. */
type Rang = { liste: AnimePlaylist[]; n: number; c: Curseur; g?: Gouts };
/** Ce qu'on voit, retenu dans l'onglet : on le retrouve en revenant d'une fiche, et un classement deja lu ne se redemande pas. */
type Vue = { tri: Tri; par: Partial<Record<Tri, Rang>> };
const vues: Record<string, Vue> = {};
const rang = (liste: AnimePlaylist[], c = depart(), g?: Gouts): Rang => ({ liste, n: liste.length, c, g });
const ids = (l: AnimePlaylist[]) => new Set(l.map((a) => a.id));
/** Passe ce delai, notre selection s'affiche telle quelle : rien ne change plus sous les yeux. */
const PATIENCE = 2500;
/** Moins que ca a proposer (il a presque tout vu) : autant montrer notre selection. */
const PEU = 6;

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
    if (!v) return { tri: tris[0], par: { [tris[0]]: rang(range(animes, tris[0])) } };
    // Au retour, tout est deja la : rien ne rejoue son arrivee.
    const par = Object.fromEntries(Object.entries(v.par).map(([k, r]) => [k, { ...r, n: r.liste.length }]));
    return (vues[p.cle] = { tri: v.tri, par });
  });
  const { tri } = vue;
  const { liste, n, c: curseur, g } = vue.par[tri]!;
  /** Part toujours de la derniere vue : une reponse peut arriver apres un autre choix. */
  const garde = (k: Tri, r?: Rang, montre = true) => {
    const v = vues[p.cle] ?? vue;
    retient((vues[p.cle] = { tri: montre ? k : v.tri, par: r ? { ...v.par, [k]: r } : v.par }));
  };
  /* `voulu` : le classement demande, tant qu'il n'est pas la. */
  const [voulu, setVoulu] = useState<Tri | null>(null);
  const demande = useRef<Tri | null>(null);
  const [charge, setCharge] = useState<"" | "oui" | "rate" | "haut">("");
  const veut = (k: Tri | null) => setVoulu((demande.current = k));
  const trie = async (k: Tri) => {
    if (k === (voulu ?? tri)) return;
    setAttente(false);
    setCharge("");
    veut(null);
    if (k === tri || vue.par[k]) return garde(k);
    if (!aUneSuite(p) || k === "sortie") return garde(k, rang(range(animes, k)));
    veut(k);
    try {
      const { l: neufs, c } = await suite(p, k, depart(), new Set());
      garde(k, rang(neufs, c), demande.current === k);
      if (demande.current === k) veut(null);
    } catch {
      if (demande.current !== k) return;
      veut(null);
      setCharge("haut");
    }
  };
  const plus = async () => {
    if (tri === "sortie") return;
    setCharge("oui");
    try {
      const { l: neufs, c } = await suite(p, tri, curseur, ids(liste), g);
      garde(tri, { liste: [...liste, ...neufs], n: liste.length, c, g }, false);
      setCharge("");
    } catch {
      setCharge("rate");
    }
  };

  /* POUR TOI : les affiches attendent cachees que les gouts arrivent, le plus souvent pendant le vol de l'image. */
  const { data: session, status } = useSession();
  const compte = session?.user as { name?: string; token?: string } | undefined;
  const [attente, setAttente] = useState(false);
  useAvantPeinture(() => {
    if (tris[0] !== "toi" || vues[p.cle]) return;
    if (!listeProbable() && !compte?.token) return;
    setAttente(true);
    const fin = setTimeout(() => setAttente(false), PATIENCE);
    return () => clearTimeout(fin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, !compte?.token]);
  const attend = useRef(attente);
  attend.current = attente;
  useEffect(() => {
    if (status === "loading" || tris[0] !== "toi" || vues[p.cle]) return;
    let vivant = true;
    void (async () => {
      const g = await gouts(compte);
      if (!g || !vivant) return;
      const { l: neufs, c } = await suite(p, "toi", depart(), new Set(), g, animes.map((a) => a.id));
      if (vivant && attend.current && neufs.length >= PEU) garde("toi", rang(neufs, c, g));
    })()
      .catch(() => {}) // AniList muet : notre selection.
      .finally(() => vivant && setAttente(false));
    return () => {
      vivant = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, status]);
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
              <button key={k} type="button" aria-pressed={(voulu ?? tri) === k} onClick={() => void trie(k)}>
                {t(`playlists.tri.${k === "toi" && !vue.par.toi?.g && !attente ? "selection" : k}`)}
              </button>
            ))}
          </div>
          <p role="status">{charge === "haut" && t("playlists.rate")}</p>
        </div>
        {/* `key` : un nouveau tri repasse les affiches en cascade. */}
        <div className="as-pl-grille" key={tri + !!g} data-trie={tri !== tris[0] || !!g || undefined} data-attente={attente || undefined} data-charge={!!voulu || undefined} aria-busy={attente || !!voulu}>
          {liste.map((a, i) => (
            <Affiche key={a.id} a={a} className={`as-pl-carte${i >= n ? " as-pl-neuve" : ""}`} style={{ ["--i" as any]: Math.min(i >= n ? i - n : i, 24) }} sur={<Note note={a.note} l={i18n.language} />} sous={a.annee} />
          ))}
        </div>
        {aUneSuite(p) && !curseur.fini && !attente && !voulu && (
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
