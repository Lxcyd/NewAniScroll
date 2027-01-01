import Head from "next/head";
import { useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDownIcon, MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import Tuile from "@/components/playlists/Tuile";
import { deFamille, FAMILLES, image, type Famille } from "@/lib/playlists";
import { cherche } from "@/lib/playlists/recherche";

/** Retenu dans l'onglet : en revenant d'une playlist, sa tuile est la et l'image y retourne (envol.ts). */
const memoire = { q: "", reduites: [] as Famille[] };

/** Les images de la banniere de chaque section, les plus parlantes : au telephone, seulement les quatre premieres. */
const BANDES: Record<Famille, string[]> = {
  genres: ["action", "romance", "scifi", "comedie", "horreur", "sport", "drame", "fantastique"],
  envies: ["rire", "pleurer", "film", "debuter", "court", "pepites", "incont"],
  themes: ["isekai", "samourai", "pirate", "espace", "cyber", "ninja", "cuisine", "magie"],
  studios: ["ghibli", "mappa", "ufotable", "kyoani", "bones", "madhouse", "trigger", "toei"],
  univers: ["onepiece", "naruto", "dragonball", "demonslayer", "jjk", "aot", "mha", "frieren"],
  plateformes: ["crunchyroll", "netflix", "prime", "disney", "adn"],
  epoques: ["a90", "yuyu", "eva", "a00", "naruto", "geass", "a10", "sao"],
};

/** Une categorie : sa banniere en bandes penchees, ses tuiles. Toutes, ou une ligne si on la reduit (Luc, 01/01/2027). */
function Categorie({ f, ouverte, bascule }: { f: Famille; ouverte: boolean; bascule: () => void }) {
  const { t } = useTranslation();
  const l = deFamille(f);
  const pliable = l.length > 4;
  const banniere = (
    <>
      <span className="as-pl-bandes" aria-hidden>
        {BANDES[f].map((cle) => (
          <span key={cle}>
            {/* La meme image que la tuile : rien de plus a telecharger. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image(cle, "t")} alt="" loading={f === "genres" ? "eager" : "lazy"} decoding="async" draggable={false} />
          </span>
        ))}
      </span>
      <span className="as-pl-ban-nom">{t(`playlists.familles.${f}`)}</span>
    </>
  );
  return (
    <section data-rangee={f} data-pliee={(pliable && !ouverte) || undefined}>
      <h2>
        {pliable ? (
          <button type="button" className="as-pl-ban" aria-expanded={ouverte} aria-controls={`liste-${f}`} onClick={bascule}>
            {banniere}
            <span className="as-pl-ban-action">
              <span className="max-sm:sr-only">{t(ouverte ? "playlists.reduire" : "playlists.toutVoir")}</span>
              <ChevronDownIcon className="h-5 w-5" strokeWidth={2.2} aria-hidden />
            </span>
          </button>
        ) : (
          <span className="as-pl-ban">{banniere}</span>
        )}
      </h2>
      <div className="as-tuiles" id={`liste-${f}`}>
        {l.map((p) => (
          <Tuile key={p.cle} p={p} />
        ))}
      </div>
    </section>
  );
}

/** TOUTES LES PLAYLISTS (docs/COMPOSANTS.md) : une recherche, puis les categories depliees, chacune sous sa banniere. */
export default function Playlists() {
  const { t } = useTranslation();
  const [q, setQ] = useState(memoire.q);
  const [reduites, setReduites] = useState(memoire.reduites);
  const champ = useRef<HTMLInputElement>(null);
  const ecrit = (v: string) => setQ((memoire.q = v));
  const bascule = (f: Famille) => setReduites((memoire.reduites = reduites.includes(f) ? reduites.filter((x) => x !== f) : [...reduites, f]));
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
      </main>
      <Footer />
    </>
  );
}
