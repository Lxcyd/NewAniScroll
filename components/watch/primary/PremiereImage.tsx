import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PremiereImage as Image } from "@/lib/watch/premiereImage";

const useLayout = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Au-dela, une vraie attente : on la signale. */
const ROUE_MS = 1500;

/* Les images deja montrees : le fondu d'entree (globals.css, as-apparait) ne
   joue qu'a la PREMIERE apparition. Le canvas passe de l'attente au lecteur
   dans un nouvel element : le rejouer la ferait clignoter. */
const montrees = new WeakSet<HTMLCanvasElement>();

/**
 * La premiere image de la video, preparee par la fiche (lib/watch/premiereImage),
 * a la place de tout ecran d'attente. Le canvas est DEPLACE et non recopie :
 * il passe de l'attente de la page au lecteur dans le meme rendu, sans trou.
 */
export default function PremiereImage({ image, off = false }: { image: Image; off?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [apparait] = useState(() => !montrees.has(image.canvas));
  useEffect(() => {
    montrees.add(image.canvas);
  }, [image]);
  useLayout(() => {
    const boite = ref.current;
    if (!boite) return;
    const c = image.canvas;
    c.style.cssText = "display:block;width:100%;height:100%;object-fit:contain";
    boite.appendChild(c);
    return () => {
      if (c.parentNode === boite) boite.removeChild(c);
    };
  }, [image]);
  const [roue, setRoue] = useState(false);
  useEffect(() => {
    if (off) return setRoue(false);
    const id = window.setTimeout(() => setRoue(true), ROUE_MS);
    return () => window.clearTimeout(id);
  }, [off]);
  return (
    <div className={`as-premiere${apparait ? " as-apparait" : ""}${off ? " as-premiere-off" : ""}`} aria-hidden>
      <div ref={ref} className="h-full w-full" />
      {roue && (
        <div className="absolute inset-0 grid place-items-center">
          <div
            className="animate-spin rounded-full"
            style={{ width: 44, height: 44, border: "3px solid rgba(255,255,255,0.18)", borderTopColor: "#E94560" }}
          />
        </div>
      )}
    </div>
  );
}

/** L'image ou la vignette, composee sans lire les pixels (lib/watch/cadreOuVignette). */
export function ImageComposee({ canvas }: { canvas: HTMLCanvasElement }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayout(() => {
    canvas.style.cssText = "display:block;width:100%;height:100%;object-fit:contain";
    ref.current?.replaceChildren(canvas);
  }, [canvas]);
  return <div ref={ref} className="as-composee" aria-hidden />;
}

/** La meme, seule dans le cadre 16/9 de l'attente (avant que le lecteur existe). */
export function AttenteImage({ image }: { image: Image }) {
  return (
    <div
      className="relative h-full w-full overflow-hidden"
      style={{
        aspectRatio: ratioImage(image) || "16/9",
        borderRadius: "var(--video-border-radius, 12px)",
      }}
    >
      <PremiereImage image={image} />
    </div>
  );
}

/** `null` a moins d'un demi-pour-cent de 16/9, comme le lecteur. */
export function ratioImage(image: Image | null | undefined): string | null {
  if (!image) return null;
  const { width: w, height: h } = image.canvas;
  return Math.abs(w / h - 16 / 9) < 0.009 ? null : `${w}/${h}`;
}
