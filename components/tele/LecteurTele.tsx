import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import SERVERS from "@/lib/servers";
import { estInterdit } from "@/lib/prefs/lecteursPref";
import { chargeDispo, presents, type Dispo } from "@/lib/watch/dispo";
import { useTele } from "@/lib/tele/etat";
import { cible, choisisLecteur, estVF, nomLecteur, parOrdinateur, prepareLecteur } from "@/lib/tele/seance";
import { diffusable } from "@/lib/tele/source";

/** Quel lecteur envoyer a la tele. Meme regle que sur le site : on ne montre que ce qui marche.
    Anizone et frembed vont sur un Chromecast par cet ordinateur (seance.ts). */
const LANGUES = [
  ["multi", "player.langMulti"],
  ["vo", "player.langVO"],
  ["vf", "player.langVF"],
] as const;

/** Les durees du dernier envoi : pour les essais, jamais en prod. */
const CHRONO = typeof location !== "undefined" && !/^(www\.)?aniscroll\.com$/.test(location.hostname);

export default function LecteurTele({ onFini }: { onFini: () => void }) {
  const { t } = useTranslation();
  const aniId = useTele((e) => e.media?.aniId);
  const episode = useTele((e) => e.media?.episode);
  const actif = useTele((e) => e.media?.server) ?? "";
  const via = useTele((e) => e.via);
  useTele((e) => e.natif);
  const parOrdi = useTele((e) => e.parOrdi);
  const mesure = useTele((e) => e.mesure);
  const chrono = useTele((e) => e.chrono);
  const modele = useTele((e) => e.modele);
  /* Les VF et les autres ont chacun leur liste : une seule faisait disparaitre megaplay (Luc, 26/12/2026). */
  const [dispo, setDispo] = useState<Record<"sub" | "dub", Dispo | null> | undefined>();
  useEffect(() => {
    if (!aniId || episode == null) return;
    let la = true;
    setDispo(undefined);
    void Promise.all([chargeDispo(aniId, episode, "sub"), chargeDispo(aniId, episode, "dub")]).then(([sub, dub]) => la && setDispo({ sub, dub }));
    return () => {
      la = false;
    };
  }, [aniId, episode]);

  if (dispo === undefined) return <p role="status" className="font-karla text-[15px] text-white/60">{t("tele.playersLoading")}</p>;
  const marche = (id: string) => {
    const d = dispo[estVF(id) ? "dub" : "sub"];
    const la = presents(d);
    return la.length ? la.includes(id) : !d?.absent?.includes(id);
  };
  const relais = (id: string) => (via === "chromecast" || parOrdi) && parOrdinateur(id);
  const liste = (SERVERS as { id: string; lang: string; speed?: number }[]).filter((s) => s.id === actif || (!estInterdit(s.id) && marche(s.id) && (diffusable(s.id, cible()) || relais(s.id))));

  return (
    <div className="flex flex-col gap-5 font-karla text-white">
      {parOrdi && (
        <p className="text-[14px] text-white/70">
          {t("tele.computerOn")}
          {mesure && <span className="block text-white/50">{t(mesure.origine ? "tele.measureOriginal" : "tele.measureFilmed", { n: mesure.perte })}</span>}
        </p>
      )}
      {CHRONO && chrono && (
        <p data-tele-chrono className="break-words text-[13px] text-white/50">
          {t("tele.timing", { l: chrono.liaison?.toFixed(1) ?? "–", s: chrono.source.toFixed(1), c: chrono.tele.toFixed(1), n: chrono.essais })}
          {!parOrdi && mesure && <span className="block">{t("tele.measureTv", { n: mesure.perte })}</span>}
          {modele && <span className="block">{modele}</span>}
        </p>
      )}
      {LANGUES.map(([langue, nom]) => {
        const ici = liste.filter((s) => s.lang === langue).sort((a, b) => (a.speed ?? 9) - (b.speed ?? 9));
        if (!ici.length) return null;
        return (
          <div key={langue} role="radiogroup" aria-label={t(nom)}>
            <p className="mb-2 text-[14px] font-bold text-white/60">{t(nom)}</p>
            <div className="flex flex-col gap-1.5">
              {ici.map((s) => {
                const choisi = s.id === actif;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={choisi}
                    onPointerEnter={() => prepareLecteur(s.id)}
                    onFocus={() => prepareLecteur(s.id)}
                    onClick={() => {
                      onFini();
                      if (!choisi) void choisisLecteur(s.id);
                    }}
                    className={`flex min-h-[48px] flex-wrap items-center justify-between gap-x-3 rounded-xl px-4 py-2 text-left text-[15px] font-bold transition-colors ${choisi ? "bg-white text-[#0e0e16]" : "bg-white/[0.08] hover:bg-white/[0.14]"}`}
                  >
                    {nomLecteur(s.id)}
                    {relais(s.id) && <span className="text-[13.5px] font-normal text-white/60">{t(s.lang === "vf" ? "tele.viaComputerOriginal" : "tele.viaComputer")}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
