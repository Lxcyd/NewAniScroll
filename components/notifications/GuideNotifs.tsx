import { useTranslation } from "react-i18next";
import AdaptiveDialog, { DIALOG_OVERLAY_FICHE, DIALOG_PANEL } from "@/components/mobile/AdaptiveDialog";

/** Les gestes a faire hors du site, appareil par appareil : installer sur iPhone, ou lever
    un blocage. */
export type Guide = "ios" | "iosr" | "andr" | "pcr";
const PAS: Record<Guide, number> = { ios: 4, iosr: 3, andr: 3, pcr: 3 };

const T = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const DESSINS: Record<string, JSX.Element> = {
  ios1: <><circle cx="12" cy="12" r="9" {...T} /><path d="m15.5 8.5-2 5-5 2 2-5z" {...T} /></>,
  ios2: <path d="M8 10H6.5v10h11V10H16M12 14.5V3.5M8.5 7 12 3.5 15.5 7" {...T} />,
  ios3: <><rect x="4" y="4" width="16" height="16" rx="4.5" {...T} /><path d="M12 8.5v7M8.5 12h7" {...T} /></>,
  cloche: <path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5zM10.5 20.5h3" {...T} />,
  reglages: <path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4" {...T} />,
  liste: <path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01M8.5 6.5h11M8.5 12h11M8.5 17.5h11" {...T} />,
  batterie: <><rect x="3" y="7.5" width="15.5" height="9" rx="2.5" {...T} /><path d="M21 10.8v2.4M6 10.5v3M9.3 10.5v3M12.6 10.5v3" {...T} /></>,
  cadenas: <><rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5" {...T} /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" {...T} /></>,
  ecran: <path d="M3.5 5h17v11h-17zM9 20h6M12 16v4" {...T} />,
};
const DESSIN: Record<string, string> = {
  ios4: "cloche", iosr1: "reglages", iosr2: "liste", iosr3: "cloche", andr1: "reglages", andr2: "cloche", andr3: "batterie", pcr1: "cadenas", pcr2: "cloche", pcr3: "ecran",
};

export default function GuideNotifs({ guide, onClose }: { guide: Guide | null; onClose: () => void }) {
  const { t } = useTranslation();
  const g = guide ?? "ios";
  const titre = t(`settings.notif.push.g.${g === "ios" ? "iosTitre" : "refusTitre"}`);
  return (
    <AdaptiveDialog open={!!guide} onClose={onClose} label={titre} sheetTitle={titre} escape overlayClassName={DIALOG_OVERLAY_FICHE} panelClassName={`${DIALOG_PANEL} !max-w-md`}>
      <h3 className="mb-4 font-outfit text-lg font-semibold max-lg:hidden">{titre}</h3>
      <ol className="space-y-1" data-guide={g}>
        {Array.from({ length: PAS[g] }, (_, i) => {
          const k = `${g}${i + 1}`;
          const plus = t(`settings.notif.push.g.${k}d`, { defaultValue: "" });
          return (
            <li key={k} className="flex gap-3.5 py-2">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/[0.07] text-action ring-1 ring-white/10">
                <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">{DESSINS[DESSIN[k] ?? k]}</svg>
              </span>
              <span className="min-w-0 self-center">
                <span className="block text-[15px] font-semibold leading-snug">{i + 1}. {t(`settings.notif.push.g.${k}`)}</span>
                {plus && <span className="mt-0.5 block text-[13px] leading-snug text-white/60">{plus}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={onClose} className="mt-4 min-h-[44px] w-full rounded-lg bg-white/10 text-sm font-semibold transition hover:bg-white/15">
        {t("common.close")}
      </button>
    </AdaptiveDialog>
  );
}
