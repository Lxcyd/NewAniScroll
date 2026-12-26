import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { DetailedList } from "@/components/anime/v2/Episodes";
import v2 from "@/components/anime/v2/styles.module.css";
import BarreChapitres from "@/components/tele/BarreChapitres";
import { EPISODES, INFO } from "./frieren";
import { Scene, useEtapes } from "./scene";

const DUREE = 1500;
const FIN = 1380;
const SEGMENTS = [{ start: 90, end: 180, type: "op" }, { start: FIN, end: 1470, type: "ed" }];
const LISTE = { eps: [EPISODES[2]], info: INFO, imagePool: [], lang: { vf: () => true, minutes: () => null }, activeAnimeId: 0, otherSeason: false, scrollTop: 0, maxHeight: 98 };

/** L'episode avance ; au debut du generique de fin, sa ligne passe a « Vu ». */
export default function Vu() {
  const { t } = useTranslation();
  const { n, pret, boite } = useEtapes([700, 3300, 3600]);
  const [temps, setTemps] = useState(1050);
  useEffect(() => {
    if (n === 0) return setTemps(1050);
    const [de, a, ms] = n === 1 ? [1050, FIN, 3300] : [FIN, 1465, 3600];
    const debut = performance.now();
    const id = window.setInterval(() => setTemps(de + (a - de) * Math.min(1, (performance.now() - debut) / ms)), 60);
    return () => window.clearInterval(id);
  }, [n]);
  const fini = n === 2;
  return (
    <Scene boite={boite} pret={pret} allume={fini} etiquette={t(fini ? "settings.aide.vu.generique" : "settings.aide.scene.episode")}>
      <div className="absolute inset-x-0 bottom-[106px] top-0 overflow-hidden bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={EPISODES[2].img!} alt="" className={`absolute inset-0 h-full w-full object-cover transition-[filter] duration-700 ${fini ? "brightness-[.35]" : ""}`} />
        <div className="absolute inset-0 bg-[linear-gradient(transparent_45%,rgba(0,0,0,.85))]" />
        <div className="absolute inset-x-5 bottom-2"><BarreChapitres temps={temps} duree={DUREE} segments={SEGMENTS} onCherche={() => {}} /></div>
      </div>
      <div className={`${v2.fiche} absolute inset-x-2 bottom-0 h-[98px]`}><DetailedList {...LISTE} progress={fini ? 3 : 2} /></div>
    </Scene>
  );
}
