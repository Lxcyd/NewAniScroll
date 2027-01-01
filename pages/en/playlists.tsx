import Head from "next/head";
import { useMemo, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDownIcon, MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Navbar } from "@/components/shared/NavBar";
import Footer from "@/components/shared/footer";
import Tuile from "@/components/playlists/Tuile";
import { deFamille, FAMILLES, image, playlist, type Famille } from "@/lib/playlists";
import { cherche } from "@/lib/playlists/recherche";

/** Retenu dans l'onglet : en revenant d'une playlist, sa tuile est la et l'image y retourne (envol.ts). */
const memoire = { q: "", reduites: [] as Famille[] };

/** Une bande : une image de tuile (sa cle), une image a part (`b/...`), ou un logo sur la couleur du service. */
type Bande = string | { logo: string; fond: string };
const logo = (cle: string, fond: string): Bande => ({ logo: cle, fond });

/** La couleur de chaque section, et ses bandes : jamais les images des tuiles juste en dessous (Luc, 01/01/2027).
    Au telephone, seulement les quatre premieres. */
const BANNIERES: Record<Famille, { couleur: string; bandes: Bande[] }> = {
  genres: { couleur: "#c93650", bandes: ["jjk", "kaguya", "konosuba", "tokyoghoul", "haikyu", "oshinoko", "geass"] },
  envies: { couleur: "#c4690f", bandes: ["spy", "frieren", "mob", "comix", "onepiece", "steinsgate", "assclass"] },
  themes: { couleur: "#12767f", bandes: ["kenshin", "fairytail", "psychopass", "foodwars", "hellsparadise", "gundam", "abyss"] },
  // Du crayon a la couleur : le metier des studios.
  studios: { couleur: "#5646a6", bandes: ["b/hxh-crayon", "demonslayer", "b/naruto-crayon", "jjk", "b/mha-crayon", "vinland", "b/kaguya-crayon"] },
  univers: { couleur: "#1577b8", bandes: ["sailormoon", "pokemon", "eva", "bluelock", "inuyasha", "yugioh", "bleach"] },
  plateformes: {
    couleur: "#23785c",
    bandes: [logo("crunchyroll", "#1b1b1f"), logo("netflix", "#0b0b0b"), logo("prime", "#1377c9"), logo("disney", "#0e2a6b"), logo("adn", "#e9eef5")],
  },
  epoques: { couleur: "#b5461f", bandes: ["dragonball", "slamdunk", "sakura", "naruto", "fma", "aot", "demonslayer"] },
};

/** Une categorie : sa banniere en bandes penchees, ses tuiles. Toutes, ou une ligne si on la reduit (Luc, 01/01/2027). */
function Categorie({ f, ouverte, bascule }: { f: Famille; ouverte: boolean; bascule: () => void }) {
  const { t } = useTranslation();
  const l = deFamille(f);
  const pliable = l.length > 4;
  const banniere = (
    <>
      <span className="as-pl-ban-nom">{t(`playlists.familles.${f}`)}</span>
      <span className={`as-pl-bandes${f === "plateformes" ? " as-pl-logos" : ""}`} aria-hidden>
        <span>
          {BANNIERES[f].bandes.map((b, i) =>
            typeof b === "string" ? (
              <span key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={b.startsWith("b/") ? `/playlists/${b}.webp` : image(b, "t")} alt="" loading={f === "genres" ? "eager" : "lazy"} decoding="async" draggable={false} />
              </span>
            ) : (
              <span key={i} style={{ background: b.fond }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="as-pl-bande-logo" src={`/playlists/${playlist(b.logo).titre.fr[0]}`} alt="" loading="lazy" decoding="async" draggable={false} />
              </span>
            ),
          )}
        </span>
      </span>
    </>
  );
  return (
    <section data-rangee={f} data-pliee={(pliable && !ouverte) || undefined} className="as-pl-bloc" style={{ "--c": BANNIERES[f].couleur } as CSSProperties}>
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
