import { useTranslation } from "react-i18next";
import { Pastilles } from "@/components/settings/Apparence";
import Toggle from "@/components/shared/Toggle";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { ACCENT_PRESETS } from "@/lib/prefs/accentColor";
import { Scene, Souris, useEtapes } from "./scene";

/** Les vrais reglages d'un appareil, a sa couleur (`--brand-primary` ne vaut que dedans). */
function Appareil({ couleur, communs, l, h, z, className, children }: { couleur: string; communs: boolean; l: number; h: number; z: number; className: string; children?: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className={`absolute overflow-hidden border-[5px] border-[#3c3e4a] bg-[#0c0d10] ${className}`} style={{ width: l, height: h, ["--brand-primary" as string]: couleur }}>
      <div className="origin-top-left p-4" style={{ width: (l - 10) / z, transform: `scale(${z})` }}>
        <h2 className="text-xl font-semibold">{t("settings.appearance.title")}</h2>
        <div className="mt-3 rounded-xl bg-white/5 px-4 py-4 ring-1 ring-white/10">
          <div className="text-sm font-medium">{t("settings.theme.accent")}</div>
          <div className="mt-3 flex flex-wrap items-center gap-3"><Pastilles accent={couleur} onChange={() => {}} /></div>
        </div>
        <div className="mt-3 rounded-xl bg-white/5 px-4 ring-1 ring-white/10"><Toggle label={t("auth.communs")} checked={communs} onChange={() => {}} /></div>
        <div className="mt-3 rounded-lg bg-action px-4 py-2.5 text-center text-sm font-bold text-white transition-colors duration-500">{t("anime.play")}</div>
      </div>
      {children}
    </div>
  );
}

const [ROSE, BLEU, , VERT] = ACCENT_PRESETS;
export default function Communs() {
  const { t } = useTranslation();
  const touch = useTouchUI();
  /* Repos, on choisit bleu sur le PC, le telephone suit ; eteint : vert sur le PC, le telephone reste. */
  const { n, pret, boite } = useEtapes([1300, 900, 2300, 1300, 900, 2600]);
  const communs = n < 3;
  const pc = n === 0 ? ROSE : n < 4 ? BLEU : VERT;
  const tel = n < 2 ? ROSE : BLEU;
  const [l, h, z] = touch ? [262, 212, 0.52] : [356, 236, 0.66];
  /* Le centre de la pastille visee, dans l'ecran du PC. */
  const x = (rang: number) => 5 + z * (16 + 16 + rang * 48 + 18);
  return (
    <Scene boite={boite} pret={pret} allume={communs} etiquette={t(communs ? "settings.aide.scene.allume" : "settings.aide.scene.eteint")}>
      <div className={`absolute ${touch ? "left-2 top-14" : "left-4 top-12"}`}>
        <Appareil couleur={pc} communs={communs} l={l} h={h} z={z} className="relative rounded-xl" />
        <span className="mx-auto block h-3 w-16 bg-[#3c3e4a]" />
        <span className="mx-auto block h-1.5 w-32 rounded-full bg-[#3c3e4a]" />
        <Souris x={x(n < 3 ? 1 : 3)} y={5 + z * 118} appuie={n === 1 || n === 4} />
      </div>
      <Appareil couleur={tel} communs={communs} l={touch ? 114 : 148} h={touch ? 226 : 262} z={touch ? 0.4 : 0.52} className={touch ? "right-2 top-12 rounded-2xl" : "right-5 top-9 rounded-3xl"} />
    </Scene>
  );
}
