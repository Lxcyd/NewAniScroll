import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import { useTranslation } from "react-i18next";
import { CLOSE_BTN, X_ICON } from "@/components/fiche/closeButton";
import AdaptiveDialog, { DIALOG_PANEL } from "@/components/mobile/AdaptiveDialog";
import { useTouchUI } from "@/lib/mobile/useTouchUI";

export type IdAide = "clic" | "spoilers" | "langues" | "lecteurs" | "ambiance" | "communs" | "vu" | "pause" | "sync" | "vf";

/* La place de la scene pendant son chargement : la fenetre ne saute pas. */
function Attente() {
  const touch = useTouchUI();
  return <div className={`as-epskel mb-4 w-full rounded-xl ${touch ? "aspect-[4/3]" : "aspect-video"}`} />;
}
/* Un fichier par scene, charge a l'ouverture de son « i ». */
const SCENES: Record<IdAide, ComponentType> = {
  clic: dynamic(() => import("./aides/Clic"), { ssr: false, loading: Attente }),
  spoilers: dynamic(() => import("./aides/Spoilers"), { ssr: false, loading: Attente }),
  langues: dynamic(() => import("./aides/Langues"), { ssr: false, loading: Attente }),
  lecteurs: dynamic(() => import("./aides/Lecteurs"), { ssr: false, loading: Attente }),
  ambiance: dynamic(() => import("./aides/Ambiance"), { ssr: false, loading: Attente }),
  communs: dynamic(() => import("./aides/Communs"), { ssr: false, loading: Attente }),
  vu: dynamic(() => import("./aides/Vu"), { ssr: false, loading: Attente }),
  pause: dynamic(() => import("./aides/Pause"), { ssr: false, loading: Attente }),
  sync: dynamic(() => import("./aides/Sync"), { ssr: false, loading: Attente }),
  vf: dynamic(() => import("./aides/Vf"), { ssr: false, loading: Attente }),
};

type Point = { n?: string; d: string };
/** L'explication d'un reglage : une scene faite des vrais ecrans du site, puis quelques phrases. */
export default function AideFenetre({ id, titre, open, onClose }: { id: IdAide; titre: string; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const points = t(`settings.aide.${id}.points`, { returnObjects: true }) as unknown as Point[];
  const Dessin = SCENES[id];
  return (
    <AdaptiveDialog open={open} onClose={onClose} label={titre} sheetTitle={titre} escape panelClassName={DIALOG_PANEL.replace("max-w-sm", "max-w-lg max-h-[92vh] overflow-y-auto")}>
      <div data-aide-fenetre={id} className="font-karla text-white">
        <div className="mb-4 flex items-center gap-3 max-lg:hidden">
          <h3 className="min-w-0 flex-1 text-lg font-semibold">{titre}</h3>
          <button type="button" onClick={onClose} aria-label={t("common.close")} className={`${CLOSE_BTN} shrink-0`}>{X_ICON}</button>
        </div>
        <Dessin />
        <dl className="flex flex-col gap-3">
          {(Array.isArray(points) ? points : []).map((p, i) => (
            <div key={i}>
              {p.n && <dt className="text-sm font-semibold">{p.n}</dt>}
              <dd className="text-sm leading-relaxed text-white/70">{p.d}</dd>
            </div>
          ))}
        </dl>
      </div>
    </AdaptiveDialog>
  );
}
