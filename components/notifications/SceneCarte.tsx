import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { fondDe } from "@/lib/notifications/style";

const TrailerTile = dynamic(() => import("@/components/anime/v2/TrailerTile"), { ssr: false });
/** La duree du repli, dans globals.css (`.as-carte-scene`). */
export const REPLI_MS = 440;

/** La bande-annonce d'une carte depliee : la banniere d'abord, la video des qu'elle joue. */
export default function SceneCarte({ trailer, image, titre }: { trailer: string | null; image?: string | null; titre: string }) {
  const [monte, setMonte] = useState<string | null>(null);
  const [ouverte, setOuverte] = useState(false);
  useEffect(() => {
    if (trailer) {
      setMonte(trailer);
      // Peinte fermee d'abord, sinon elle s'ouvre d'un coup.
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setOuverte(true)));
      return () => cancelAnimationFrame(id);
    }
    setOuverte(false);
    const id = window.setTimeout(() => setMonte(null), REPLI_MS);
    return () => window.clearTimeout(id);
  }, [trailer]);
  if (!monte) return null;
  return (
    <div className="as-carte-scene relative z-[3]" data-scene="" data-ouverte={ouverte || undefined}>
      <div>
        <div className="as-apercu-image">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {image && <img src={fondDe(image)} alt="" draggable={false} />}
          <TrailerTile ytId={monte} thumb={image} title={titre} simple auto />
          <div className="as-preview-videofade" aria-hidden />
        </div>
      </div>
    </div>
  );
}
