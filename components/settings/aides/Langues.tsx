import { useTranslation } from "react-i18next";
import { CorpsCarte, fondCarte } from "@/components/watch/primary/LangPreferenceModal";
import type { Lang } from "@/lib/prefs/langPref";
import { Scene, Souris, useEtapes } from "./scene";
import { useTouchUI } from "@/lib/mobile/useTouchUI";

const CARTES: Lang[] = ["vf", "vo", "multi"];
const A: Lang[] = ["vf", "vo", "multi"];
const B: Lang[] = ["vo", "vf", "multi"];

/** Les vraies cartes : VOSTFR est tiree a la premiere place, puis revient. */
export default function Langues() {
  const { t } = useTranslation();
  const touch = useTouchUI();
  const { n, pret, boite } = useEtapes([1600, 500, 900, 2600, 500, 900]);
  const ordre = n >= 2 && n < 5 ? B : A;
  const tenue = n === 1 || n === 2 || n === 4 || n === 5;
  const l = touch ? 400 : 560;
  const colonne = (rang: number) => 16 + ((l - 32) / 3) * (rang + 0.5);
  return (
    <Scene boite={boite} pret={pret}>
      <div className="absolute inset-x-4 inset-y-0 flex flex-col justify-center font-karla">
        <div className="mb-2.5 flex gap-3">
          {[1, 2, 3].map((i) => <span key={i} className="flex flex-1 justify-center"><span className="grid h-7 w-7 place-items-center rounded-full bg-white/5 text-sm font-semibold text-white/60 ring-1 ring-white/10">{i}</span></span>)}
        </div>
        <div className="flex items-stretch gap-3">
          {CARTES.map((lang, i) => {
            const pas = ordre.indexOf(lang) - i;
            const prise = tenue && lang === "vo";
            return (
              <div key={lang} className={`flex min-w-0 flex-1 flex-col items-center gap-2 rounded-card p-3 text-center ring-1 ${prise ? "z-10 shadow-poster brightness-110 ring-action" : "ring-white/5"}`} style={{ background: fondCarte(lang), transform: `translateX(calc(${pas * 100}% + ${pas * 12}px)) scale(${prise ? 1.04 : 1})`, transition: "transform .7s cubic-bezier(.2,.8,.2,1)" }}>
                <CorpsCarte lang={lang} />
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-center text-sm font-semibold text-white/75">{t("settings.aide.scene.cherche", { a: { vf: "VF", vo: "VOSTFR", multi: "Multi" }[ordre[0]], b: { vf: "VF", vo: "VOSTFR", multi: "Multi" }[ordre[1]] })}</p>
      </div>
      <Souris x={colonne(ordre.indexOf("vo")) + 20} y={touch ? 180 : 190} appuie={tenue} />
    </Scene>
  );
}
