import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import AdaptiveDialog, { DIALOG_PANEL } from "@/components/mobile/AdaptiveDialog";
import Poignee from "@/components/shared/Poignee";
import Toggle from "@/components/shared/Toggle";
import { deplace, useTri } from "@/lib/hooks/useTri";
import { LECTEURS, setLecteurs, SOURCES, useLecteurs } from "@/lib/prefs/lecteursPref";
import SERVERS from "@/lib/servers";
import { serverPerfRankFrozen } from "@/lib/watch/serverPerf";

/** Les lecteurs preferes et interdits (lib/prefs/lecteursPref). Memes lignes et meme geste que le
    gestionnaire de listes du profil (`as-lm-*`, useTri). Tirer une ligne eteint « Auto » tout seul :
    grisees tant qu'il etait allume, les poignees semblaient cassees (26/12/2026, Luc). */
const NOM_LANGUE: Record<string, string> = { vf: "VF", vo: "VOSTFR", multi: "Multi" };

export const BOUTON_LECTEUR = "min-h-[36px] shrink-0 rounded-lg px-3 text-[13px] font-medium transition max-lg:min-h-[44px] disabled:opacity-30";
const lecteur = (id: string) => LECTEURS.find((l) => l.id === id)!;
export const TexteLecteur = ({ id }: { id: string }) => (
  <span className="min-w-0 flex-1">
    <span className="block truncate text-[15px] font-semibold leading-tight">{lecteur(id).nom}</span>
    <span className="block truncate text-xs text-white/50">{lecteur(id).langues.map((l) => NOM_LANGUE[l]).join(" · ")}</span>
  </span>
);

/** L'ordre du site : le meilleur chip de chaque lecteur. */
const rang = (id: string) => Math.min(...(SERVERS as { id: string; speed?: number }[]).filter((s) => SOURCES[s.id] === id).map(serverPerfRankFrozen));

export default function FenetreLecteurs({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const pref = useLecteurs();
  const boite = useRef<HTMLDivElement>(null);
  /** L'ordre neuf, le temps que le reglage suive (cf. useTri). */
  const [attente, setAttente] = useState<string[] | null>(null);
  useEffect(() => setAttente(null), [pref]);

  const range = LECTEURS.map((l) => l.id).sort((a, b) => rang(a) - rang(b));
  const libres = attente ?? range.filter((id) => !pref.interdits.includes(id));
  const classe = (de: number, vers: number) => {
    if (vers < 0 || vers >= libres.length) return;
    const ordre = deplace(libres, de, vers);
    setAttente(ordre);
    setLecteurs({ auto: false, ordre });
  };
  const tri = useTri(boite, classe);


  return (
    <AdaptiveDialog open={open} onClose={onClose} label={t("settings.lecteurs.titre")} sheetTitle={t("settings.lecteurs.titre")} escape panelClassName={DIALOG_PANEL.replace("max-w-sm", "max-w-md")}>
      <div data-fenetre-lecteurs="" className="as-in-sheet font-karla text-white">
        <h3 className="mb-1 text-lg font-semibold max-lg:hidden">{t("settings.lecteurs.titre")}</h3>
        <p className="mb-2 text-sm text-white/60">{t("settings.lecteurs.desc")}</p>
        <Toggle
          label={t("settings.lecteurs.auto")}
          desc={t("settings.lecteurs.autoDesc")}
          checked={pref.auto}
          // Eteint sans ordre garde : on part de celui qu'on voit.
          onChange={(auto) => setLecteurs(auto || pref.ordre.length ? { auto } : { auto, ordre: libres })}
        />
        <div ref={boite} className={`mt-2 flex flex-col gap-2 ${tri.enCours ? "cursor-grabbing select-none" : ""}`}>
          {libres.map((id, i) => (
            <div key={id} data-item="" data-lecteur={id} data-place={i} className="as-lm-item" style={tri.style(i)}>
              <div className={`as-lm-row ${tri.tenue(i) ? "is-dragging" : ""}`}>
                <Poignee label={t("settings.lecteurs.deplacer", { nom: lecteur(id).nom })} onPointerDown={tri.prend(i)} onMonte={(d) => classe(i, i + d)} />
                <span className="w-4 shrink-0 text-center text-sm font-bold tabular-nums text-white/50">{i + 1}</span>
                <TexteLecteur id={id} />
                <button type="button" data-interdit="" disabled={libres.length === 1} onClick={() => setLecteurs({ interdits: [...pref.interdits, id] })} className={`${BOUTON_LECTEUR} text-white/60 hover:bg-red-500/15 hover:text-red-300`}>
                  {t("settings.lecteurs.interdire")}
                </button>
              </div>
            </div>
          ))}
        </div>
        {pref.interdits.length > 0 && (
          <div className="mt-5" data-interdits="">
            <div className="text-sm font-semibold text-red-300/90">{t("settings.lecteurs.interdits")}</div>
            <div className="mb-2 mt-0.5 text-xs text-white/50">{t("settings.lecteurs.interditsDesc")}</div>
            <div className="flex flex-col gap-2">
              {pref.interdits.map((id) => (
                <div key={id} className="flex min-h-[54px] items-center gap-2 rounded-[14px] bg-red-500/[0.07] pl-4 pr-2 ring-1 ring-red-400/20">
                  <TexteLecteur id={id} />
                  <button type="button" data-autorise={id} onClick={() => setLecteurs({ interdits: pref.interdits.filter((x) => x !== id) })} className={`${BOUTON_LECTEUR} bg-white/10 text-white hover:bg-white/15`}>
                    {t("settings.lecteurs.autoriser")}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AdaptiveDialog>
  );
}
