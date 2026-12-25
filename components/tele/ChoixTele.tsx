import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import AdaptiveDialog, { DIALOG_PANEL } from "@/components/mobile/AdaptiveDialog";
import { useTele } from "@/lib/tele/etat";
import { BASE_TELE } from "@/lib/tele/adresse";
import type { Refus } from "@/lib/tele/code";
import { airplayDispo, diffuseAirplay, diffuseChromecast, diffuseParCode, fermeChoix, nomLecteur, sansDirect } from "@/lib/tele/seance";
import { Icone } from "./icones";

/** Sur quelle tele ? Le Chromecast quand ce navigateur le connait, et toujours le code. */
export default function ChoixTele() {
  const { t } = useTranslation();
  const choix = useTele((e) => e.choix);
  const chromecast = useTele((e) => e.dispo);
  const [code, setCode] = useState("");
  const [refus, setRefus] = useState<Refus | null>(null);
  const [attend, setAttend] = useState(false);
  const [joint, setJoint] = useState(false);
  const [ordi, setOrdi] = useState(false);
  useEffect(() => {
    if (!choix) return;
    setCode("");
    setRefus(null);
    setOrdi(!!choix.ordi);
    let la = true;
    if (!choix.ordi) void sansDirect(choix.demande).then((seul) => la && setOrdi(seul));
    return () => {
      la = false;
    };
  }, [choix]);

  const envoie = async (e: FormEvent) => {
    e.preventDefault();
    if (code.length !== 6 || attend) return;
    setAttend(true);
    const r = await diffuseParCode(code);
    setAttend(false);
    if (r !== true) setRefus(r);
  };
  const chromecastClic = async () => {
    if (joint) return;
    setJoint(true);
    await diffuseChromecast(ordi);
    setJoint(false);
  };
  const lecteur = choix?.demande.server ?? "";
  const aide = ordi ? "tele.computerHint" : "tele.chromecastHint";
  return (
    <AdaptiveDialog open={!!choix} onClose={fermeChoix} escape label={t("tele.where")} sheetTitle={t("tele.where")} panelClassName={`${DIALOG_PANEL} max-w-md`}>
      <div className="flex flex-col gap-5 font-karla text-[15px] text-white">
        <h2 className="hidden font-outfit text-xl font-semibold lg:block">{t("tele.where")}</h2>
        {(chromecast || ordi) && <Tele nom={t("tele.chromecast")} aide={joint ? t("tele.connecting") : t(aide, { name: nomLecteur(lecteur) })} onClick={() => void chromecastClic()} />}
        {airplayDispo() && <Tele nom={t("tele.airplay")} aide={t("tele.airplayHint")} onClick={diffuseAirplay} />}
        <form onSubmit={envoie} className="flex flex-col gap-3">
          <div>
            <p className="font-bold">{t("tele.other")}</p>
            <p className="mt-0.5 text-[14px] text-white/60">{t("tele.otherHint")}</p>
            <p className="mt-1.5 font-outfit text-[19px] font-semibold">{BASE_TELE.replace(/^https?:\/\//, "")}</p>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-[14px] text-white/75">{t("tele.code")}</span>
            <input
              value={code}
              onChange={(e) => {
                setRefus(null);
                setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6));
              }}
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={!!refus}
              className="h-14 w-full rounded-xl bg-black/30 text-center font-outfit text-[26px] font-semibold tracking-[0.3em] outline-none ring-1 ring-white/15 focus:ring-white/60"
            />
          </label>
          {refus && <p role="alert" className="text-[14px] text-[#ff8296]">{t(`tele.code_${refus}`)}</p>}
          <button type="submit" disabled={code.length !== 6 || attend} className="min-h-[48px] rounded-xl bg-white font-bold text-[#0e0e16] transition-opacity disabled:opacity-40">
            {t(attend ? "tele.connecting" : "tele.connect")}
          </button>
        </form>
      </div>
    </AdaptiveDialog>
  );
}

function Tele({ nom, aide, onClick }: { nom: string; aide: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-[64px] items-center gap-3.5 rounded-xl bg-white/[0.07] px-4 py-3 text-left transition-colors hover:bg-white/[0.12]">
      <Icone nom="tele" taille={26} />
      <span>
        <span className="block font-bold">{nom}</span>
        <span className="block text-[13.5px] text-white/60">{aide}</span>
      </span>
    </button>
  );
}
