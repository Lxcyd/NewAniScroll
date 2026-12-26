import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { MediaPlayerInstance } from "@vidstack/react";
import TrailerGlow from "@/components/anime/v2/TrailerGlow";
import TrailerVidstack from "@/components/anime/v2/TrailerVidstack";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { TITRE, TRAILER } from "./frieren";
import { Scene, useEtapes } from "./scene";

/** Un court passage de la bande-annonce officielle, lue par YouTube comme sur la fiche. */
const DEBUT = 22;
const FIN = 46;
const IMAGE = `https://i.ytimg.com/vi/${TRAILER}/maxresdefault.jpg`;

export default function Ambiance() {
  const { t } = useTranslation();
  const touch = useTouchUI();
  const { n, pret, boite } = useEtapes([4000, 4000]);
  const lecteur = useRef<MediaPlayerInstance | null>(null);
  /** L'image de la video est la : la photo s'efface. Bloquee, la photo reste, et ses lumieres alternent. */
  const [joue, setJoue] = useState(false);
  useEffect(() => {
    const id = window.setInterval(() => {
      const p = lecteur.current;
      if (!p?.state?.canPlay) return;
      const la = p.state.currentTime;
      if (la < DEBUT - 1 || la > FIN) p.currentTime = DEBUT;
      else if (p.state.playing && la > DEBUT + 0.3) setJoue(true);
      if (p.state.paused) Promise.resolve(p.play()).catch(() => {});
    }, 300);
    return () => window.clearInterval(id);
  }, []);
  const allume = n === 0;
  return (
    <Scene boite={boite} pret={pret} allume={allume} etiquette={t(allume ? "settings.aide.scene.allume" : "settings.aide.scene.eteint")}>
      <div className="absolute left-[17%] top-1/2 aspect-video w-[66%] -translate-y-1/2">
        {/* Sur telephone, une seule video : deux ont deja fait fermer la page par Safari. */}
        <TrailerGlow ytId={TRAILER} image={IMAGE} live={!touch && pret} montrer={!touch && joue} allume={allume} zoom={1} playerRef={lecteur} />
        <div className="absolute inset-0 overflow-hidden rounded-lg bg-black">
          {pret && <TrailerVidstack demo ytId={TRAILER} title={TITRE.english} poster={IMAGE} autoPlay muet fois={touch ? 3 : undefined} haut={touch ? 3 : undefined} onPlaying={() => {}} playerRef={lecteur} />}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={IMAGE} alt="" className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${joue ? "opacity-0" : ""}`} />
        </div>
      </div>
    </Scene>
  );
}
