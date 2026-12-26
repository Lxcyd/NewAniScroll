import { useTranslation } from "react-i18next";
import { CompactList, DetailedList } from "@/components/anime/v2/Episodes";
import v2 from "@/components/anime/v2/styles.module.css";
import EpisodeLists from "@/components/watch/secondary/episodeLists";
import { DemoSpoilers, usePorteeSpoilers } from "@/lib/prefs/spoilerPrefs";
import { EPISODES, INFO } from "./frieren";
import { Plan, Scene, useEtapes } from "./scene";

const LISTE = { eps: EPISODES, progress: 1, info: INFO, imagePool: [], lang: { vf: () => true, minutes: () => null }, activeAnimeId: 0, otherSeason: false, scrollTop: 0, maxHeight: 300 };
const LIGNES = EPISODES.map((e) => ({ id: e.id, number: e.number })) as any;

/** Trois endroits du site, chacun net puis cache. L'episode 1 est deja vu : « Non vus » le laisse net. */
export default function Spoilers() {
  const { t } = useTranslation();
  const portee = usePorteeSpoilers();
  const { n, pret, boite } = useEtapes([1900, 2900, 1900, 2900, 1900, 2900]);
  const ou = n >> 1;
  const allume = n % 2 === 1;
  const lieu = t(`settings.aide.scene.${["fiche", "compacte", "acote"][ou]}`);
  return (
    <Scene boite={boite} pret={pret} allume={allume} etiquette={`${lieu} · ${t(allume ? "settings.aide.scene.allume" : "settings.aide.scene.eteint")}`}>
      <DemoSpoilers.Provider value={{ on: allume, portee }}>
        <Plan vu={ou === 0} className={`${v2.fiche} overflow-hidden bg-[#0e0e16] px-4 pt-11`}><DetailedList {...LISTE} /></Plan>
        <Plan vu={ou === 1} className={`${v2.fiche} overflow-hidden bg-[#0e0e16] px-4 pt-11`}><CompactList {...LISTE} /></Plan>
        <Plan vu={ou === 2} className="overflow-hidden px-3 pt-11">
          <EpisodeLists demo={{ vus: 1 }} info={INFO} map={EPISODES} episode={LIGNES} providerId="" watchId="demo-2" track={null} dub="" onPick={() => {}} />
        </Plan>
      </DemoSpoilers.Provider>
    </Scene>
  );
}
