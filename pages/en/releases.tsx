import type { GetStaticProps } from "next";
import Head from "next/head";
import Link from "next/link";
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import Banniere, { useQuand } from "@/components/sorties/Banniere";
import { Affiche, Note } from "@/components/home/Cartes";
import { glisseCase } from "@/lib/home/passage";
import { ANNEE, parDate, parNote, type Autre, type Sortie } from "@/lib/sorties";
import { range, retient, type Avant } from "@/lib/sorties/rangement";
import { animeHref, useClickTarget } from "@/lib/prefs/clickTarget";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";

const useAvantPeinture = typeof window === "undefined" ? useEffect : useLayoutEffect;

/* Dates et notes relues sur AniList une fois par jour, jamais a la visite. En panne : celles du depot. */
export const getStaticProps: GetStaticProps = async () => {
  const { aJour } = await import("@/lib/sorties/aJour");
  const { l, autres, frais } = await aJour();
  return { props: { sorties: l, autres }, revalidate: frais ? 86_400 : 3_600 };
};

type Tri = "date" | "note";
/** Un mois (1 a 12), 0 : pas encore de mois, `null` : tous. */
type Mois = number | null;
/** Retenu dans l'onglet : on retrouve la page comme on l'a laissee. */
const memoire = { tri: "date" as Tri, mois: null as Mois };

/** TOUTES LES SORTIES DE L'ANNEE (docs/COMPOSANTS.md) : les bannieres a la suite, par mois, par date ou par note, puis l'affiche de tous les autres. */
export default function Releases({ sorties, autres }: { sorties: Sortie[]; autres: Autre[] }) {
  const { t, i18n } = useTranslation();
  const [tri, setTri] = useState(memoire.tri);
  const [mois, setMois] = useState(memoire.mois);
  const pref = useTitlePref();
  const cible = useClickTarget();
  const quand = useQuand();
  const page = useRef<HTMLElement>(null);
  const avant = useRef<{ cartes: Avant; rose: DOMRect | null; tri: Tri } | null>(null);

  const lesMois = useMemo(() => [...new Set([...sorties, ...autres].map((s) => s.mois ?? 0))].sort((a, b) => (a || 13) - (b || 13)), [sorties, autres]);
  const [l, suite] = useMemo(() => {
    const trie = <T extends Sortie | Autre>(x: T[]) => x.filter((s) => mois === null || (s.mois ?? 0) === mois).sort(tri === "date" ? parDate : parNote);
    return [trie(sorties), trie(autres)];
  }, [sorties, autres, mois, tri]);
  const nomMois = (m: number) => {
    if (!m) return t("sorties.sansMois");
    const n = new Date(Date.UTC(ANNEE, m - 1, 1)).toLocaleDateString(i18n.language, { timeZone: "UTC", month: "long" });
    return n[0].toUpperCase() + n.slice(1);
  };
  /** « 10 janvier », « Avril », ou « Mois inconnu ». */
  const jour = (a: Autre) =>
    a.mois && a.jour ? new Date(Date.UTC(ANNEE, a.mois - 1, a.jour)).toLocaleDateString(i18n.language, { timeZone: "UTC", day: "numeric", month: "long" }) : nomMois(a.mois ?? 0);
  const rose = (p: HTMLElement) => p.querySelector<HTMLElement>("[data-tri] > .as-seg-rose");
  const choisit = (fait: () => void) => {
    const p = page.current!;
    avant.current = { cartes: retient(p), rose: rose(p)?.getBoundingClientRect() ?? null, tri };
    fait();
  };
  /* La souris ou le doigt s'approche d'un tri : les bannieres du haut se chargent, elles arriveront entieres. */
  const prepare = (x: Tri) => {
    if (x === tri) return;
    for (const s of [...l].sort(x === "date" ? parDate : parNote).slice(0, 12)) for (const d of ["b", "l"]) new Image().src = `/sorties/${d}/${s.id}.webp`;
  };
  useAvantPeinture(() => {
    const a = avant.current;
    avant.current = null;
    const p = page.current;
    if (!a || !p) return;
    if (a.tri !== tri) glisseCase(rose(p), a.rose);
    range(p, a.cartes, a.tri !== tri);
  }, [l, tri]);

  const titre = t("sorties.titre", { an: ANNEE });
  return (
    <>
      <Head>
        <title>{`${titre} • AniScroll`}</title>
      </Head>
      <Navbar />
      <main ref={page} className="as-so-page">
        <h1>{titre}</h1>
        <div className="as-so-choix">
          <div className="as-seg scrollbar-hide" role="group" aria-label={t("sorties.mois")}>
            {[null, ...lesMois].map((m) => (
              <button key={String(m)} type="button" data-mois={m ?? "tous"} aria-pressed={mois === m} onClick={() => mois !== m && choisit(() => setMois((memoire.mois = m)))}>
                {m === null ? t("sorties.tous") : nomMois(m)}
              </button>
            ))}
          </div>
          <div className="as-seg as-so-tri" role="group" aria-label={t("playlists.trier")}>
            {(["date", "note"] as const).map((x) => (
              <button key={x} type="button" data-tri={x} aria-pressed={tri === x} onPointerEnter={() => prepare(x)} onClick={() => tri !== x && choisit(() => setTri((memoire.tri = x)))}>
                {tri === x && <span className="as-seg-rose" aria-hidden />}
                {t(`sorties.tri.${x}`)}
              </button>
            ))}
          </div>
        </div>
        {tri === "note" && <p>{t("sorties.noteSous")}</p>}
        <ul className="as-so-grille">
          {l.map((s) => {
            const nom = pickTitle(s.title, pref);
            return (
              <li key={s.id} data-id={s.id} data-sortie={s.id}>
                <Link href={animeHref(s.id, cible)} title={nom} aria-label={`${nom}, ${quand(s)}`} prefetch={false} draggable={false}>
                  <Banniere s={s} sur={tri === "note" && s.note ? `★ ${(s.note / 10).toLocaleString(i18n.language, { minimumFractionDigits: 1 })}` : undefined} />
                </Link>
              </li>
            );
          })}
        </ul>
        {!!suite.length && (
          <section className="as-so-autres">
            <h2>{t("sorties.autres", { count: suite.length })}</h2>
            <ul>
              {suite.map((a) => (
                <li key={a.id} data-sortie={a.id}>
                  <Affiche a={a} sur={tri === "note" && <Note note={a.note} l={i18n.language} />} sous={jour(a)} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <Footer />
    </>
  );
}
