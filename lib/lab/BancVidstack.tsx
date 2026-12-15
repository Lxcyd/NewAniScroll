/**
 * ETAGE 3 du banc de lecture : le moteur du lecteur du site (Vidstack), sans son
 * habillage. Memes branchements que UniversalPlayer pour la lecture : hls.js du
 * bundle, `configHls`, plancher 720p, HLS natif pour anizone (`streamType`
 * obligatoire, sinon Vidstack ne rend rien).
 *
 * ETAGE 5 (`chaud`) : en plus, la reprise de ce que la chauffe du survol a
 * prepare (lib/lab/etage5), avec les MEMES appuis que UniversalPlayer :
 * manifestes et 1er segment en memoire (pLoader / fLoader), et la <video>
 * cachee reprise avec son instance hls.js (prendsVideo, donneHls, rejoue).
 */
import { isHLSProvider, MediaPlayer, MediaProvider } from "@vidstack/react";
import { FetchLoader } from "hls.js";
import { useMemo, useRef } from "react";
import { configHls, gardeUneFamille, poseePlancher } from "@/lib/watch/hlsConfig";
import { getLoaderMemoire, loadHlsLibrary } from "@/lib/watch/playerCode";
import { FragAvecMemoire } from "@/lib/watch/segmentPreload";
import { donneHls, rejoueHls } from "@/lib/watch/hlsGarde";
import { annonceSource, prendsVideo, prete, rejoue, type VideoGardee } from "@/lib/watch/videoGardee";
import { froidActif, reglagesFroids, repere, type Essai, type Flux } from "./bancLecture";
import type { FluxChaud } from "./etage5";

export default function BancVidstack({
  essai,
  flux,
  surVideo,
  chaud = false,
}: {
  essai: Essai;
  flux: Exclude<Flux, { kind: "erreur" }>;
  /** La <video> que Vidstack a creee, pour y poser les reperes. */
  surVideo: (v: HTMLVideoElement) => void;
  /** Etage 5 : reprendre la chauffe du survol. */
  chaud?: boolean;
}) {
  const natif = flux.kind === "natif";
  // Identite stable : un nouvel objet `src` = Vidstack recharge tout (cf. UniversalPlayer).
  const src = useMemo(() => ({ src: flux.url, type: "application/vnd.apple.mpegurl" as const }), [flux.url]);
  const fc = chaud ? (flux as FluxChaud) : null;
  const pos = fc?.pos || 0;

  /* La video cachee, demandee UNE fois, avant que Vidstack ne cree la sienne. */
  const repriseRef = useRef<VideoGardee | null | undefined>(undefined);
  if (repriseRef.current === undefined) {
    const g = fc ? prendsVideo(fc.cleImage, pos, natif ? fc.natifTexte || "" : flux.url) : null;
    repriseRef.current = g;
    if (fc) repere(essai, g ? (g.hls ? "vidéo cachée + hls.js repris" : "vidéo cachée reprise") : "pas de vidéo cachée");
    if (g) {
      prete(g.video, () => {
        repriseRef.current = null;
        g.fin?.();
      });
    }
  }

  return (
    <MediaPlayer
      className="mt-3 aspect-video w-full bg-black"
      src={src}
      muted
      autoplay
      playsinline
      load="eager"
      preload="auto"
      preferNativeHLS={natif}
      {...(natif ? { streamType: "on-demand" as const } : {})}
      onProviderChange={(provider: any) => {
        repere(essai, "vidstack : moteur");
        const g = repriseRef.current;
        if (g && !g.hls && provider?.video === g.video) annonceSource(provider, src);
        if (provider?.video) surVideo(provider.video);
        if (!isHLSProvider(provider)) return;
        provider.library = loadHlsLibrary;
        provider.config = {
          ...provider.config,
          ...configHls({
            serveur: flux.server,
            direct: flux.kind === "hls" && flux.direct,
            position: pos,
            pLoader: fc ? getLoaderMemoire() : undefined,
            fLoader: fc ? FragAvecMemoire : undefined,
          }),
          ...(froidActif() ? reglagesFroids(FetchLoader) : null),
        };
        if (g?.hls && provider.video === g.video) donneHls(provider, g, src.src);
      }}
      onProviderSetup={(provider: any) => {
        if (provider?.video) surVideo(provider.video);
        const g = repriseRef.current;
        if (g && provider?.video === g.video) {
          repriseRef.current = null;
          g.video.preload = "auto";
          window.setTimeout(() => rejoue(g.video, g.hls ? () => rejoueHls(g) : undefined), 0);
        }
        const hls = isHLSProvider(provider) ? (provider as any).instance : null;
        if (!hls) return;
        repere(essai, "hls.js chargé");
        const E = hls.constructor.Events;
        hls.on(E.MANIFEST_PARSED, () => {
          repere(essai, "manifeste");
          if (flux.server === "megaplay") gardeUneFamille(hls);
          poseePlancher(hls);
        });
        hls.on(E.LEVEL_LOADED, () => repere(essai, "playlist niveau"));
        hls.on(E.FRAG_LOADED, () => repere(essai, "1er segment"));
      }}
    >
      <MediaProvider />
    </MediaPlayer>
  );
}
