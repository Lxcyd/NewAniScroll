import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeftIcon } from "@heroicons/react/24/outline";
import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import { Affiche, Note } from "@/components/home/Cartes";
import { deFamille, image, langue, type AnimePlaylist, type Playlist } from "@/lib/playlists";
import { enVol, pose, quitte, vientDe } from "@/lib/playlists/envol";
import { useUnderAsleep } from "@/lib/fiche/popupLinks";
import { useGel } from "@/lib/mobile/gel";
import Tuile, { TitrePlaylist } from "./Tuile";

const useAvantPeinture = typeof window === "undefined" ? useEffect : useLayoutEffect;

const TRIS = ["ordre", "note", "pop", "recents"] as const;
type Tri = (typeof TRIS)[number];
/** Le tri choisi, retenu dans l'onglet : on le retrouve en revenant d'une fiche. */
const choisis: Record<string, Tri> = {};

const range = (l: AnimePlaylist[], tri: Tri) =>
  tri === "ordre" ? l : [...l].sort((a, b) => (tri === "note" ? (b.note ?? 0) - (a.note ?? 0) : tri === "pop" ? b.pop - a.pop : (b.annee ?? 9999) - (a.annee ?? 9999)));

/** LA PLAYLIST OUVERTE (docs/COMPOSANTS.md) : grande image, titre, puis tous les animes a la suite. */
export default function Ouverte({ p, animes }: { p: Playlist; animes: AnimePlaylist[] }) {
  const { t, i18n } = useTranslation();
  const l = langue(i18n.language);
  const router = useRouter();
  const tete = useRef<HTMLDivElement>(null);
  /* `vol` : l'image arrive de la tuile, le reste attend cache. `pose` : il entre. `la` : rien a jouer. */
  const [etat, setEtat] = useState<"vol" | "pose" | "la">(() => (enVol(p.cle) ? "vol" : "la"));
  const [tri, setTri] = useState<Tri>(() => (typeof window !== "undefined" && choisis[p.cle]) || "ordre");
  const liste = useMemo(() => range(animes, tri), [animes, tri]);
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

  const retour = () => (vientDe(p) ? router.back() : void router.push("/en/playlists"));
  const dort = useUnderAsleep();
  const gele = useGel();
  useEffect(() => {
    if (dort || gele) return;
    const echap = (e: KeyboardEvent) => {
      // Une fenetre ouverte par-dessus garde sa touche.
      if (e.key === "Escape" && !e.defaultPrevented && vientDe(p) && !document.querySelector('[role="dialog"], [data-preview-popup]')) router.back();
    };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [p, router, dort, gele]);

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
        <div className="as-pl-tete" ref={tete}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="as-pl-image" src={image(p.cle, "g")} alt="" decoding="async" style={{ objectPosition: `${p.cadre[0]}% ${p.cadre[1]}%` }} />
          <div className="as-pl-degrade" />
          <button type="button" className="as-pl-retour" onClick={retour} aria-label={t("common.back")}>
            <ChevronLeftIcon className="h-6 w-6" strokeWidth={2.2} />
          </button>
          <h1 className="contents">
            <TitrePlaylist p={p} className="as-pl-titre" ref_="var(--as-pl-ref)" />
          </h1>
          <div className="as-pl-dessous as-pl-entre">
            <p>{p.phrase[l]}</p>
          </div>
        </div>
        <div className="as-pl-barre as-pl-entre">
          <span>{t("playlists.compte", { count: animes.length })}</span>
          <div className="as-seg scrollbar-hide" role="group" aria-label={t("playlists.trier")}>
            {TRIS.map((k) => (
              <button key={k} type="button" aria-pressed={tri === k} onClick={() => setTri((choisis[p.cle] = k))}>
                {t(`playlists.tri.${k}`)}
              </button>
            ))}
          </div>
        </div>
        {/* `key` : un nouveau tri repasse les affiches en cascade. */}
        <div className="as-pl-grille" key={tri} data-trie={tri !== "ordre" || undefined}>
          {liste.map((a, i) => (
            <Affiche key={a.id} a={a} className="as-pl-carte" style={{ ["--i" as any]: Math.min(i, 24) }} sur={<Note note={a.note} l={i18n.language} />} sous={a.annee} />
          ))}
        </div>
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
