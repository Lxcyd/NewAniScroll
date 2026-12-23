import { useMediaState, type MediaPlayerInstance } from "@vidstack/react";
import { useTranslation } from "react-i18next";
import { usePlayerPrefs } from "@/lib/prefs/playerPrefs";
import { setPlayerFullscreen } from "@/lib/player/playerFullscreen";
import { Rounded, RoundedJump } from "./materialRounded";

/**
 * Ce que le lecteur au doigt ajoute a la barre du bas (qui, elle, reste celle de
 * Vidstack, toujours dans sa forme large : UniversalPlayer, `smallLayoutWhen`).
 *
 *   portrait            lecture / pause au centre, rien en haut ;
 *   paysage, plein ecran  retour + titre en haut, reculer / lecture / avancer.
 *
 * Tout est toujours monte, en fondu avec les commandes (`data-controls`, pose par
 * Vidstack sur le lecteur) : le CSS choisit (styles/mobile.css, « Lecteur au
 * doigt »), donc tourner le telephone ne remonte rien.
 */
export default function TouchChrome({
  playerRef,
  title,
  subtitle,
  blocked = () => false,
}: {
  playerRef: React.RefObject<MediaPlayerInstance>;
  title?: string;
  subtitle?: string;
  blocked?: () => boolean;
}) {
  const { t } = useTranslation();
  const paused = useMediaState("paused", playerRef);
  const ended = useMediaState("ended", playerRef);
  const { seekStep } = usePlayerPrefs();

  const wake = () => {
    const p = playerRef.current;
    p?.controls.show(0);
    if (p && !p.state.paused) p.controls.hide(3500);
  };
  const toggle = () => {
    if (blocked()) return;
    const p = playerRef.current;
    if (!p) return;
    if (p.state.paused) void p.play()?.catch?.(() => {});
    else void p.pause()?.catch?.(() => {});
    wake();
  };
  const jump = (side: -1 | 1) => {
    const p = playerRef.current;
    const { duration = 0, currentTime = 0 } = p?.state ?? {};
    if (!p || blocked() || !Number.isFinite(duration) || duration <= 0) return;
    p.currentTime = Math.max(0, Math.min(duration - 0.1, currentTime + side * seekStep));
    wake();
  };

  return (
    <div className="as-tc">
      <div className="as-tc-top">
        <button type="button" onClick={() => setPlayerFullscreen(false)} aria-label={t("player.exitFullscreen")}>
          <Rounded name="down" />
        </button>
        {title && (
          <p>
            <b>{title}</b>
            {subtitle && <span>{subtitle}</span>}
          </p>
        )}
      </div>
      <div className="as-tc-mid">
        <button type="button" className="as-tc-jump" onClick={() => jump(-1)} aria-label={`−${seekStep} s`}>
          <RoundedJump side={-1} seconds={seekStep} />
        </button>
        <button type="button" className="as-tc-play" onClick={toggle} aria-label={t("shortcuts.actions.playPause")}>
          <Rounded name={ended ? "replay" : paused ? "play" : "pause"} />
        </button>
        <button type="button" className="as-tc-jump" onClick={() => jump(1)} aria-label={`+${seekStep} s`}>
          <RoundedJump side={1} seconds={seekStep} />
        </button>
      </div>
    </div>
  );
}
