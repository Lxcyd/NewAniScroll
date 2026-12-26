import { useTranslation } from "react-i18next";
import v2 from "@/components/anime/v2/styles.module.css";
import { Case, progressText } from "@/components/profile/ProfileList";
import BarreChapitres from "@/components/tele/BarreChapitres";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { AFFICHE, AUTRES, BANNIERE, EPISODES, FRIEREN, LOGO } from "./frieren";
import { Plan, Scene, Souris, useEtapes } from "./scene";

const Lire = ({ className }: { className?: string }) => <svg viewBox="0 0 24 24" fill="currentColor" className={className}><path d="M7 4.5v15l12-7.5z" /></svg>;

/** L'en-tete de la fiche ne sort pas de sa page (Hero.tsx) : refait aux memes mesures, memes images. */
function Fiche({ touch }: { touch: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={`${v2.fiche} absolute inset-0 overflow-hidden bg-[#0e0e16]`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={BANNIERE} alt="" className="absolute inset-x-0 top-0 h-[62%] w-full object-cover [mask-image:linear-gradient(#000_35%,transparent)]" />
      <div className="absolute inset-x-6 bottom-12 flex items-end gap-5">
        <div className={touch ? "w-[108px]" : "w-[128px]"}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={AFFICHE} alt="" className="aspect-[2/3] w-full rounded-xl border border-white/10 object-cover shadow-[0_24px_60px_rgba(0,0,0,.7)]" />
        </div>
        <div className="min-w-0 flex-1 pb-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={LOGO} alt="" className="max-h-20 max-w-[230px] object-contain drop-shadow-[0_8px_20px_rgba(0,0,0,.8)]" />
          <div className="mt-3 flex items-center gap-3 text-[13px] font-semibold text-white/75"><span className="text-[#f6c544]">★ 9.1</span><span>TV</span><span>2023</span><span>28 {t("anime.episodes").toLowerCase()}</span></div>
          <div className="mt-3 inline-flex items-center gap-2.5 rounded-xl bg-action px-4 py-2.5 text-white"><Lire className="h-5 w-5" /><span className="text-sm font-bold">{t("anime.play")} · EP 09</span></div>
        </div>
      </div>
      <div className="absolute inset-x-6 bottom-0 flex gap-5 border-t border-white/10 pt-2.5 text-[13px] font-semibold text-white/50">
        <span className="border-b-2 border-action pb-2.5 text-white">{t("settings.aide.scene.apercu")}</span><span>{t("anime.episodes")}</span><span>{t("settings.aide.scene.personnages")}</span>
      </div>
    </div>
  );
}

export default function Clic() {
  const { t } = useTranslation();
  const touch = useTouchUI();
  const pref = useTitlePref();
  const { n, pret, boite } = useEtapes([1100, 350, 3000, 1100, 350, 3000]);
  const episode = n > 2;
  const ouvert = n % 3 === 2;
  const liste = [AUTRES[0], FRIEREN, AUTRES[1], AUTRES[2]].slice(0, touch ? 3 : 4);
  const l = touch ? 400 : 560;
  return (
    <Scene boite={boite} pret={pret} allume etiquette={t(episode ? "settings.browsing.watchPage" : "settings.browsing.infoPage")}>
      <Plan vu={!ouvert} className={`grid items-center gap-4 px-5 pt-6 ${touch ? "grid-cols-3" : "grid-cols-4"}`}>
        {liste.map((e) => (
          <div key={e.mediaId} className={`transition-transform duration-300 ${e === FRIEREN ? (n % 3 === 1 ? "scale-[.96]" : "scale-[1.04]") : ""}`}>
            <Case entry={e} color="#3b82f6" statusName="" href="#" title={pickTitle(e.title, pref)} progress={progressText(e, t)} touch={touch} eco={false} />
          </div>
        ))}
      </Plan>
      <Plan vu={ouvert && !episode}><Fiche touch={touch} /></Plan>
      <Plan vu={ouvert && episode} className="bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={EPISODES[5].img!} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-[linear-gradient(transparent_55%,rgba(0,0,0,.85))]" />
        <Lire className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 text-white drop-shadow-[0_4px_16px_rgba(0,0,0,.6)]" />
        <div className="absolute inset-x-5 bottom-3">
          <p className="mb-2 text-base font-bold">EP 09</p>
          <BarreChapitres temps={4} duree={1500} segments={[{ start: 90, end: 180, type: "op" }, { start: 1380, end: 1470, type: "ed" }]} onCherche={() => {}} />
        </div>
      </Plan>
      <Souris x={n % 3 === 0 && !pret ? l - 40 : ouvert ? l * 0.62 : l * (touch ? 0.5 : 0.38)} y={ouvert ? 250 : 150} appuie={n % 3 === 1} cache={ouvert} />
    </Scene>
  );
}
