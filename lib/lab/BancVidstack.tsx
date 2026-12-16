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
import { activePiste } from "@/lib/watch/nativeHls";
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
  const lecteur = useRef<any>(null);
  if (repriseRef.current === undefined) {
    repere(essai, "rendu vidstack");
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
      /* Ce que Vidstack croit lire (16/12 : saut a la fin = il se croyait en direct). */
      onStreamTypeChange={(t: any) => repere(essai, `vidstack : flux ${t}`)}
      onDurationChange={(d: any) => repere(essai, `vidstack : durée ${Number.isFinite(d) ? Math.round(d) : String(d)}`)}
      ref={lecteur}
      onPlaying={() => {
        const st = lecteur.current?.state;
        if (st) repere(essai, `vidstack à playing : live ${st.live} · type ${st.streamType} · durée ${st.duration} · seekable fin ${st.seekableEnd} · début ${st.started}`);
      }}
      onProviderChange={(provider: any) => {
        repere(essai, "vidstack : moteur");
        const g = repriseRef.current;
        if (g && !g.hls && provider?.video === g.video) annonceSource(provider, src);
        if (provider?.video) surVideo(provider.video);
        /* Reprise (16/12, Luc : image a 6,2 s puis « saut a 0,1 s », lecture a
           11,2 s). Vidstack met sa propre position (0) en file et l'applique a
           son `can-play` : la lecture, deja a la reprise, revenait a 0:00,1 et
           retelechargeait le debut. Le site remplace cette valeur en file
           (viseVidstack, UniversalPlayer) ; le banc ne le faisait pas. */
        if (pos > 0) {
          try {
            const p = lecteur.current;
            if (p && !p.state.canPlay) p.currentTime = pos;
          } catch {}
        }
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
        repere(essai, "vidstack : prêt");
        if (provider?.video) surVideo(provider.video);
        /* Chemin par pistes (audioTracks) : la langue du chip, des que les pistes
           sont la (comme UniversalPlayer). */
        const langue = flux.kind === "natif" ? flux.langue : undefined;
        const v: HTMLVideoElement | undefined = provider?.video;
        if (langue && v) {
          const pose = () => activePiste(v, langue);
          if (!pose()) {
            v.addEventListener("loadedmetadata", pose, { once: true });
            (v as any).audioTracks?.addEventListener?.("addtrack", pose);
          }
        }
        const g = repriseRef.current;
        /* Instance reprise de la chauffe : manifeste, playlist et 1er segment sont
           arrives AVANT (souvent avant le clic) ; ses evenements ne sont que
           rejoues, et le 1er FRAG_LOADED entendu ici est le segment SUIVANT, mis
           en reserve apres l'image (Luc, 15/12 : « 1er segment » a 1,5-3 s apres
           une 1re image a 90 ms). Les vrais temps se relisent dans le minutage
           reseau a la fin de l'essai (bancLecture, reperesReseau). */
        const repris = !!g?.hls && provider?.video === g?.video;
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
          repere(essai, repris ? "manifeste (rejoué)" : "manifeste");
          const max = Math.max(0, ...(hls.levels || []).map((l: any) => l?.height || 0));
          if (max) essai.qualiteMax = max;
          if (flux.server === "megaplay") gardeUneFamille(hls);
          poseePlancher(hls);
        });
        hls.on(E.LEVEL_LOADED, () => repere(essai, repris ? "playlist niveau (rejouée)" : "playlist niveau"));
        /* Le type dit lequel : « 1er segment audio » arrive souvent bien avant
           l'image, qui attend le 1er segment VIDEO (main). */
        hls.on(E.FRAG_LOADED, (_: any, d: any) => {
          const type = d?.frag?.type === "main" ? "vidéo" : d?.frag?.type || "";
          repere(essai, repris ? `segment suivant (réserve) ${type}` : `1er segment ${type}`);
        });
      }}
    >
      <MediaProvider />
    </MediaPlayer>
  );
}
