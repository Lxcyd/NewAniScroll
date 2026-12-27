import { useContext } from "react";
import { useTranslation } from "react-i18next";
import Toggle from "@/components/shared/Toggle";
import { WatchPageContext } from "@/lib/context/watchPageProvider";
import { setPlayerPrefs, usePlayerPrefs } from "@/lib/prefs/playerPrefs";
import { useTele } from "@/lib/tele/etat";
import { audioActuel, choisisAudio } from "@/lib/tele/seance";

/** Ce qui se fait tout seul : le menu « Automatisation » du lecteur du site, meme ordre, changes ici ou la-bas. */
export function AutoTele() {
  const { t } = useTranslation();
  const p = usePlayerPrefs();
  const { autoplay, setAutoPlay } = useContext<any>(WatchPageContext);
  return (
    <div className="flex flex-col font-karla text-white">
      <Toggle label={t("player.autoplay")} checked={autoplay} onChange={setAutoPlay} />
      <Toggle label={t("player.autoSkipIntro")} checked={p.autoSkipIntro} onChange={(v) => setPlayerPrefs({ autoSkipIntro: v })} />
      <Toggle label={t("player.autoSkipOutro")} checked={p.autoSkipOutro} onChange={(v) => setPlayerPrefs({ autoSkipOutro: v })} />
      <Toggle label={t("player.autoNextEpisode")} checked={p.autoNextEpisode} onChange={(v) => setPlayerPrefs({ autoNextEpisode: v })} />
    </div>
  );
}

/** La langue du son, si le lecteur en a plusieurs. */
export function AudioTele({ onFini }: { onFini: () => void }) {
  const { t } = useTranslation();
  const media = useTele((e) => e.media);
  if (!media?.audios) return null;
  const ici = audioActuel(media);
  return (
    <div role="radiogroup" aria-label={t("player.audioLanguage")} className="flex flex-col gap-1.5 font-karla">
      {media.audios.map((a) => (
        <button
          key={a.lang}
          type="button"
          role="radio"
          aria-checked={a.lang === ici}
          onClick={() => {
            onFini();
            if (a.lang !== ici) void choisisAudio(a.lang);
          }}
          className={`min-h-[48px] rounded-xl px-4 py-2 text-left text-[15px] font-bold transition-colors ${a.lang === ici ? "bg-white text-[#0e0e16]" : "bg-white/[0.08] text-white hover:bg-white/[0.14]"}`}
        >
          {a.nom}
        </button>
      ))}
    </div>
  );
}
