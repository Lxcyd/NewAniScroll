/** « Réglages communs aux appareils » (26/12/2026, Luc) : eteint, cet appareil garde les siens
    (lib/list/cloudSync). Le rallumer prend ceux du compte : on previent d'abord. */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import AdaptiveDialog from "@/components/mobile/AdaptiveDialog";
import Aide from "@/components/settings/Aide";
import { Fenetres } from "@/components/settings/Lignes";
import Toggle from "@/components/shared/Toggle";
import { notify } from "@/lib/notifications/noticeStore";
import { useUneSeule } from "@/lib/ui/uneSeule";

export default function ReglagesCommuns() {
  const { t } = useTranslation();
  const [communs, setCommuns] = useState(true);
  const [demande, setDemande] = useState(false);
  const [occupe, setOccupe] = useState(false);
  useUneSeule(demande, () => !occupe && setDemande(false));
  useEffect(() => {
    void import("@/lib/list/cloudSync").then((c) => setCommuns(!c.reglagesAPart()));
  }, []);

  const change = async (oui: boolean) => {
    if (oui) return setDemande(true);
    setOccupe(true);
    try {
      const ok = await (await import("@/lib/list/cloudSync")).separeReglages();
      if (ok) setCommuns(false);
      else notify.error(t("auth.communsEchec"));
    } finally {
      setOccupe(false);
    }
  };
  const reprend = async () => {
    setOccupe(true);
    try {
      if (await (await import("@/lib/list/cloudSync")).rejoinsReglages()) return window.location.reload();
      notify.error(t("auth.communsEchec"));
    } finally {
      setOccupe(false);
    }
  };

  return (
    <>
      <div data-reglages-communs="">
        <Toggle aide={<Aide id="communs" />} label={t("auth.communs")} desc={t("auth.communsDesc")} checked={communs} disabled={occupe} onChange={(v) => void change(v)} />
      </div>
      <Fenetres>
      <AdaptiveDialog open={demande} onClose={() => !occupe && setDemande(false)} label={t("auth.communs")} escape>
        <h3 className="mb-2 text-lg font-semibold">{t("auth.communsTitre")}</h3>
        <p className="text-sm leading-relaxed text-white/70">{t("auth.communsCorps")}</p>
        <div className="mt-6 flex flex-col gap-2">
          <button type="button" disabled={occupe} onClick={() => void reprend()} className="w-full rounded-lg bg-action px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50">
            {t("auth.communsOui")}
          </button>
          <button type="button" disabled={occupe} onClick={() => setDemande(false)} className="w-full rounded-lg px-4 py-2.5 text-sm text-white/70 hover:bg-white/5">
            {t("common.cancel")}
          </button>
        </div>
      </AdaptiveDialog>
      </Fenetres>
    </>
  );
}
