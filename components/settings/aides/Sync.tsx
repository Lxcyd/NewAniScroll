import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { AFFICHE, FRIEREN, TITRE } from "./frieren";
import { LigneListe, Scene, useEtapes } from "./scene";
import s from "./sync.module.css";

/** Un nombre qui monte : l'ancien part vers le haut, le nouveau arrive d'en bas. La boucle qui recommence ne s'anime pas. */
function Nombre({ n }: { n: number }) {
  const avant = useRef(n);
  const de = avant.current;
  useEffect(() => {
    avant.current = n;
  }, [n]);
  const monte = n > de;
  return (
    <span key={n} className={monte ? s.saute : "inline-block"}>
      <span className={s.nombre}>
        {monte && <span className={s.sort}>{de}</span>}
        <span className={monte ? s.entre : ""}>{n}</span>
      </span>
    </span>
  );
}

const NOM = "absolute left-0 text-xs font-bold uppercase tracking-wider text-white/60";

/** Le nombre monte ici, le « +1 » descend, il monte chez AniList ; ensuite l'inverse. */
export default function Sync() {
  const { t } = useTranslation();
  const touch = useTouchUI();
  const pref = useTitlePref();
  /* repos | ici +1 | descend | la +1 | la +1 | remonte | ici +1 */
  const { n, pret, boite } = useEtapes([1300, 1300, 800, 2000, 1300, 800, 2400]);
  const ici = n === 0 ? 8 : n < 6 ? 9 : 10;
  const la = n < 3 ? 8 : n === 3 ? 9 : 10;
  const versLeBas = n < 4;
  /** Le « +1 » : en haut ou en bas de l'espace, visible de l'arrivee au depart. */
  const enBas = n === 2 || n === 3 || n === 4;
  const vu = n === 1 || n === 2 || n === 4 || n === 5;
  const passe = n === 2 || n === 5;
  const [debut, fin] = t("profile.blocks.season.progress", { progress: "\u0000", total: 28 }).split("\u0000");
  return (
    <Scene boite={boite} pret={pret}>
      <div className="absolute inset-x-4 bottom-4 top-9 flex flex-col">
        <div className="relative">
          <p className={`${NOM} -top-[22px]`}>AniScroll</p>
          <div data-carte="ici" className={`as-stat-card overflow-hidden rounded-2xl ring-1 transition-shadow duration-300 ${n === 1 || n === 6 ? "ring-2 ring-action" : "ring-white/[0.07]"}`}>
            <LigneListe entree={{ ...FRIEREN, progress: ici }} progres={<>{debut}<Nombre n={ici} />{fin}</>} />
          </div>
        </div>
        {/* L'espace entre les deux cartes : la fleche est en son milieu. */}
        <div className="relative min-h-0 flex-1">
          <svg data-fleche="" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className={`absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 text-action transition-[transform,opacity] duration-300 ${passe ? "scale-125" : "opacity-40"} ${versLeBas ? "" : "rotate-180"}`}>
            <path d="M12 4v16M6 14l6 6 6-6" />
          </svg>
          {/* Pendant le retour au point de depart (n = 0, 3, 6), il est cache : son trajet ne se voit pas. */}
          <span className={`absolute inset-y-1.5 left-1/2 ml-8 transition-opacity duration-200 ${vu ? "" : "opacity-0"}`}>
            <span className={`flex h-full flex-col transition-transform duration-700 ease-in-out ${enBas ? "translate-y-[calc(100%-26px)]" : ""}`}>
              <span className={`flex h-[26px] items-center rounded-full px-2.5 text-sm font-bold text-white transition-colors duration-500 ${enBas ? "bg-[#3db4f2]" : "bg-action"}`}>+1</span>
            </span>
          </span>
          <p className={`${NOM} bottom-1.5`}>AniList</p>
        </div>
        {/* Une ligne de liste chez AniList, a ses couleurs. */}
        <div data-carte="la" className={`flex items-center gap-4 rounded bg-[#152232] px-3 py-3 text-[15px] text-[#9fadbd] ring-1 transition-shadow duration-300 ${n === 3 || n === 4 ? "ring-2 ring-[#3db4f2]" : "ring-transparent"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={AFFICHE} alt="" className="h-12 w-12 shrink-0 rounded-sm object-cover" />
          <span className="min-w-0 flex-1 truncate font-medium">{pickTitle(TITRE as any, pref)}</span>
          {!touch && <span>9</span>}
          <span className="w-14 whitespace-nowrap text-right tabular-nums text-[#c9d7e3]"><Nombre n={la} />/28</span>
          {!touch && <span>TV</span>}
        </div>
      </div>
    </Scene>
  );
}
