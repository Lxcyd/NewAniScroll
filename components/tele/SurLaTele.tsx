import { useTranslation } from "react-i18next";
import { enConnexion, useTele } from "@/lib/tele/etat";
import { agrandis, arrete } from "@/lib/tele/seance";
import { loadHlsLibrary } from "@/lib/watch/playerCode";
import { Icone } from "./icones";

/** Pose sur le lecteur de la page pendant une diffusion : la video d'ici est en pause. */
export default function SurLaTele({ image, memeEpisode, onDiffuse, etat }: { etat?: "in" | "out"; image?: string | null; memeEpisode: boolean; onDiffuse: () => void }) {
  const { t } = useTranslation();
  const appareil = useTele((e) => e.appareil);
  const attend = useTele(enConnexion);
  return (
    <div data-state={etat} className="as-fondu absolute inset-0 z-20 grid place-items-center overflow-hidden rounded-card bg-[#0e0e16] text-white">
      {image && <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover opacity-30" />}
      <div className="relative flex flex-col items-center gap-3 px-4 text-center">
        <Icone nom="tele" taille={34} />
        <p role="status" className="font-outfit text-[17px] font-semibold">{attend ? t("tele.joining") : t("tele.playingOn", { name: appareil || t("tele.tv") })}</p>
        <div className="flex flex-wrap justify-center gap-2 font-karla text-[14px] font-bold">
          {attend ? (
            <button type="button" onClick={arrete} className="min-h-[42px] rounded-full bg-white px-5 text-[#0e0e16] hover:bg-white/90">
              {t("common.cancel")}
            </button>
          ) : (<>
          <button type="button" onClick={memeEpisode ? () => agrandis(true) : onDiffuse} onPointerEnter={() => void loadHlsLibrary().catch(() => {})} className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-white pl-4 pr-5 text-[#0e0e16] hover:bg-white/90">
            <Icone nom={memeEpisode ? "telecommande" : "tele"} taille={19} />
            {t(memeEpisode ? "tele.openRemote" : "tele.castThis")}
          </button>
          <button type="button" onClick={arrete} className="min-h-[42px] rounded-full bg-white/[0.14] px-5 hover:bg-white/[0.22]">
            {t("tele.stopCast")}
          </button>
          </>)}
        </div>
      </div>
    </div>
  );
}
