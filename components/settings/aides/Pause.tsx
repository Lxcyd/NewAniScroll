import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSyncPrefs } from "@/lib/prefs/syncPrefs";
import { AUTRES, FRIEREN } from "./frieren";
import { LigneListe, Scene, useEtapes } from "./scene";

/** Les jours passent sans rien regarder, puis le statut change dans « Ma liste ». */
export default function Pause() {
  const { t } = useTranslation();
  const max = useSyncPrefs().autoPauseDays;
  const { n, pret, boite } = useEtapes([1200, 2600, 3400]);
  const [jours, setJours] = useState(0);
  useEffect(() => {
    if (n === 0) return setJours(0);
    if (n === 2) return setJours(max);
    const debut = performance.now();
    const id = window.setInterval(() => setJours(Math.round(max * Math.min(1, (performance.now() - debut) / 2400))), 60);
    return () => window.clearInterval(id);
  }, [n, max]);
  const enPause = n === 2;
  return (
    <Scene boite={boite} pret={pret} allume={enPause} etiquette={t("settings.aide.scene.sansRegarder", { count: jours })}>
      <div className="as-stat-card absolute inset-x-3 top-12 overflow-hidden rounded-2xl ring-1 ring-white/[0.07]">
        <div className={`transition-colors duration-500 ${enPause ? "bg-white/[0.07]" : ""}`}><LigneListe entree={{ ...FRIEREN, status: enPause ? "PAUSED" : "CURRENT" }} /></div>
        <LigneListe entree={AUTRES[0]} />
        <LigneListe entree={AUTRES[1]} />
      </div>
    </Scene>
  );
}
