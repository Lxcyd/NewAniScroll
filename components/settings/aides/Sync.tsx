import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { AFFICHE, FRIEREN, TITRE } from "./frieren";
import { LigneListe, Scene, useEtapes } from "./scene";

/** Le nombre change ici, puis chez AniList ; ensuite l'inverse. */
export default function Sync() {
  const touch = useTouchUI();
  const pref = useTitlePref();
  const { n, pret, boite } = useEtapes([1300, 1300, 2200, 1300, 2400]);
  const ici = n === 0 ? 8 : n < 4 ? 9 : 10;
  const la = n < 2 ? 8 : n === 2 ? 9 : 10;
  const versLeBas = n < 3;
  const passe = n === 1 || n === 3;
  const change = "text-xs font-bold uppercase tracking-wider text-white/60";
  return (
    <Scene boite={boite} pret={pret}>
      <div className="absolute inset-x-4 top-3">
        <p className={change}>AniScroll</p>
        <div className={`as-stat-card mt-1.5 overflow-hidden rounded-2xl ring-1 transition-shadow duration-300 ${n === 1 || n === 4 ? "ring-2 ring-action" : "ring-white/[0.07]"}`}>
          <LigneListe entree={{ ...FRIEREN, progress: ici }} />
        </div>
      </div>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className={`absolute left-1/2 h-9 w-9 -translate-x-1/2 text-action transition-[transform,opacity] duration-300 ${touch ? "top-[132px]" : "top-[136px]"} ${passe ? "scale-125" : "opacity-40"} ${versLeBas ? "" : "rotate-180"}`}>
        <path d="M12 4v15M6 13l6 6 6-6" />
      </svg>
      {/* Une ligne de liste chez AniList, a ses couleurs. */}
      <div className="absolute inset-x-4 bottom-4">
        <p className={change}>AniList</p>
        <div className={`mt-1.5 flex items-center gap-4 rounded bg-[#152232] px-3 py-3 text-[15px] text-[#9fadbd] ring-1 transition-shadow duration-300 ${n === 2 || n === 3 ? "ring-2 ring-[#3db4f2]" : "ring-transparent"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={AFFICHE} alt="" className="h-12 w-12 shrink-0 rounded-sm object-cover" />
          <span className="min-w-0 flex-1 truncate font-medium">{pickTitle(TITRE as any, pref)}</span>
          {!touch && <span>9</span>}
          <span className="w-14 text-right tabular-nums text-[#c9d7e3]">{la}/28</span>
          {!touch && <span>TV</span>}
        </div>
      </div>
    </Scene>
  );
}
