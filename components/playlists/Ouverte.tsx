import CaseRose from "@/components/shared/CaseRose";
import Head from "next/head";
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import PageScrollbar from "@/components/shared/PageScrollbar";
import { Affiche } from "@/components/home/Cartes";
import { deFamille, image, langue, type AnimePlaylist, type Playlist } from "@/lib/playlists";
import { enVol, ferme, pose, quitte } from "@/lib/playlists/envol";
import { aUneSuite, depart, epuise, prepare, suite, type Curseur, type Tri, type TriAnilist } from "@/lib/playlists/suite";
import type { RangsPage } from "@/lib/db/playlistRangs";
import { prechargeAffiches } from "@/lib/images/precharge";
import { whenLoaded } from "@/lib/ui/afterLoad";
import { saveData } from "@/lib/fiche/store";
import { useUnderAsleep } from "@/lib/fiche/popupLinks";
import { useGel } from "@/lib/mobile/gel";
import { useVoileBanniere } from "@/lib/mobile/useVoileBanniere";
import { useNavFondu } from "@/components/anime/v2/CalqueBarre";
import { CLOSE_BTN, X_ICON } from "@/components/fiche/closeButton";
import Tuile, { TitrePlaylist } from "./Tuile";

const useAvantPeinture = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** « Pour toi » : notre selection, la meme pour tous ; les autres, les vrais classements d'AniList
    (Luc, 01/01/2027). Un univers se regarde dans l'ordre de sortie ; ADN, qu'AniList ne connait pas, n'a que nos animes. */
const trisDe = (p: Playlist): Tri[] => (p.famille === "univers" ? ["sortie", "note"] : aUneSuite(p) ? ["toi", "tendances", "note", "recents"] : ["toi", "note", "recents"]);

const POIDS: Record<Tri, (a: AnimePlaylist) => number> = { toi: (a) => -a.pop, tendances: (a) => -a.pop, note: (a) => -(a.note ?? 0), recents: (a) => -(a.annee ?? 9999), sortie: (a) => a.annee ?? 9999 };
const range = (l: AnimePlaylist[], tri: Tri) => [...l].sort((a, b) => POIDS[tri](a) - POIDS[tri](b));

/** Un classement, aussi loin qu'on l'a deroule. `n` : combien avant le dernier « Voir plus ». */
type Rang = { liste: AnimePlaylist[]; n: number; c: Curseur };
/** Ce qu'on voit, retenu dans l'onglet : on le retrouve en revenant d'une fiche, et un classement deja lu ne se redemande pas. */
type Vue = { tri: Tri; par: Partial<Record<Tri, Rang>> };
const vues: Record<string, Vue> = {};
const rang = (liste: AnimePlaylist[], c = depart()): Rang => ({ liste, n: liste.length, c });
const ids = (l: AnimePlaylist[]) => new Set(l.map((a) => a.id));
/** Les ordres deja dans la page (calcules la nuit, lib/db/playlistRangs.ts) ; les autres se demandent au clic. */
function deLaPage(animes: AnimePlaylist[], premier: Tri, rangs?: RangsPage): Vue["par"] {
  const m = new Map([...animes, ...(rangs?.autres ?? [])].map((a) => [a.id, a]));
  const par: Vue["par"] = { [premier]: rang(range(animes, premier)) };
  for (const [k, r] of Object.entries(rangs?.tris ?? {}) as [TriAnilist, NonNullable<RangsPage["tris"][TriAnilist]>][]) {
    const liste = k === "toi" ? range(animes, k) : r.l.map((x) => (typeof x === "number" ? m.get(x)! : { ...m.get(x[0])!, annee: x[1] }));
    par[k] = rang(liste, { ...depart(), fini: r.fini, nuit: !r.fini, bas: liste.at(-1) });
  }
  return par;
}
/** Les affiches qu'on voit en arrivant : autant que la grille en montre a l'ecran. */
const aLEcran = () => [...document.querySelectorAll(".as-pl-grille > *")].filter((e) => e.getBoundingClientRect().top < innerHeight).length;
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
export default function Ouverte({ p, animes, rangs }: { p: Playlist; animes: AnimePlaylist[]; rangs?: RangsPage }) {
  const { t, i18n } = useTranslation();
  const l = langue(i18n.language);
  const tete = useRef<HTMLDivElement>(null);
  /* `vol` : l'image arrive de la tuile, le reste attend cache. `pose` : il entre. `la` : rien a jouer. */
  const [etat, setEtat] = useState<"vol" | "pose" | "la">(() => (enVol(p.cle) ? "vol" : "la"));
  const tris = trisDe(p);
  const [vue, retient] = useState<Vue>(() => {
    const v = typeof window !== "undefined" && vues[p.cle];
    const page = deLaPage(animes, tris[0], rangs);
    if (!v) return { tri: tris[0], par: page };
    // Au retour, tout est deja la : rien ne rejoue son arrivee.
    const par = Object.fromEntries(Object.entries(v.par).map(([k, r]) => [k, { ...r, n: r.liste.length }]));
    return (vues[p.cle] = { tri: v.tri, par: { ...page, ...par } });
  });
  const { tri } = vue;
  const { liste, n, c: curseur } = vue.par[tri]!;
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
  /* L'ordre qu'on vient de toucher : ses affiches se posent vite (playlists.css). */
  const [touche, setTouche] = useState<Tri | null>(null);
  const trie = async (k: Tri) => {
    if (k === (voulu ?? tri)) return;
    setTouche(k);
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
      const { l: neufs, c } = await suite(p, tri, curseur, ids(liste));
      garde(tri, { liste: [...liste, ...neufs], n: liste.length, c }, false);
      setCharge("");
    } catch {
      setCharge("rate");
    }
  };

  /* Les affiches d'un autre ordre, avant le clic : quand la souris ou le doigt arrive dessus, puis toutes quand la page est calme. */
  const precharge = (k: Tri) => k !== tri && vue.par[k] && prechargeAffiches(vue.par[k]!.liste.slice(0, Math.min(aLEcran() || 9, 16)));
  const avance = useRef(precharge);
  avance.current = precharge;
  useEffect(() => {
    const co = (navigator as any).connection;
    if (etat === "vol" || saveData() || co?.type === "cellular" || /3g/.test(co?.effectiveType ?? "")) return;
    // Au doigt, le premier seulement : une affiche nette pese 220 Ko, et c'est peut-etre un forfait.
    const au = matchMedia("(pointer: coarse)").matches ? 2 : undefined;
    let t = 0;
    let la = true;
    void whenLoaded().then(() => {
      if (la) t = window.setTimeout(() => trisDe(p).slice(1, au).forEach((k) => avance.current(k)), 1500);
    });
    return () => {
      la = false;
      clearTimeout(t);
    };
  }, [p, etat]);
  /* « Voir plus » approche : la suite de cet ordre arrive avant l'appui. */
  const bas = useRef<HTMLDivElement>(null);
  const suiteDeNuit = !!curseur.nuit && tri !== "sortie";
  useEffect(() => {
    if (!suiteDeNuit || !bas.current) return;
    const vu = new IntersectionObserver(([e]) => void (e.isIntersecting && prepare(p.cle, tri as TriAnilist).catch(() => {})), { rootMargin: "600px" });
    vu.observe(bas.current);
    return () => vu.disconnect();
  }, [p, tri, suiteDeNuit]);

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
      <PageScrollbar touch />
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
              <button key={k} type="button" aria-pressed={(voulu ?? tri) === k} onPointerEnter={() => precharge(k)} onClick={() => void trie(k)}>
                {(voulu ?? tri) === k && <CaseRose />}
                {t(`playlists.tri.${k}`)}
              </button>
            ))}
          </div>
          <p role="status">{charge === "haut" && t("playlists.rate")}</p>
        </div>
        {/* `key` : un nouveau tri repasse les affiches en cascade. */}
        <div className="as-pl-grille" key={tri} data-trie={tri !== tris[0] || undefined} data-touche={touche === tri || undefined} data-charge={!!voulu || undefined} aria-busy={!!voulu}>
          {liste.map((a, i) => (
            <Affiche key={a.id} a={a} vite={touche === tri && i < 9} className={`as-pl-carte${i >= n ? " as-pl-neuve" : ""}`} style={{ ["--i" as any]: Math.min(i >= n ? i - n : i, 24) }} sous={a.annee} />
          ))}
        </div>
        {aUneSuite(p) && !epuise(curseur) && !voulu && (
          <div ref={bas} className="as-pl-plus as-pl-entre">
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
