import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/video.css";
import { MediaPlayer, MediaProvider, useMediaPlayer, type MediaPlayerInstance } from "@vidstack/react";
import { SunIcon } from "@vidstack/react/icons";
import { useEffect, useState, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import { defaultLayoutIcons } from "@vidstack/react/player/layouts/default";
import { useTranslation } from "react-i18next";
import StoryboardLayout from "@/components/watch/primary/StoryboardLayout";
import { VIDSTACK_FR } from "@/lib/i18n/vidstackFr";
import { setAmbientLights, useAmbientLights } from "@/lib/prefs/ambientLights";

/**
 * LA BANDE-ANNONCE, LUE DANS LA FICHE AVEC NOTRE LECTEUR (11/12/2026, Luc).
 *
 * Le meme Vidstack que la page de lecture (UniversalPlayer) : meme mise en page
 * (StoryboardLayout = DefaultVideoLayout), memes icones, memes traductions, meme
 * habillage `.vds-player` (globals.css). YouTube n'est que la source : le
 * fournisseur YouTube de Vidstack cache l'interface de YouTube (youtube-nocookie,
 * comme le test de blocage lib/preview/useTrailerBlocked) et nos commandes la
 * pilotent.
 *
 * 16/12/2026 (Luc) :
 *  - l'iframe est montee ×200 puis reduite (`.as-trailer-player`, globals.css) :
 *    le meme procede que l'apercu au survol (TrailerStage, SCALE) — l'interface
 *    de YouTube, dessinee en pixels, disparait ; `--as-yt-zoom` rogne en plus
 *    les bandes noires incrustees (trailerBars) ;
 *  - le bouton plein ecran revient (globals.css le cache pour UniversalPlayer,
 *    qui pose le sien) ;
 *  - le titre en haut a gauche, comme YouTube, sur un flou sans bord ;
 *  - « Lumieres d'ambiance » dans le menu des parametres (meme reglage que la
 *    page de lecture).
 *
 * Charge a la demande (TrailerTile) : rien de ceci ni l'iframe YouTube ne pese
 * sur l'ouverture de la fiche.
 */
export default function TrailerVidstack({
  ytId,
  title,
  poster,
  autoPlay,
  zoom = 1,
  onPlaying,
  playerRef,
}: {
  ytId: string;
  title: string;
  poster?: string | null;
  autoPlay: boolean;
  /** Agrandissement qui rogne les bandes noires de la video (>= 1). */
  zoom?: number;
  onPlaying: (playing: boolean) => void;
  /** L'instance, pour que le clic sur la vignette lance la lecture lui-meme :
      `autoplay` n'est lu qu'au chargement, et le lecteur est deja pret
      (monte au survol) quand le clic arrive. */
  playerRef?: MutableRefObject<MediaPlayerInstance | null>;
}) {
  const { i18n } = useTranslation();
  return (
    <MediaPlayer
      ref={playerRef as any}
      className="vds-player as-trailer-player h-full w-full"
      style={{ "--as-yt-zoom": zoom }}
      src={`youtube/${ytId}`}
      title={title}
      poster={poster || undefined}
      autoplay={autoPlay}
      playsinline
      load="eager"
      onPlay={() => onPlaying(true)}
      onPause={() => onPlaying(false)}
      onEnded={() => onPlaying(false)}
    >
      <MediaProvider />
      <StoryboardLayout
        icons={defaultLayoutIcons}
        translations={i18n.language === "fr" ? (VIDSTACK_FR as any) : undefined}
      />
      {/* Le titre, comme YouTube : visible avec les commandes et en pause. */}
      <div className="as-trailer-titre" aria-hidden>
        <span>{title}</span>
      </div>
      <AmbientMenuItem />
    </MediaPlayer>
  );
}

/**
 * La ligne « Lumieres d'ambiance » du menu des parametres de Vidstack.
 *
 * Vidstack 1.9 n'offre pas d'emplacement pour ajouter une ligne a ce menu : la
 * ligne y est donc portee (portal) une fois le conteneur du menu dans le DOM.
 * Habillee des classes de Vidstack (`vds-menu-button`, libelle, indication),
 * elle se range avec les autres ; cachee quand un sous-menu est ouvert
 * (globals.css).
 */
function AmbientMenuItem() {
  const player = useMediaPlayer();
  const { t } = useTranslation();
  const on = useAmbientLights();
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const root = player?.el;
    if (!root) return;
    let mine: HTMLElement | null = null;
    const attach = () => {
      const items = root.querySelector<HTMLElement>(".vds-settings-menu-items");
      if (!items || (mine && mine.parentElement === items)) return;
      mine = document.createElement("div");
      mine.className = "vds-menu as-ambient-item";
      mine.setAttribute("data-submenu", "");
      items.appendChild(mine);
      setHost(mine);
    };
    attach();
    const obs = new MutationObserver(attach);
    obs.observe(root, { childList: true, subtree: true });
    return () => {
      obs.disconnect();
      mine?.remove();
      setHost(null);
    };
  }, [player]);

  if (!host) return null;
  return createPortal(
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={on}
      className="vds-menu-button"
      onClick={() => setAmbientLights(!on)}
    >
      <SunIcon className="vds-menu-button-icon" />
      <span className="vds-menu-button-label">{t("player.ambientLights")}</span>
      <span className="vds-menu-button-hint">{on ? t("player.on") : t("player.off")}</span>
    </button>,
    host,
  );
}
