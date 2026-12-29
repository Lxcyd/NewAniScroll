import { useRef } from "react";
import { useTranslation } from "react-i18next";
import type { MaListe } from "@/lib/home/maListe";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import Amis, { useAmis } from "./Amis";
import Bloc from "./Bloc";
import ParceQue, { useParceQue } from "./ParceQue";
import Pioche from "./Pioche";

/** POUR TOI : ce que les fans d'un anime que tu as aime recommandent, tes amis, ta liste « A voir ». */
export default function PourToi({ liste, uid, attend }: { liste: MaListe; uid?: string; attend: boolean }) {
  const { t, i18n } = useTranslation();
  const pref = useTitlePref();
  const repere = useRef<HTMLSpanElement>(null);
  const recos = useParceQue(liste.aimes, liste.ids);
  const amis = useAmis(uid, repere);
  return (
    <>
      {/* Toujours la : le bloc n'existe peut-etre que par les amis. */}
      <span ref={repere} />
      <Bloc
        id="pour"
        titre={t("home.pourToi")}
        attend={attend}
        className="as-onglets-affiches"
        onglets={[
          recos && {
            id: "parceque",
            nom: t("home.parceQue"),
            sous: t("home.parceQueSous", { titre: pickTitle(recos.source.title, pref), note: recos.source.note.toLocaleString(i18n.language, { maximumFractionDigits: 1 }) }),
            rend: () => <ParceQue l={recos.l} />,
          },
          amis.length > 0 && { id: "amis", nom: t("home.amisRegardent"), sous: t("home.amisSous"), rend: () => <Amis l={amis} /> },
          liste.aVoir.length > 0 && { id: "pioche", nom: t("home.dansTaListe"), sous: t("home.piocheTitre"), rend: () => <Pioche aVoir={liste.aVoir} /> },
        ]}
      />
    </>
  );
}
