import { useEffect, useRef, useState } from "react";
// @ts-ignore — react-dom types not installed but createPortal is exported
import { createPortal } from "react-dom";
import { essai } from "@/lib/player/essaiLecteur";
import { loadHlsLibrary } from "@/lib/watch/playerCode";

/* PROVISOIRE, cf. lib/player/essaiLecteur. */

/** `?essai=0` : la video et hls.js avec ses reglages d'origine, sans rien du site. */
export function EssaiVideoNue({ src, hlsjs }: { src: string; hlsjs: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    let hls: any = null;
    let fini = false;
    if (!hlsjs) v.src = src;
    else
      void loadHlsLibrary().then((m: any) => {
        if (fini) return;
        hls = new (m.default || m)();
        hls.loadSource(src);
        hls.attachMedia(v);
      });
    return () => {
      fini = true;
      hls?.destroy();
      v.removeAttribute("src");
      v.load();
    };
  }, [src, hlsjs]);
  return <video ref={ref} data-essai controls playsInline style={{ width: "100%", height: "100%", background: "#000" }} />;
}

const trouve = () => document.querySelector<HTMLVideoElement>("video[data-essai], .vds-player [data-media-provider] video");

/** De quoi tout lire sur une photo de l'ecran. En haut de la page, jamais sur la video. */
export function EtiquetteEssai({ lecteur }: { lecteur?: string | null }) {
  const [texte, setTexte] = useState("");
  const n = essai();
  useEffect(() => {
    if (n === null) return;
    let avant = 0;
    let quand = 0;
    let pour = "";
    let decodage = "?";
    const lis = () => {
      const v = trouve();
      const q = v?.getVideoPlaybackQuality?.();
      if (!v || !q) return setTexte("");
      const taille = `${v.videoWidth}×${v.videoHeight}`;
      if (v.videoWidth && taille !== pour) {
        pour = taille;
        navigator.mediaCapabilities
          ?.decodingInfo({
            type: "media-source",
            video: { contentType: 'video/mp4; codecs="avc1.640028"', width: v.videoWidth, height: v.videoHeight, bitrate: 8_000_000, framerate: 25 },
          })
          .then((i) => { decodage = `${i.powerEfficient ? "matériel" : "logiciel"}${i.smooth ? "" : ", pas fluide"}`; })
          .catch(() => {});
      }
      const t = performance.now();
      const montrees = q.totalVideoFrames - q.droppedVideoFrames;
      const cadence = quand ? Math.max(0, Math.round(((montrees - avant) * 1000) / (t - quand))) : 0;
      avant = montrees;
      quand = t;
      setTexte(`${taille} · ${cadence} images/s · perdues ${q.droppedVideoFrames}/${q.totalVideoFrames} · décodage ${decodage} · ${Math.round(v.currentTime)} s`);
    };
    lis();
    const id = window.setInterval(lis, 1000);
    return () => window.clearInterval(id);
  }, [n]);
  if (n === null) return null;
  return createPortal(
    <div
      data-essai-etiquette
      style={{ position: "fixed", top: 0, left: 0, zIndex: 99999, padding: "4px 10px", background: "#000", color: "#fff", font: "600 14px/1.4 sans-serif", pointerEvents: "none" }}
    >
      Essai {n} · {lecteur || "?"} · {texte || "pas encore de vidéo"}
    </div>,
    document.body,
  );
}
