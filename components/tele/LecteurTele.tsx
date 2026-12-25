import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import SERVERS from "@/lib/servers";
import { chargeDispo, presents, type Dispo } from "@/lib/watch/dispo";
import { useTele } from "@/lib/tele/etat";
import { ordiDispo } from "@/lib/tele/ordinateur";
import { cible, choisisLecteur, estVF, nomLecteur, parOrdiPlutot } from "@/lib/tele/seance";
import { diffusable, lisibleParOrdi } from "@/lib/tele/source";

/** Quel lecteur envoyer a la tele. Ceux qu'elle ne sait pas lire restent la, grises, avec la
    raison : un lecteur qui disparait sans un mot passe pour une panne. */
const LANGUES = [
  ["multi", "player.langMulti"],
  ["vo", "player.langVO"],
  ["vf", "player.langVF"],
] as const;

export default function LecteurTele({ onFini }: { onFini: () => void }) {
  const { t } = useTranslation();
  const aniId = useTele((e) => e.media?.aniId);
  const episode = useTele((e) => e.media?.episode);
  const actif = useTele((e) => e.media?.server) ?? "";
  const via = useTele((e) => e.via);
  useTele((e) => e.natif);
  const vf = estVF(actif);
  const [dispo, setDispo] = useState<Dispo | null | undefined>();
  useEffect(() => {
    if (!aniId || episode == null) return;
    let la = true;
    setDispo(undefined);
    void chargeDispo(aniId, episode, vf ? "dub" : "sub").then((d) => la && setDispo(d));
    return () => {
      la = false;
    };
  }, [aniId, episode, vf]);

  if (dispo === undefined) return <p role="status" className="font-karla text-[15px] text-white/60">{t("tele.playersLoading")}</p>;
  const la = new Set(presents(dispo));
  const absents = new Set(dispo?.absent);
  const liste = (SERVERS as { id: string; lang: string; speed?: number }[]).filter((s) => s.id === actif || (la.size ? la.has(s.id) : !absents.has(s.id)));
  const parOrdi = via === "chromecast" && ordiDispo();

  return (
    <div className="flex flex-col gap-5 font-karla text-white">
      {LANGUES.map(([langue, nom]) => {
        const ici = liste.filter((s) => s.lang === langue).sort((a, b) => (a.speed ?? 9) - (b.speed ?? 9));
        if (!ici.length) return null;
        return (
          <div key={langue} role="radiogroup" aria-label={t(nom)}>
            <p className="mb-2 text-[14px] font-bold text-white/60">{t(nom)}</p>
            <div className="flex flex-col gap-1.5">
              {ici.map((s) => {
                const lit = diffusable(s.id, cible());
                const ordi = !lit && parOrdi && lisibleParOrdi(s.id);
                const choisi = s.id === actif;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={choisi}
                    disabled={!lit && !ordi}
                    onClick={() => {
                      onFini();
                      if (choisi) return;
                      if (ordi) parOrdiPlutot(s.id);
                      else void choisisLecteur(s.id);
                    }}
                    className={`flex min-h-[48px] flex-wrap items-center justify-between gap-x-3 rounded-xl px-4 py-2 text-left text-[15px] font-bold transition-colors ${choisi ? "bg-white text-[#0e0e16]" : "bg-white/[0.08] enabled:hover:bg-white/[0.14] disabled:bg-white/[0.04] disabled:text-white/[0.45]"}`}
                  >
                    {nomLecteur(s.id)}
                    {!lit && <span className="text-[13.5px] font-normal text-white/60">{t(ordi ? "tele.viaComputer" : via === "chromecast" ? "tele.notChromecast" : "tele.notThisTv")}</span>}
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
