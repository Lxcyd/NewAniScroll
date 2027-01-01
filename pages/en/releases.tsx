import type { GetStaticProps } from "next";
import Head from "next/head";
import Link from "next/link";
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import Banniere, { useQuand } from "@/components/sorties/Banniere";
import Mois from "@/components/sorties/Mois";
import { glisseCase } from "@/lib/home/passage";
import { ANNEE, parDate, parNote, type Sortie } from "@/lib/sorties";
import { range, retient, type Avant } from "@/lib/sorties/rangement";
import { useSwipeTabs } from "@/lib/mobile/useSwipeTabs";
import { animeHref, useClickTarget } from "@/lib/prefs/clickTarget";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";

const charge = (l: Sortie[]) => {
  for (const s of l) for (const d of ["b", "l"]) new Image().src = `/sorties/${d}/${s.id}.webp`;
};
const useAvantPeinture = typeof window === "undefined" ? useEffect : useLayoutEffect;

/* Dates et notes relues sur AniList une fois par jour, jamais a la visite. En panne : celles du depot. */
export const getStaticProps: GetStaticProps = async () => {
  const { aJour } = await import("@/lib/sorties/aJour");
  const { l, frais } = await aJour();
  return { props: { sorties: l, ceMois: new Date().getMonth() + 1 }, revalidate: frais ? 86_400 : 3_600 };
};

type Tri = "date" | "note";
/** Un mois (1 a 12), tout, ou ce qui n'a pas encore de mois (`mois` nul). */
type Vue = "tous" | "inconnu" | "mois";
/** Retrouve en revenant d'une fiche (`cle` : l'entree de l'historique). Ouverte a neuf, la page montre le mois ou l'on est. */
const memoire = { cle: "", tri: "date" as Tri, vue: "mois" as Vue, mois: 0 };

/** TOUTES LES SORTIES DE L'ANNEE (docs/COMPOSANTS.md) : les plus attendus, puis les moins connus, tous en banniere ; un mois a la fois, tous, ou ceux dont le mois est inconnu. */
export default function Releases({ sorties, ceMois }: { sorties: Sortie[]; ceMois: number }) {
  const { t, i18n } = useTranslation();
  const compte = useMemo(() => {
    const c = new Map<number, number>();
    for (const s of sorties) c.set(s.mois ?? 0, (c.get(s.mois ?? 0) ?? 0) + 1);
    return c;
  }, [sorties]);
  const lesMois = useMemo(() => [...compte.keys()].filter(Boolean).sort((a, b) => a - b), [compte]);
  /** Rien ce mois-la : le suivant ou il y a quelque chose. */
  const proche = (m: number) => lesMois.find((x) => x >= m) ?? lesMois[0];
  const [etat, setEtat] = useState(() => ({ tri: "date" as Tri, vue: "mois" as Vue, mois: proche(ceMois) }));
  const { tri, vue, mois } = etat;
  const pref = useTitlePref();
  const cible = useClickTarget();
  const quand = useQuand();
  const page = useRef<HTMLElement>(null);
  const avant = useRef<{ cartes: Avant; roses: (DOMRect | null)[]; etat: typeof etat } | null>(null);
  const corps = useRef<HTMLDivElement>(null);
  const vuAvant = useRef("");

  const [l, suite] = useMemo(() => {
    const x = sorties.filter((s) => vue === "tous" || (s.mois ?? 0) === (vue === "mois" ? mois : 0)).sort(tri === "date" ? parDate : parNote);
    return [x.filter((s) => !s.moins), x.filter((s) => s.moins)];
  }, [sorties, vue, mois, tri]);
  const nomMois = (m: number) => {
    const n = new Date(Date.UTC(ANNEE, m - 1, 1)).toLocaleDateString(i18n.language, { timeZone: "UTC", month: "long" });
    return n[0].toUpperCase() + n.slice(1);
  };
  useAvantPeinture(() => {
    const cle = window.history.state?.key ?? "";
    const { cle: la, ...vu } = memoire;
    setEtat((e) => (la && la === cle && lesMois.includes(vu.mois) ? vu : { ...e, mois: proche(new Date().getMonth() + 1) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const pose = (x: Partial<typeof etat>) => {
    const neuf = { ...etat, ...x };
    Object.assign(memoire, neuf, { cle: window.history.state?.key ?? "" });
    setEtat(neuf);
  };
  const roses = (p: HTMLElement) => ["[data-vue]", "[data-tri]"].map((q) => p.querySelector<HTMLElement>(`${q} > .as-seg-rose`));
  const choisit = (x: Partial<typeof etat>) => {
    const p = page.current!;
    if ((Object.keys(x) as (keyof typeof etat)[]).every((k) => x[k] === etat[k])) return;
    avant.current = { cartes: retient(p), roses: roses(p).map((e) => e?.getBoundingClientRect() ?? null), etat };
    pose(x);
  };
  /* Au doigt, glisser sur les bannieres change de mois, comme les jours du programme. */
  useSwipeTabs(corps, lesMois.map(String), String(mois), (m) => pose({ mois: +m }), vue === "mois");
  /* La souris ou le doigt s'approche d'un tri : les bannieres du haut se chargent, elles arriveront entieres. */
  const prepare = (x: Tri) => {
    if (x === tri) return;
    charge([...(l.length ? l : suite)].sort(x === "date" ? parDate : parNote).slice(0, 12));
  };
  useAvantPeinture(() => {
    const a = avant.current;
    avant.current = null;
    const p = page.current;
    if (!p) return;
    // Un autre mois, plus court peut-etre : on le voit depuis son debut.
    const haut = corps.current!.getBoundingClientRect().top;
    if (vuAvant.current !== `${vue}${mois}` && haut < 0) window.scrollBy({ top: p.querySelector(".as-so-choix")!.getBoundingClientRect().top - 90, behavior: "instant" });
    vuAvant.current = `${vue}${mois}`;
    if (!a) return;
    roses(p).forEach((e, i) => {
      const r = a.roses[i];
      // D'une ligne a l'autre (telephone), elle ne glisse pas.
      if (e && r && Math.abs(r.top - e.getBoundingClientRect().top) < 8) glisseCase(e, r);
    });
    const sens = vue === "mois" && a.etat.vue === "mois" ? Math.sign(lesMois.indexOf(mois) - lesMois.indexOf(a.etat.mois)) : 0;
    range(p, a.cartes, a.etat.tri !== tri, sens);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [l, suite, tri]);
  /* Les mois voisins se chargent quand la page est calme : ils arrivent entiers. */
  useEffect(() => {
    if (vue !== "mois") return;
    const t = setTimeout(() => {
      const k = lesMois.indexOf(mois);
      for (const m of [lesMois[k + 1], lesMois[k - 1]]) charge(sorties.filter((s) => m !== undefined && (s.mois ?? 0) === m).sort(tri === "date" ? parDate : parNote).slice(0, 4));
    }, 900);
    return () => clearTimeout(t);
  }, [vue, mois, tri, lesMois, sorties]);

  const grille = (x: Sortie[]) => (
    <ul className="as-so-grille">
      {x.map((s) => {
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
  );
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
          {/* Deux blocs pareils, encore attaches par un joint plus fin. */}
          <div className="as-so-vues" role="group" aria-label={t("sorties.montrer")}>
            <div className="as-seg">
              {(["tous", "inconnu"] as const).map((v) => (
                <button key={v} type="button" data-vue={v} aria-pressed={vue === v} onClick={() => choisit({ vue: v })}>
                  {vue === v && <span className="as-seg-rose" aria-hidden />}
                  {t(v === "tous" ? "sorties.tous" : "sorties.sansMois")}
                </button>
              ))}
            </div>
            <i className="as-so-joint" aria-hidden />
            <div className="as-seg">
              <Mois mois={lesMois} compte={compte} m={mois} actif={vue === "mois"} nom={nomMois} choisit={(m) => choisit({ vue: "mois", mois: m })} />
            </div>
          </div>
          <div className="as-seg as-so-tri" role="group" aria-label={t("playlists.trier")}>
            {(["date", "note"] as const).map((x) => (
              <button key={x} type="button" data-tri={x} aria-pressed={tri === x} onPointerEnter={() => prepare(x)} onClick={() => choisit({ tri: x })}>
                {tri === x && <span className="as-seg-rose" aria-hidden />}
                {t(`sorties.tri.${x}`)}
              </button>
            ))}
          </div>
        </div>
        {tri === "note" && <p>{t("sorties.noteSous")}</p>}
        <div ref={corps} className="as-so-corps">
          {!!l.length && grille(l)}
          {!!suite.length && (
            <section className="as-so-autres">
              <h2>{t(l.length ? "sorties.autres" : "sorties.moinsTitre", { count: suite.length })}</h2>
              {grille(suite)}
            </section>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
