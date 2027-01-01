import type { GetStaticProps } from "next";
import Head from "next/head";
import Link from "next/link";
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { Navbar } from "@/components/shared/NavBar";
import BoutonDensite, { useDensite, type Densite } from "@/components/shared/Densite";
import ChampRecherche from "@/components/shared/ChampRecherche";
import Footer from "@/components/shared/footer";
import Banniere, { useQuand } from "@/components/sorties/Banniere";
import Mois from "@/components/sorties/Mois";
import { LES_MOIS } from "@/components/sorties/Roulette";
import { glisseCase } from "@/lib/home/passage";
import { ANNEE, image, parDate, parNote, type Sortie } from "@/lib/sorties";
import { range, retient, type Avant } from "@/lib/sorties/rangement";
import { nu } from "@/lib/utils/nu";
import { useSwipeTabs } from "@/lib/mobile/useSwipeTabs";
import { regrille } from "@/lib/ui/regrille";
import { animeHref, useClickTarget } from "@/lib/prefs/clickTarget";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";

const charge = (l: Sortie[]) => {
  for (const s of l) for (const d of ["b", "l"] as const) new Image().src = image(s, d);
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
const memoire = { cle: "", tri: "date" as Tri, vue: "mois" as Vue, mois: 0, q: "" };

/** TOUTES LES SORTIES DE L'ANNEE (docs/COMPOSANTS.md) : tous en banniere ; un mois a la fois, tous, ou ceux dont le mois est inconnu. La recherche
    regarde toute l'annee : « Tous » s'allume, et choisir un mois l'efface. */
export default function Releases({ sorties, ceMois }: { sorties: Sortie[]; ceMois: number }) {
  const { t, i18n } = useTranslation();
  /** Rien d'annonce ces mois-la : on y va quand meme, la page le dit. */
  const vides = useMemo(() => LES_MOIS.filter((m) => !sorties.some((s) => s.mois === m)), [sorties]);
  const [etat, setEtat] = useState(() => ({ tri: "date" as Tri, vue: "mois" as Vue, mois: ceMois, q: "" }));
  const { tri, mois, q } = etat;
  const mots = nu(q);
  const vue: Vue = mots ? "tous" : etat.vue;
  const pref = useTitlePref();
  const cible = useClickTarget();
  const quand = useQuand();
  const page = useRef<HTMLElement>(null);
  const avant = useRef<{ cartes: Avant; roses: (DOMRect | null)[]; y: number; etat: typeof etat } | null>(null);
  const corps = useRef<HTMLDivElement>(null);
  const vuAvant = useRef("");

  const l = useMemo(() => {
    const noms = (s: Sortie) => [s.title.english, s.title.romaji].map((n) => nu(n ?? ""));
    const garde = (s: Sortie) =>
      mots ? noms(s).some((n) => mots.split(" ").every((m) => n.includes(m)) || n.replace(/ /g, "").includes(mots.replace(/ /g, ""))) : vue === "tous" || (s.mois ?? 0) === (vue === "mois" ? mois : 0);
    return sorties.filter(garde).sort(tri === "date" ? parDate : parNote);
  }, [sorties, vue, mois, tri, mots]);
  const nomMois = (m: number) => {
    const n = new Date(Date.UTC(ANNEE, m - 1, 1)).toLocaleDateString(i18n.language, { timeZone: "UTC", month: "long" });
    return n[0].toUpperCase() + n.slice(1);
  };
  useAvantPeinture(() => {
    const cle = window.history.state?.key ?? "";
    const { cle: la, ...vu } = memoire;
    setEtat((e) => (la && la === cle && vu.mois ? vu : { ...e, mois: new Date().getMonth() + 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* Deux par rangee d'office, trois ou une au bouton (Luc, 01/01/2027). Au telephone : une, ou deux ; trois ne se liraient plus. */
  const [choisie, setDensite] = useDensite("sorties");
  const [etroit, setEtroit] = useState(false);
  useAvantPeinture(() => {
    const mq = window.matchMedia("(max-width: 699px)");
    const lit = () => setEtroit(mq.matches);
    lit();
    mq.addEventListener("change", lit);
    return () => mq.removeEventListener("change", lit);
  }, []);
  const densite = (etroit ? Math.min(choisie ?? 1, 2) : (choisie ?? 2)) as Densite;
  const change = (d: Densite) => regrille(() => [...page.current!.querySelectorAll<HTMLElement>(".as-so-grille > li")], () => flushSync(() => setDensite(d)));
  const pose = (x: Partial<typeof etat>) => {
    const neuf = { ...etat, ...x };
    Object.assign(memoire, neuf, { cle: window.history.state?.key ?? "" });
    setEtat(neuf);
  };
  const roses = (p: HTMLElement) => ["[data-vue]", "[data-tri]"].map((q) => p.querySelector<HTMLElement>(`${q} > .as-seg-rose`));
  const choisit = (y: Partial<typeof etat>) => {
    const p = page.current!;
    // Montrer un mois, ou tout : la recherche est finie.
    const x = y.vue ? { ...y, q: "" } : y;
    if ((Object.keys(x) as (keyof typeof etat)[]).every((k) => x[k] === etat[k])) return;
    avant.current = { cartes: retient(p), roses: roses(p).map((e) => e?.getBoundingClientRect() ?? null), y: scrollY, etat: { ...etat, vue } };
    pose(x);
  };
  /* Au doigt, glisser sur les bannieres change de mois, comme les jours du programme. */
  useSwipeTabs(corps, LES_MOIS.map(String), String(mois), (m) => pose({ mois: +m }), vue === "mois");
  /* La souris ou le doigt s'approche d'un tri : les bannieres du haut se chargent, elles arriveront entieres. */
  const prepare = (x: Tri) => {
    if (x === tri) return;
    charge([...l].sort(x === "date" ? parDate : parNote).slice(0, 12));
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
      // La page a pu remonter entre-temps.
      if (r) glisseCase(e, new DOMRect(r.x, r.y + a.y - scrollY, r.width, r.height));
    });
    const sens = vue === "mois" && a.etat.vue === "mois" ? Math.sign(mois - a.etat.mois) : 0;
    range(p, a.cartes, a.etat.tri !== tri, sens);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [l, tri]);
  /* Les mois voisins se chargent quand la page est calme : ils arrivent entiers. */
  useEffect(() => {
    if (vue !== "mois") return;
    const t = setTimeout(() => {
      for (const m of [mois + 1, mois - 1]) charge(sorties.filter((s) => s.mois === m).sort(tri === "date" ? parDate : parNote).slice(0, 4));
    }, 900);
    return () => clearTimeout(t);
  }, [vue, mois, tri, sorties]);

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
      <main ref={page} className="as-so-page" data-densite={choisie || etroit ? densite : undefined}>
        <h1>{titre}</h1>
        <div className="as-so-choix">
          {/* Deux compartiments, une toute petite vague entre les deux. */}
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
            <Mois vides={vides} m={mois} actif={vue === "mois"} nom={nomMois} choisit={(m) => choisit({ vue: "mois", mois: m })} />
          </div>
          <div className="as-so-droite">
          <ChampRecherche value={q} onChange={(v) => choisit({ q: v })} label={t("sorties.chercher")} className="as-so-cherche" />
          <div className="as-seg as-so-tri" role="group" aria-label={t("playlists.trier")}>
            {(["date", "note"] as const).map((x) => (
              <button key={x} type="button" data-tri={x} aria-pressed={tri === x} onPointerEnter={() => prepare(x)} onClick={() => choisit({ tri: x })}>
                {tri === x && <span className="as-seg-rose" aria-hidden />}
                {t(`sorties.tri.${x}`)}
              </button>
            ))}
          </div>
          <BoutonDensite d={densite} max={etroit ? 2 : 3} onChange={change} label={t(`densite.${densite}`)} className="h-12 w-12" />
          </div>
        </div>
        {tri === "note" && <p>{t("sorties.noteSous")}</p>}
        <div ref={corps} className="as-so-corps">
          {!l.length && (
            <div key={mots ? "q" : mois} data-sortie={mots ? "vide" : `vide${mois}`} className="as-so-vide">
              <h2>{mots ? t("sorties.aucune", { q: q.trim() }) : t("sorties.vide")}</h2>
              {!mots && <p>{t("sorties.videSous", { mois: i18n.language.startsWith("fr") ? nomMois(mois).toLowerCase() : nomMois(mois) })}</p>}
            </div>
          )}
          {!!l.length && grille(l)}
        </div>
      </main>
      <Footer />
    </>
  );
}
