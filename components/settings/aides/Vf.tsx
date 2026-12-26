import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { DetailedList } from "@/components/anime/v2/Episodes";
import v2 from "@/components/anime/v2/styles.module.css";
import CarteNotif from "@/components/notifications/CarteNotif";
import { ESSAI } from "@/lib/notifications/essai";
import { useTitlePref } from "@/lib/prefs/titlePref";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { EPISODES, INFO } from "./frieren";
import { Scene, useEtapes } from "./scene";

const LISTE = { eps: [EPISODES[5]], progress: 7, info: INFO, imagePool: [], activeAnimeId: 0, otherSeason: false, scrollTop: 0, maxHeight: 98 };

/** La VF arrive sur l'episode, puis la vraie carte de notification tombe. */
export default function Vf() {
  const { t, i18n } = useTranslation();
  const touch = useTouchUI();
  const pref = useTitlePref();
  const { n, pret, boite } = useEtapes([1500, 1200, 4000]);
  const notif = useMemo(() => ({ ...ESSAI, genre: "episode-vf" as const, langue: "vf" as const, creeLe: Date.now() }), []);
  const la = n === 2;
  return (
    <Scene boite={boite} pret={pret} allume={n > 0} etiquette={t(n > 0 ? "settings.aide.scene.vfLa" : "settings.aide.scene.vfPas")}>
      <svg viewBox="0 0 24 24" fill="currentColor" className="absolute right-4 top-3 h-7 w-7 text-white/80"><path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" /></svg>
      <span className={`absolute right-3 top-2 grid h-[18px] w-[18px] place-items-center rounded-full bg-action text-[11px] font-bold text-white transition-transform duration-300 ${la ? "" : "scale-0"}`}>1</span>
      <div className={`${v2.fiche} absolute inset-x-4 bottom-1 h-[98px]`}><DetailedList {...LISTE} lang={{ vf: () => n > 0, minutes: () => null }} /></div>
      <div className={`absolute left-1/2 top-11 -translate-x-1/2 transition-[transform,opacity] duration-500 ${touch ? "w-[372px]" : "w-[440px]"} ${la ? "" : "-translate-y-10 opacity-0"}`}>
        <CarteNotif notif={notif} langue={i18n.language?.startsWith("fr") ? "fr" : "en"} pref={pref === "en" ? "english" : pref} vite />
      </div>
    </Scene>
  );
}
