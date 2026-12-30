import Head from "next/head";
import { useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { ChevronDownIcon, MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import Tuile from "@/components/playlists/Tuile";
import { deFamille, FAMILLES, type Famille } from "@/lib/playlists";
import { cherche } from "@/lib/playlists/recherche";

/** Retenu dans l'onglet : en revenant d'une playlist, sa tuile est la et l'image y retourne (envol.ts). */
const memoire = { q: "", ouvertes: [] as Famille[] };

/** Une categorie : une ligne de tuiles, ou toutes (Luc, 30/12/2026). */
function Categorie({ f, ouverte, bascule }: { f: Famille; ouverte: boolean; bascule: () => void }) {
  const { t } = useTranslation();
  const section = useRef<HTMLElement>(null);
  const l = deFamille(f);
  const pliable = l.length > 4;
  const tete = (
    <>
      <span className="as-pl-cat-nom">{t(`playlists.familles.${f}`)}</span>
      <span className="as-pl-cat-n">{l.length}</span>
    </>
  );
  const action = (
    <span className="as-pl-cat-action">
      {t(ouverte ? "playlists.reduire" : "playlists.toutVoir")}
      <ChevronDownIcon className="h-5 w-5" strokeWidth={2.2} aria-hidden />
    </span>
  );
  // Du bas d'une longue categorie : on revient a son titre, pas au milieu de la suivante.
  const reduit = () => {
    flushSync(bascule);
    section.current?.querySelector<HTMLElement>("h2 button")?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: "start", behavior: "instant" });
  };
  return (
    <section ref={section} id={f} data-rangee={f} data-pliee={(pliable && !ouverte) || undefined}>
      <h2>
        {pliable ? (
          <button type="button" aria-expanded={ouverte} aria-controls={`liste-${f}`} onClick={bascule}>
            {tete}
            {action}
          </button>
        ) : (
          tete
        )}
      </h2>
      <div className="as-tuiles" id={`liste-${f}`}>
        {l.map((p) => (
          <Tuile key={p.cle} p={p} />
        ))}
      </div>
      {pliable && ouverte && (
        <button type="button" className="as-pl-cat-bas" aria-expanded onClick={reduit}>
          {action}
        </button>
      )}
    </section>
  );
}

/** TOUTES LES PLAYLISTS (docs/COMPOSANTS.md) : une recherche, une carte par categorie. */
export default function Playlists() {
  const { t } = useTranslation();
  const [q, setQ] = useState(memoire.q);
  const [ouvertes, setOuvertes] = useState(memoire.ouvertes);
  const champ = useRef<HTMLInputElement>(null);
  const ecrit = (v: string) => setQ((memoire.q = v));
  const bascule = (f: Famille) => setOuvertes((memoire.ouvertes = ouvertes.includes(f) ? ouvertes.filter((x) => x !== f) : [...ouvertes, f]));
  const trouvees = useMemo(() => (q.trim() ? cherche(q, (f) => t(`playlists.familles.${f}`)) : null), [q, t]);
  return (
    <>
      <Head>
        <title>{`${t("playlists.titre")} • AniScroll`}</title>
      </Head>
      <Navbar />
      <main className="as-pl-toutes">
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
        {!trouvees && FAMILLES.map((f) => <Categorie key={f} f={f} ouverte={ouvertes.includes(f)} bascule={() => bascule(f)} />)}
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
      </main>
      <Footer />
    </>
  );
}
