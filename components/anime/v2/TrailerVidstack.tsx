import "@vidstack/react/player/styles/default/theme.css";
import "@vidstack/react/player/styles/default/layouts/video.css";
import {
  MediaPlayer,
  MediaProvider,
  useMediaPlayer,
  useMediaState,
  type MediaPlayerInstance,
} from "@vidstack/react";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import { defaultLayoutIcons } from "@vidstack/react/player/layouts/default";
import { useTranslation } from "react-i18next";
import StoryboardLayout from "@/components/watch/primary/StoryboardLayout";
import TouchChrome from "@/components/watch/primary/TouchChrome";
import { useTouchMenus } from "@/lib/player/useTouchMenus";
import { VIDSTACK_FR } from "@/lib/i18n/vidstackFr";
import { SettingsToggleRow } from "@/components/watch/primary/settingsRows";
import { setAmbientLights, useAmbientLights } from "@/lib/prefs/ambientLights";
import { PLAYER_DEFAULT_VOLUME, volumeDuTelephone } from "@/lib/prefs/playerVolumeDefault";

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
  muet = false,
  direct = false,
  fois,
  haut,
  dessineZoom = false,
  zoom = 1,
  onPlaying,
  onAutoPlayFail,
  playerRef,
  demo = false,
}: {
  ytId: string;
  title: string;
  poster?: string | null;
  autoPlay: boolean;
  /** Au doigt, lecteur pas encore pret a l'appui : il partira seul, sans le son. */
  muet?: boolean;
  /** Au doigt, son refuse deux fois : le doigt atteint l'iframe, sous notre vignette (TrailerTile). */
  direct?: boolean;
  /** Au doigt : de combien l'iframe est agrandie (lib/player/trailerSobre). */
  fois?: number;
  /** Au doigt : hauteur de l'iframe, en hauteurs de video. */
  haut?: number;
  /** Au doigt : `zoom` au lieu d'une reduction. */
  dessineZoom?: boolean;
  /** Agrandissement qui rogne les bandes noires de la video (>= 1). */
  zoom?: number;
  onPlaying: (playing: boolean) => void;
  /** Lecture automatique refusee (Safari iOS, avec le son) : montrer le bouton. */
  onAutoPlayFail?: () => void;
  /** L'instance, pour que le clic sur la vignette lance la lecture lui-meme :
      `autoplay` n'est lu qu'au chargement, et le lecteur est deja pret
      (monte au survol) quand le clic arrive. */
  playerRef?: MutableRefObject<MediaPlayerInstance | null>;
  /** L'image seule : ni commandes, ni titre, ni son (l'explication des lumieres d'ambiance). */
  demo?: boolean;
}) {
  const { i18n } = useTranslation();
  /* Au doigt : la meme interface que la page de lecture (TouchChrome). Monte
     apres un appui ou une approche, donc toujours cote navigateur. */
  const [touch] = useState(() => window.matchMedia("(hover: none) and (pointer: coarse)").matches);
  const own = useRef<MediaPlayerInstance | null>(null);
  useTouchMenus(touch);
  return (
    <MediaPlayer
      ref={(p: MediaPlayerInstance | null) => {
        own.current = p;
        if (playerRef) playerRef.current = p;
      }}
      className={`vds-player as-trailer-player h-full w-full${touch ? " as-touch-player" : ""}${direct ? " as-trailer-direct" : dessineZoom ? " as-trailer-zoom" : ""}`}
      style={{ "--as-yt-zoom": zoom, ...(fois ? { "--as-yt-fois": fois } : {}), ...(haut ? { "--as-yt-haut": haut } : {}) }}
      src={`youtube/${ytId}`}
      title={title}
      poster={poster || undefined}
      autoplay={autoPlay}
      muted={muet || undefined}
      playsinline
      load="eager"
      onAutoplayFail={onAutoPlayFail}
      onPlay={() => onPlaying(true)}
      onPause={() => onPlaying(false)}
      onEnded={() => onPlaying(false)}
    >
      <MediaProvider />
      {!demo && <>
      <StoryboardLayout
        icons={defaultLayoutIcons}
        {...(touch ? { smallLayoutWhen: false } : {})}
        translations={i18n.language === "fr" ? (VIDSTACK_FR as any) : undefined}
      />
      {/* Le titre, comme YouTube : visible avec les commandes et en pause. */}
      <div className="as-trailer-titre" aria-hidden>
        <span>{title}</span>
      </div>
      {touch && <TouchChrome playerRef={own} />}
      <AmbientMenuItem />
      <VolumePartage />
      </>}
    </MediaPlayer>
  );
}

/**
 * Le volume du lecteur des episodes (16/12/2026, Luc) : memes cles
 * (`aniscroll:volume`, `aniscroll:muted`, cf. UniversalPlayer). Relu quand la
 * video est prete ; ecrit seulement apres un geste sur le lecteur, pour que la
 * restauration elle-meme n'ecrase rien.
 */
function VolumePartage() {
  const player = useMediaPlayer();
  const volume = useMediaState("volume");
  const muted = useMediaState("muted");
  const canPlay = useMediaState("canPlay");
  const touche = useRef(false);

  useEffect(() => {
    if (!player || !canPlay) return;
    try {
      const v = parseFloat(localStorage.getItem("aniscroll:volume") ?? "");
      player.volume = volumeDuTelephone() ? 1 : Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : PLAYER_DEFAULT_VOLUME;
      if (localStorage.getItem("aniscroll:muted") === "1") player.muted = true;
    } catch {
      /* stockage refuse : volume par defaut */
    }
  }, [player, canPlay]);

  useEffect(() => {
    const el = player?.el;
    if (!el) return;
    const arme = () => {
      touche.current = true;
    };
    el.addEventListener("pointerdown", arme, true);
    el.addEventListener("keydown", arme, true);
    return () => {
      el.removeEventListener("pointerdown", arme, true);
      el.removeEventListener("keydown", arme, true);
    };
  }, [player]);

  useEffect(() => {
    // Au doigt, le muet vient souvent du refus de Safari : il ne vaut pas pour les episodes.
    if (!touche.current || volumeDuTelephone()) return;
    try {
      localStorage.setItem("aniscroll:volume", String(Math.min(1, Math.max(0, volume))));
      localStorage.setItem("aniscroll:muted", muted ? "1" : "0");
    } catch {
      /* best-effort */
    }
  }, [volume, muted]);

  return null;
}

/**
 * La ligne « Lumieres d'ambiance » du menu des parametres de Vidstack : la MEME
 * que celle de la page de lecture (SettingsToggleRow, icone ampoule,
 * interrupteur rose), meme reglage (`ambient_lights`).
 *
 * Vidstack 1.9 n'offre pas d'emplacement pour ajouter une ligne a ce menu : la
 * ligne y est donc portee (portal) une fois le conteneur du menu dans le DOM ;
 * cachee quand un sous-menu est ouvert (globals.css).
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
    <SettingsToggleRow
      label={t("player.ambientLights")}
      enabled={on}
      onToggle={setAmbientLights}
      // Material "lightbulb_outline", comme la page de lecture.
      iconPath="M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9v1zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7zm2.85 11.1-.85.6V16h-4v-2.3l-.85-.6C7.8 12.16 7 10.63 7 9c0-2.76 2.24-5 5-5s5 2.24 5 5c0 1.63-.8 3.16-2.15 4.1z"
    />,
    host,
  );
}
