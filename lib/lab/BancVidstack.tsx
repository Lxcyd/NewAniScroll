/**
 * ETAGE 3 du banc de lecture : le moteur du lecteur du site (Vidstack), sans son
 * habillage. Memes branchements que UniversalPlayer pour la lecture : hls.js du
 * bundle, `configHls`, plancher 720p, HLS natif pour anizone (`streamType`
 * obligatoire, sinon Vidstack ne rend rien).
 */
import { isHLSProvider, MediaPlayer, MediaProvider } from "@vidstack/react";
import { FetchLoader } from "hls.js";
import { useMemo } from "react";
import { configHls, gardeUneFamille, poseePlancher } from "@/lib/watch/hlsConfig";
import { loadHlsLibrary } from "@/lib/watch/playerCode";
import { froidActif, reglagesFroids, repere, type Essai, type Flux } from "./bancLecture";

export default function BancVidstack({
  essai,
  flux,
  surVideo,
}: {
  essai: Essai;
  flux: Exclude<Flux, { kind: "erreur" }>;
  /** La <video> que Vidstack a creee, pour y poser les reperes. */
  surVideo: (v: HTMLVideoElement) => void;
}) {
  const natif = flux.kind === "natif";
  // Identite stable : un nouvel objet `src` = Vidstack recharge tout (cf. UniversalPlayer).
  const src = useMemo(() => ({ src: flux.url, type: "application/vnd.apple.mpegurl" as const }), [flux.url]);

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
        if (provider?.video) surVideo(provider.video);
        if (!isHLSProvider(provider)) return;
        provider.library = loadHlsLibrary;
        provider.config = {
          ...provider.config,
          ...configHls({ serveur: flux.server, direct: flux.kind === "hls" && flux.direct, position: 0, fLoader: undefined }),
          ...(froidActif() ? reglagesFroids(FetchLoader) : null),
        };
      }}
      onProviderSetup={(provider: any) => {
        if (provider?.video) surVideo(provider.video);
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
