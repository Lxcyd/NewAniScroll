import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/video.css";
import { MediaPlayer, MediaProvider, type MediaPlayerInstance } from "@vidstack/react";
import type { MutableRefObject } from "react";
import { defaultLayoutIcons } from "@vidstack/react/player/layouts/default";
import { useTranslation } from "react-i18next";
import StoryboardLayout from "@/components/watch/primary/StoryboardLayout";
import { VIDSTACK_FR } from "@/lib/i18n/vidstackFr";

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
 * Charge a la demande (TrailerTile) : rien de ceci ni l'iframe YouTube ne pese
 * sur l'ouverture de la fiche.
 */
export default function TrailerVidstack({
  ytId,
  title,
  poster,
  autoPlay,
  onPlaying,
  playerRef,
}: {
  ytId: string;
  title: string;
  poster?: string | null;
  autoPlay: boolean;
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
      className="vds-player h-full w-full"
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
    </MediaPlayer>
  );
}
