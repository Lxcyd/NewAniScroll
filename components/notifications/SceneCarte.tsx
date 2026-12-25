import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { attachStage, detachStage } from "@/components/shared/HoverPreview/stageStore";
import { fondDe } from "@/lib/notifications/style";
import { isTrailerBlocked, subscribeBlocked } from "@/lib/preview/trailerBlocked";

/** La duree du repli, dans globals.css (`.as-carte-scene`). */
export const REPLI_MS = 440;
const rien = () => {};

/**
 * La bande-annonce sous une carte depliee : la banniere d'abord, puis le lecteur partage des
 * affiches (TrailerStage), qui part seul, avec le son et le volume choisis la-bas. Sans lumieres
 * d'ambiance : essayees le 25/12/2026, coupees net par le bord de la liste.
 */
export default function SceneCarte({ trailer, image }: { trailer: string | null; image?: string | null }) {
  const [monte, setMonte] = useState<string | null>(null);
  const [ouverte, setOuverte] = useState(false);
  const [cache, setCache] = useState(false);
  const place = useRef<HTMLDivElement>(null);
  const bloquee = useSyncExternalStore(subscribeBlocked, () => isTrailerBlocked(monte), () => false);
  useEffect(() => {
    if (trailer) {
      setMonte(trailer);
      setCache(false);
      // Peinte fermee d'abord, sinon elle s'ouvre d'un coup.
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setOuverte(true)));
      return () => cancelAnimationFrame(id);
    }
    setOuverte(false);
    const id = window.setTimeout(() => setMonte(null), REPLI_MS);
    return () => window.clearTimeout(id);
  }, [trailer]);

  useEffect(() => {
    const el = place.current;
    const hote = el?.closest<HTMLElement>("[data-defile]");
    if (!el || !hote || !trailer || trailer !== monte || cache || bloquee) return;
    attachStage("hover", { el, id: trailer, hote, handlers: { onPlaying: rien, onHide: setCache, onProgress: rien } });
    return () => detachStage("hover", el);
  }, [trailer, monte, cache, bloquee]);

  if (!monte) return null;
  return (
    <div className="as-carte-scene" data-scene="" data-ouverte={ouverte || undefined}>
      <div>
        <div className="relative aspect-video">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {image && <img src={fondDe(image)} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover opacity-60" />}
          <div ref={place} data-place-video="" className="absolute inset-0" />
        </div>
      </div>
    </div>
  );
}
