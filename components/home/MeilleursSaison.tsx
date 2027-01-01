import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { PlayIcon } from "@heroicons/react/24/solid";
import { dejaVenu, vue } from "@/lib/home/homeStore";
import { useTranslatedText } from "@/lib/i18n/useTranslatedText";
import { coverUrl } from "@/lib/images/cover";
import { onFanartError, useFanartSrc } from "@/lib/images/fanartFallback";
import { animeHref, watchHref } from "@/lib/prefs/clickTarget";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { fetchPreview, warmImage } from "@/lib/preview/previewStore";
import { joue } from "@/lib/ui/joue";
import { couleur, fondClip, Note, type Anime } from "./Cartes";
import { useApercu } from "./PourToi";
import { Tete, useImages } from "./Rangee";

/** `large` : image TMDB en 780 px, sinon la banniere d'AniList ; `logo` : le vrai titre dessine, s'il existe. */
export type Classe = Anime & { averageScore?: number | null; episodes?: number | null; logo?: string | null };
export type Saison = { saison: string; annee: number; l: Classe[] };

const useAvantPeinture = typeof window === "undefined" ? useEffect : useLayoutEffect;
const CLE = "meilleurs";

const petite = (a: Classe) => a.large || coverUrl(a.coverImage, "full") || "";
const grande = (a: Classe) => petite(a).replace("/w780/", "/w1280/");
/** Sur toute la largeur d'un grand ecran, 1 280 px sont flous : TMDB a le meme cadrage en 1 920. */
const immense = (a: Classe) => petite(a).replace("/w780/", "/w1920_and_h1080_multi_faces/");
const tailles = (a: Classe) => (immense(a) === petite(a) ? undefined : `${grande(a)} 1280w, ${immense(a)} 1920w`);
/** Au survol : ce que le clic montrera part deja. */
const prepare = (a: Classe) => {
  warmImage(window.innerWidth * window.devicePixelRatio > 1280 ? immense(a) : grande(a));
  warmImage(a.logo);
  void fetchPreview(a.id, false);
};

/** Le chiffre, le logo, le resume et les boutons de l'anime choisi. */
function Texte({ a, rang, actif }: { a: Classe; rang: number; actif: boolean }) {
  const { t, i18n } = useTranslation();
  const nom = pickTitle(a.title, useTitlePref());
  const logo = useFanartSrc(a.logo);
  const [sans, setSans] = useState(false);
  const resume = useTranslatedText(useApercu(a.id, actif)?.description);
  return (
    <>
      {/* Le numero, un trait rose, le logo : une seule ligne (Luc, 30/12/2026, idee n° 2 sur 20). */}
      <div className="as-ms-duo">
        <strong className="as-ms-rang">{rang}</strong>
        <h3 className="as-ms-titre">
          {logo && !sans ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt={nom} decoding="async" draggable={false} onError={(e) => (/fanart/.test(e.currentTarget.src) ? onFanartError(e) : setSans(true))} />
          ) : (
            <span>{nom}</span>
          )}
        </h3>
      </div>
      <p className="as-resume">{resume}</p>
      <p className="as-infos">
        {!!a.episodes && <span>{t("home.nbEpisodes", { count: a.episodes })}</span>}
        <Note note={a.averageScore} l={i18n.language} />
      </p>
      <div className="as-boutons">
        <Link href={watchHref(a.id, 1)} prefetch={false} data-regarder="" className="as-bouton">
          <PlayIcon className="h-5 w-5" />
          {t("home.lancer1")}
        </Link>
        <Link href={animeHref(a.id, "info")} prefetch={false} className="as-bouton as-bouton-doux">
          <InformationCircleIcon className="h-5 w-5" />
          {t("home.plusInfos")}
        </Link>
      </div>
    </>
  );
}

/**
 * LES MEILLEURS DE LA SAISON (docs/COMPOSANTS.md ; Luc, 30/12/2026) : un classement. L'image de l'anime
 * choisi en grand, d'un bord a l'autre de l'ecran, avec le titre dedans ; a droite, une banniere par rang,
 * grise, qui prend ses couleurs. Au clic, son image arrive en fondu avec un leger recul, puis le chiffre et le
 * logo. Rien d'autre ne bouge dans les bannieres.
 */
export default function MeilleursSaison({ saison: s }: { saison: Saison }) {
  const { t, i18n } = useTranslation();
  const pref = useTitlePref();
  const images = useImages();
  const [ici, setIci] = useState(() => (dejaVenu() && s.l[vue.rangees[CLE]] ? vue.rangees[CLE] : 0));
  /** Les images empilees : la derniere apparait par-dessus, puis les autres s'en vont. */
  const [pile, setPile] = useState([{ k: 0, i: ici }]);
  const carte = useRef<HTMLDivElement>(null);
  const une = useRef<HTMLDivElement>(null);
  const fonds = useRef<HTMLDivElement>(null);
  const sens = useRef(1);

  const choisit = (i: number) => {
    if (i === ici) return;
    sens.current = i > ici ? 1 : -1;
    vue.rangees[CLE] = i;
    setIci(i);
    setPile((p) => [...p, { k: p[p.length - 1].k + 1, i }]);
    // Au telephone la liste est sous l'image : on remonte juste assez pour voir l'animation.
    const r = une.current!.getBoundingClientRect();
    if (r.top < -r.height * 0.35) carte.current!.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  // Fondu de cinema (Luc, idee n° 10 sur 15) : l'image apparait en reculant un peu, son texte la suit.
  const { k: derniere } = pile[pile.length - 1];
  useAvantPeinture(() => {
    if (!derniere) return;
    const cadre = fonds.current!.lastElementChild!;
    cadre.firstElementChild!.animate([{ transform: "scale(1.09)" }, { transform: "none" }], { duration: 1300, easing: "cubic-bezier(.22,1,.36,1)" });
    void cadre.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 520, easing: "ease-in-out" }).finished.then(
      () => setPile((p) => p.slice(Math.max(0, p.findIndex((x) => x.k === derniere)))),
      () => {},
    );
    [...une.current!.children].forEach((e, n) => joue(e, n ? { translate: "0 18px" } : { translate: `0 ${50 * sens.current}%` }, 560, n ? 70 + n * 50 : 60));
  }, [derniere]);

  /* L'arrivee, une fois, quand on descend jusqu'a la carte : l'image se pose, le texte monte, les bannieres
     glissent l'une apres l'autre. Elle joue meme si l'appareil coupe les animations (choix de Luc). */
  useAvantPeinture(() => {
    const c = carte.current;
    if (!c || dejaVenu() || c.getBoundingClientRect().top < window.innerHeight) return;
    c.dataset.attend = "";
    let vivant = true;
    const vu = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        vu.disconnect();
        const im = fonds.current!.querySelector("img");
        void Promise.race([im?.decode().catch(() => {}), new Promise((ok) => setTimeout(ok, 700))]).then(() => {
          if (!vivant) return;
          delete c.dataset.attend;
          joue(fonds.current!.lastElementChild!.firstElementChild!, { transform: "scale(1.14)" }, 1300, 0);
          [...une.current!.children].forEach((x, n) => joue(x, { translate: "0 24px" }, 700, 260 + n * 70));
          c.querySelectorAll(".as-ms-liste > li").forEach((x, n) => joue(x, { translate: "46px 0" }, 700, 260 + n * 60));
        });
      },
      { rootMargin: "0px 0px -25% 0px" },
    );
    vu.observe(c);
    return () => {
      vivant = false;
      vu.disconnect();
      delete c.dataset.attend;
    };
  }, []);

  if (s.l.length < 4) return null;
  return (
    <section className="as-section" data-rangee="saison">
      <div ref={carte} className="as-ms">
        <div ref={fonds} className="as-ms-fonds">
          {pile.map(({ k, i }) => (
            <div key={k}>
              {/* L'image de la banniere, deja la, tient la place de la grande. */}
              <div style={{ backgroundColor: couleur(s.l[i]), backgroundImage: images && k ? `url("${petite(s.l[i])}")` : undefined }}>
                {images && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={grande(s.l[i])} srcSet={tailles(s.l[i])} sizes="100vw" alt="" loading={k ? undefined : "lazy"} decoding="async" draggable={false} />
                )}
              </div>
            </div>
          ))}
        </div>
        <Tete
          titre={t("home.meilleursSaison")}
          sous={t("home.selonAnilist", { saison: t(`home.saisons.${s.saison}`), annee: s.annee })}
          lien={`/en/search/anime?season=${s.saison.toLowerCase()}&year=${s.annee}`}
          texteLien={t("home.toutVoir")}
        />
        <div ref={une} className="as-ms-une" key={ici}>
          <Texte a={s.l[ici]} rang={ici + 1} actif={images} />
        </div>
        <ol className="as-ms-liste">
          {s.l.map((a, i) => (
            <li key={a.id}>
              <button
                type="button"
                aria-pressed={i === ici}
                onClick={() => choisit(i)}
                onPointerEnter={(e) => e.pointerType === "mouse" && prepare(a)}
              >
                <span className="as-ms-bande">
                  {images && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={petite(a)} alt="" loading="lazy" decoding="async" draggable={false} />
                  )}
                </span>
                <strong>{i + 1}</strong>
                <span className="as-ms-affiche as-clip-bg" style={fondClip(couleur(a))}>
                  {images && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={coverUrl(a.coverImage, "card") || ""} alt="" loading="lazy" decoding="async" draggable={false} />
                  )}
                </span>
                <b>{pickTitle(a.title, pref)}</b>
                <Note note={a.averageScore} l={i18n.language} />
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
