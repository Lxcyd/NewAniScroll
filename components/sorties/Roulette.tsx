import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

/** Hauteur d'une ligne, la meme que dans styles/sorties.css. */
const PAS = 44;
const TOUS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

type Props = {
  ouverte: boolean;
  /** Les mois ou quelque chose sort : la roulette ne s'arrete que sur eux. */
  mois: number[];
  m: number;
  nom: (m: number) => string;
  choisit: (m: number) => void;
  ferme: () => void;
};

/**
 * LA ROULETTE DES MOIS (docs/COMPOSANTS.md ; Luc, 01/01/2027, n° 3 sur 20) : les douze mois tournent sous le
 * bouton, celui du milieu est choisi. Doigt : le defilement du telephone ; molette : un cran, un mois ; clic.
 */
export default function Roulette({ ouverte, mois, m, nom, choisit, ferme }: Props) {
  const { t } = useTranslation();
  const rouleau = useRef<HTMLDivElement>(null);
  /** Le glissement en cours, et le mois ou il va. */
  const image = useRef(0);
  const vers = useRef(m);
  const repos = useRef<ReturnType<typeof setTimeout>>();
  const doigt = useRef(false);

  /* A la main : Chrome ne fait pas glisser `scrollTo` quand l'ordinateur annonce des animations reduites. */
  const vise = (x: number, duree = 280) => {
    const e = rouleau.current!;
    cancelAnimationFrame(image.current);
    clearTimeout(repos.current);
    vers.current = x;
    const de = e.scrollTop;
    const a = (x - 1) * PAS;
    const fin = () => {
      image.current = 0;
      e.scrollTop = a;
      e.style.scrollSnapType = "";
      if (x !== dernier.current.m) dernier.current.choisit(x);
    };
    if (!duree || Math.abs(a - de) < 1) return fin();
    e.style.scrollSnapType = "none";
    const t0 = performance.now();
    const avance = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / duree));
      e.scrollTop = de + (a - de) * (1 - (1 - k) ** 3);
      image.current = k < 1 ? requestAnimationFrame(avance) : 0;
      if (k === 1) fin();
    };
    image.current = requestAnimationFrame(avance);
  };
  const pas = (d: number) => {
    const x = mois[mois.indexOf(vers.current) + d];
    if (x !== undefined) vise(x);
  };
  const dernier = useRef({ m, choisit, pas });
  useLayoutEffect(() => {
    dernier.current = { m, choisit, pas };
  });

  /* Le mois change ailleurs (fleches, glisse) : elle tourne jusqu'a lui. */
  useEffect(() => {
    if (vers.current !== m || !ouverte) vise(m, ouverte ? 280 : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, ouverte]);

  useEffect(() => {
    const e = rouleau.current!;
    let cumul = 0;
    const molette = (w: WheelEvent) => {
      w.preventDefault();
      cumul += w.deltaMode ? w.deltaY * 33 : w.deltaY;
      if (Math.abs(cumul) < 50) return;
      dernier.current.pas(Math.sign(cumul));
      cumul = 0;
    };
    // `passive: false` : React ne sait pas le dire.
    e.addEventListener("wheel", molette, { passive: false });
    return () => {
      e.removeEventListener("wheel", molette);
      cancelAnimationFrame(image.current);
      clearTimeout(repos.current);
    };
  }, []);

  /* Le doigt l'a lancee, elle s'arrete : le mois le plus proche du milieu. */
  const arret = () => {
    clearTimeout(repos.current);
    if (image.current || doigt.current) return;
    repos.current = setTimeout(() => {
      const la = rouleau.current!.scrollTop / PAS + 1;
      vise(mois.reduce((a, b) => (Math.abs(b - la) < Math.abs(a - la) ? b : a)), 160);
    }, 110);
  };
  const clavier = (e: KeyboardEvent) => {
    if (e.key === "Enter") return ferme();
    const d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    pas(d);
  };
  return (
    <div className="as-so-roue" data-ouverte={ouverte || undefined}>
      <div>
        <div className="as-so-rouleau">
          <div
            ref={rouleau}
            role="listbox"
            tabIndex={0}
            aria-label={t("sorties.choisirMois")}
            onScroll={arret}
            onKeyDown={clavier}
            onTouchStart={() => {
              doigt.current = true;
              cancelAnimationFrame(image.current);
              image.current = 0;
              rouleau.current!.style.scrollSnapType = "";
            }}
            onTouchEnd={() => ((doigt.current = false), arret())}
            onTouchCancel={() => ((doigt.current = false), arret())}
          >
            {TOUS.map((x) => (
              // Toucher le mois deja choisi referme la roulette.
              <button key={x} type="button" role="option" tabIndex={-1} data-mois={x} aria-selected={x === m} disabled={!mois.includes(x)} onClick={() => (x === m ? ferme() : vise(x))}>
                {nom(x)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
