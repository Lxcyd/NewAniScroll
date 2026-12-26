import { useTranslation } from "react-i18next";
import { BOUTON_LECTEUR, TexteLecteur } from "@/components/settings/FenetreLecteurs";
import Poignee from "@/components/shared/Poignee";
import Toggle from "@/components/shared/Toggle";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { LECTEURS } from "@/lib/prefs/lecteursPref";
import { Scene, Souris, useEtapes } from "./scene";

const IDS = LECTEURS.map((l) => l.id).slice(0, 4);
const APRES = [IDS[2], IDS[0], IDS[1], IDS[3]];

/** Une ligne monte et eteint Auto, puis une autre est interdite. */
export default function Lecteurs() {
  const { t } = useTranslation();
  const touch = useTouchUI();
  const { n, pret, boite } = useEtapes([1500, 500, 1100, 1500, 400, 2800]);
  const interdit = n === 5 ? APRES[2] : null;
  const ordre = n < 2 ? IDS : interdit ? [APRES[0], APRES[1], APRES[3], APRES[2]] : APRES;
  const tenue = n === 1 || n === 2 ? IDS[2] : null;
  const pas = touch ? 72 : 66;
  const l = touch ? 480 : 620;
  const haut = 74;
  return (
    <Scene boite={boite} pret={pret} large={[620, 480]}>
      <div className="absolute inset-x-4 top-1.5 font-karla">
        <Toggle label={t("settings.lecteurs.auto")} checked={n < 2} onChange={() => {}} />
        {IDS.map((id, i) => (
          <div key={id} className="absolute inset-x-0" style={{ top: haut - 6, transform: `translateY(${ordre.indexOf(id) * pas}px)`, transition: "transform .8s cubic-bezier(.22,1,.36,1)", zIndex: tenue === id ? 2 : 1 }}>
            <div className={`as-lm-row !bg-[#15161d] ${tenue === id ? "is-dragging" : ""} ${interdit === id ? "!border-red-400/40 !bg-[#2a151b]" : ""}`}>
              <Poignee label="" onPointerDown={() => {}} onMonte={() => {}} />
              <span className="w-4 shrink-0 text-center text-sm font-bold tabular-nums text-white/50">{interdit === id ? "" : ordre.indexOf(id) + 1}</span>
              <TexteLecteur id={id} />
              <span className={`${BOUTON_LECTEUR} grid place-items-center ${interdit === id ? "bg-white/10 text-white" : "text-white/60"}`}>{t(interdit === id ? "settings.lecteurs.autoriser" : "settings.lecteurs.interdire")}</span>
            </div>
          </div>
        ))}
      </div>
      <Souris x={n < 3 ? 34 : l - 60} y={haut + 32 + (n < 2 ? 2 : n === 2 ? 0 : 2) * pas} appuie={n === 1 || n === 2 || n === 4} />
    </Scene>
  );
}
