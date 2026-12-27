import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Curseur } from "@/components/shared/Curseur";
import { useTele } from "@/lib/tele/etat";
import { DEFAUT, poseReglages, rgba, useReglages, type ReglagesSousTitres } from "@/lib/tele/reglages";
import { appliqueSousTitres, choisisPiste } from "@/lib/tele/seance";

/** Les sous-titres de la tele : piste, taille, couleur… Chaque geste part aussitot a l'ecran. */
const CONTOUR = "-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 2px 4px #000";
const POLICES = [
  ["sans-serif", "Sans-serif"],
  ["serif", "Serif"],
  ["monospace", "Mono"],
];

export default function SousTitresTele() {
  const { t } = useTranslation();
  const media = useTele((e) => e.media);
  const piste = useTele((e) => e.piste);
  const cap = useTele((e) => e.capacites);
  const via = useTele((e) => e.via);
  const attente = useRef<ReturnType<typeof setTimeout>>();
  const envoye = useRef(0);
  useEffect(() => () => {
    if (attente.current) void appliqueSousTitres();
    clearTimeout(attente.current);
  }, []);
  /* La tele suit PENDANT le geste (Luc, 26/12/2026), la derniere valeur toujours. Par code, chaque
     message passe par notre Worker et se compte : moins souvent. */
  const PAS = via === "code" || via === "compte" ? 250 : 80;
  const pose = (p: Partial<ReglagesSousTitres>) => {
    poseReglages(p);
    if (attente.current) return;
    attente.current = setTimeout(() => {
      attente.current = undefined;
      envoye.current = performance.now();
      void appliqueSousTitres();
    }, Math.max(0, envoye.current + PAS - performance.now()));
  };
  if (!media) return null;
  if (!media.pistes.length)
    return <p className="font-karla text-[15px] leading-relaxed text-white/75">{t(media.incrustes ? "tele.subsBurned" : "tele.subsNone")}</p>;

  return (
    <div className="flex flex-col gap-5 font-karla text-[14.5px] text-white">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("player.subtitles")}>
        {[{ label: t("tele.subsOff"), i: -1 }, ...media.pistes.map((p, i) => ({ label: p.panneaux ? t("tele.signsOnly") : p.label, i }))].map((p) => (
          <button key={p.i} type="button" role="radio" aria-checked={piste === p.i} onClick={() => choisisPiste(p.i)} className={`min-h-[38px] rounded-full px-4 font-bold transition-colors ${piste === p.i ? "bg-white text-[#0e0e16]" : "bg-white/[0.08] hover:bg-white/[0.14]"}`}>
            {p.label}
          </button>
        ))}
      </div>

      {!cap.apparence && <p className="text-[14px] leading-relaxed text-white/60">{t("tele.subsApple")}</p>}
      {cap.apparence && <Apparence pose={pose} />}
    </div>
  );
}

function Apparence({ pose }: { pose: (p: Partial<ReglagesSousTitres>) => void }) {
  const { t } = useTranslation();
  const cap = useTele((e) => e.capacites);
  const r = useReglages();
  return (
    <>
      <div className="grid h-[92px] place-items-center rounded-lg bg-[#3a4256] px-3 text-center">
        <span
          style={{
            fontSize: 17 * (r.taille / 100),
            lineHeight: 1.25,
            color: r.couleur,
            fontFamily: r.police,
            fontWeight: 700,
            background: r.fond ? rgba(r.couleurFond, r.opaciteFond) : undefined,
            padding: r.fond ? "0.1em 0.4em" : 0,
            textShadow: r.fond ? "none" : CONTOUR,
          }}
        >
          {t("tele.sample")}
        </span>
      </div>

      <Reglage nom={t("player.size")} valeur={`${r.taille} %`}>
        <Curseur min={50} max={200} step={5} value={r.taille} label={t("player.size")} texte={`${r.taille} %`} onChange={(v) => pose({ taille: v })} onReset={() => pose({ taille: 100 })} className="w-full" />
      </Reglage>
      {cap.position && (
        <Reglage nom={t("player.position")} valeur={`${r.position} %`}>
          <Curseur min={10} max={98} value={r.position} label={t("player.position")} texte={`${r.position} %`} onChange={(v) => pose({ position: v })} onReset={() => pose({ position: DEFAUT.position })} className="w-full" />
        </Reglage>
      )}
      {cap.decalage && (
        <Reglage nom={t("tele.delay")} valeur={`${r.decalage > 0 ? "+" : ""}${r.decalage.toFixed(1)} s`}>
          <Curseur min={-10} max={10} step={0.1} value={r.decalage} label={t("tele.delay")} texte={`${r.decalage.toFixed(1)} s`} onChange={(v) => pose({ decalage: v })} onReset={() => pose({ decalage: 0 })} className="w-full" />
        </Reglage>
      )}
      <Ligne nom={t("player.textColor")}>
        <input type="color" value={r.couleur} aria-label={t("player.textColor")} onChange={(e) => pose({ couleur: e.target.value })} className="h-9 w-14 cursor-pointer rounded border-0 bg-transparent" />
      </Ligne>
      <Ligne nom={t("player.background")}>
        {r.fond && (
          <>
            <Curseur min={0.1} max={1} step={0.05} value={r.opaciteFond} label={t("player.bgColor")} texte={`${Math.round(r.opaciteFond * 100)} %`} onChange={(v) => pose({ opaciteFond: v })} className="w-24" />
            <input type="color" value={r.couleurFond} aria-label={t("player.bgColor")} onChange={(e) => pose({ couleurFond: e.target.value })} className="h-9 w-14 cursor-pointer rounded border-0 bg-transparent" />
          </>
        )}
        <button type="button" role="switch" aria-checked={r.fond} aria-label={t("player.background")} onClick={() => pose({ fond: !r.fond })} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${r.fond ? "bg-action" : "bg-white/[0.18]"}`}>
          <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform" style={{ transform: r.fond ? "translateX(20px)" : "none" }} />
        </button>
      </Ligne>
      <Ligne nom={t("player.font")}>
        <select value={r.police} aria-label={t("player.font")} onChange={(e) => pose({ police: e.target.value })} className="h-9 rounded-md bg-as-surface px-2 text-white outline-none ring-1 ring-white/10">
          {POLICES.map(([v, nom]) => (
            <option key={v} value={v}>
              {nom}
            </option>
          ))}
        </select>
      </Ligne>
      <button type="button" onClick={() => pose({ ...DEFAUT })} className="min-h-[42px] rounded-xl bg-white/[0.08] font-bold hover:bg-white/[0.14]">
        {t("player.reset")}
      </button>
    </>
  );
}

function Reglage({ nom, valeur, children }: { nom: string; valeur: string; children: ReactNode }) {
  return (
    <div data-no-sheet-drag="">
      <div className="mb-2 flex justify-between">
        <span>{nom}</span>
        <span className="tabular-nums text-white/60">{valeur}</span>
      </div>
      {children}
    </div>
  );
}
function Ligne({ nom, children }: { nom: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[36px] items-center justify-between gap-3" data-no-sheet-drag="">
      <span>{nom}</span>
      <span className="flex items-center gap-3">{children}</span>
    </div>
  );
}
