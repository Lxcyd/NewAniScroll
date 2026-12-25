import { useState } from "react";
import { useTranslation } from "react-i18next";
import { effaceTests, envoieEssais, remplisCloche, useBoite } from "@/lib/notifications/boite";
import { notify } from "@/lib/notifications/noticeStore";
import { COULEURS } from "@/lib/notifications/style";
import { FILTRES, type Filtre } from "@/lib/notifications/types";

/** « Tester », dans Reglages, Notifications : de fausses notifications, marquees « Test », pour
    voir l'animation d'arrivee, la pastille et la cloche. Sans compte et sans alertes allumees. */
const BOUTON = "min-h-[40px] rounded-lg px-3.5 text-sm font-semibold transition disabled:opacity-50 max-lg:min-h-[44px]";

export default function EssaisNotifs() {
  const { t } = useTranslation();
  const tk = (k: string) => String(t(`settings.notif.essais.${k}`));
  const [famille, setFamille] = useState<Filtre>("tout");
  const [occupe, setOccupe] = useState(false);
  const nb = useBoite().filter((l) => l.n.test && !l.retire).length;
  const fais = async (f: () => Promise<void>) => {
    setOccupe(true);
    try {
      await f();
    } catch (e: any) {
      notify.error(String(t(`settings.notif.push.${e?.message === "rate" ? "tropEssais" : "erreur"}`)));
    } finally {
      setOccupe(false);
    }
  };
  const bouton = (k: string, f: () => Promise<void>, plein = false) => (
    <button type="button" data-essai={k} disabled={occupe} onClick={() => void fais(f)} className={`${BOUTON} ${plein ? "bg-action text-white hover:brightness-110" : "bg-white/10 text-white hover:bg-white/15"}`}>
      {tk(k)}
    </button>
  );
  return (
    <div className="mb-4 rounded-xl bg-white/5 p-4 ring-1 ring-white/10" data-essais="">
      <div className="text-[15px] font-semibold leading-snug">{tk("titre")}</div>
      <div className="mt-0.5 text-[13px] leading-snug text-white/60">{tk("desc")}</div>
      <div className="mt-3 flex flex-wrap gap-1.5" data-la="" role="group" aria-label={tk("sorte")}>
        {(["tout", ...FILTRES] as Filtre[]).map((f) => (
          <button
            key={f}
            type="button"
            data-famille={f}
            aria-pressed={famille === f}
            onClick={() => setFamille(f)}
            className="as-filtre min-h-[32px] rounded-full px-3 text-[13px] font-semibold max-lg:min-h-[40px]"
            style={{ ["--i" as any]: 0, ["--c" as any]: f === "tout" ? "#ffffff" : COULEURS[f] }}
          >
            {f === "tout" ? tk("hasard") : String(t(`notifications.filtre.${f}`))}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {bouton("un", () => envoieEssais(famille, 1), true)}
        {bouton("trois", () => envoieEssais(famille, 3))}
        {bouton("remplir", remplisCloche)}
        {nb > 0 && bouton("effacer", effaceTests)}
      </div>
    </div>
  );
}
