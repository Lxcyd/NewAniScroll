import type { GetStaticProps } from "next";
import Head from "next/head";
import Link from "next/link";
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import Banniere, { useQuand } from "@/components/sorties/Banniere";
import { ANNEE, parDate, parNote, type Sortie } from "@/lib/sorties";
import { animeHref, useClickTarget } from "@/lib/prefs/clickTarget";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";

const useAvantPeinture = typeof window === "undefined" ? useEffect : useLayoutEffect;

/* Dates et notes relues sur AniList une fois par jour, jamais a la visite. En panne : celles du depot. */
export const getStaticProps: GetStaticProps = async () => {
  const { aJour } = await import("@/lib/sorties/aJour");
  const { l, frais } = await aJour();
  return { props: { sorties: l }, revalidate: frais ? 86_400 : 3_600 };
};

type Tri = "date" | "note";
/** Un mois (1 a 12), 0 : pas encore de mois, `null` : tous. */
type Mois = number | null;
/** Retenu dans l'onglet : on retrouve la page comme on l'a laissee. */
const memoire = { tri: "date" as Tri, mois: null as Mois };

/** TOUTES LES SORTIES DE L'ANNEE (docs/COMPOSANTS.md) : les bannieres a la suite, par mois, par date ou par note. */
export default function Releases({ sorties }: { sorties: Sortie[] }) {
  const { t, i18n } = useTranslation();
  const [tri, setTri] = useState(memoire.tri);
  const [mois, setMois] = useState(memoire.mois);
  const pref = useTitlePref();
  const cible = useClickTarget();
  const quand = useQuand();
  const grille = useRef<HTMLUListElement>(null);
  const avant = useRef<Map<string, DOMRect> | null>(null);

  const lesMois = useMemo(() => [...new Set(sorties.map((s) => s.mois ?? 0))].sort((a, b) => (a || 13) - (b || 13)), [sorties]);
  const l = useMemo(() => sorties.filter((s) => mois === null || (s.mois ?? 0) === mois).sort(tri === "date" ? parDate : parNote), [sorties, mois, tri]);
  const nomMois = (m: number) => {
    if (!m) return t("sorties.sansMois");
    const n = new Date(Date.UTC(ANNEE, m - 1, 1)).toLocaleDateString(i18n.language, { timeZone: "UTC", month: "long" });
    return n[0].toUpperCase() + n.slice(1);
  };
  const cartes = () => [...(grille.current?.children ?? [])] as HTMLElement[];
  const choisit = (fait: () => void) => {
    avant.current = new Map(cartes().map((e) => [e.dataset.id!, e.getBoundingClientRect()]));
    fait();
  };

  /* Chaque banniere glisse de son ancienne place a la nouvelle ; une nouvelle apparait. Lance par un clic :
     joue aussi quand l'ordinateur annonce des animations reduites ; au doigt, ce reglage ne garde que le fondu. */
  useAvantPeinture(() => {
    const places = avant.current;
    avant.current = null;
    if (!places) return;
    const calme = matchMedia("(prefers-reduced-motion: reduce) and (hover: none) and (pointer: coarse)").matches;
    const ici = (r: DOMRect) => r.bottom > -200 && r.top < innerHeight + 200;
    const gestes = cartes().map((e) => [e, places.get(e.dataset.id!), e.getBoundingClientRect()] as const);
    for (const [e, p, q] of gestes) {
      if (!ici(q) && !(p && ici(p))) continue;
      const de: Keyframe = !p || calme ? { opacity: 0, transform: calme ? "none" : "scale(.96)" } : { transform: `translate(${p.left - q.left}px, ${p.top - q.top}px)` };
      e.animate([de, { opacity: 1, transform: "none" }], { duration: p ? 480 : 320, easing: "cubic-bezier(.22,1,.36,1)" });
    }
  }, [l]);

  const titre = t("sorties.titre", { an: ANNEE });
  return (
    <>
      <Head>
        <title>{`${titre} • AniScroll`}</title>
      </Head>
      <Navbar />
      <main className="as-so-page">
        <h1>{titre}</h1>
        <div className="as-so-choix">
          <div className="as-seg scrollbar-hide" role="group" aria-label={t("sorties.mois")}>
            {[null, ...lesMois].map((m) => (
              <button key={String(m)} type="button" data-mois={m ?? "tous"} aria-pressed={mois === m} onClick={() => mois !== m && choisit(() => setMois((memoire.mois = m)))}>
                {m === null ? t("sorties.tous") : nomMois(m)}
              </button>
            ))}
          </div>
          <div className="as-seg" role="group" aria-label={t("playlists.trier")}>
            {(["date", "note"] as const).map((x) => (
              <button key={x} type="button" data-tri={x} aria-pressed={tri === x} onClick={() => tri !== x && choisit(() => setTri((memoire.tri = x)))}>
                {t(`sorties.tri.${x}`)}
              </button>
            ))}
          </div>
        </div>
        {tri === "note" && <p>{t("sorties.noteSous")}</p>}
        <ul ref={grille} className="as-so-grille">
          {l.map((s) => {
            const nom = pickTitle(s.title, pref);
            return (
              <li key={s.id} data-id={s.id}>
                <Link href={animeHref(s.id, cible)} title={nom} aria-label={`${nom}, ${quand(s)}`} prefetch={false} draggable={false}>
                  <Banniere s={s} sur={tri === "note" && s.note ? `★ ${(s.note / 10).toLocaleString(i18n.language, { minimumFractionDigits: 1 })}` : undefined} />
                </Link>
              </li>
            );
          })}
        </ul>
      </main>
      <Footer />
    </>
  );
}
