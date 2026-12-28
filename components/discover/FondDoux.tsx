import { useEffect, useRef } from "react";

/**
 * Le fond flou d'une carte de Decouvrir, au doigt (23/12/2026).
 *
 * `filter: blur()` sur un fond plein ecran qui glisse doublait le temps de chaque
 * image. Ici l'image est copiee UNE fois en tout petit, et c'est
 * l'agrandissement qui l'adoucit. Le canvas n'est jamais relu : peu importe que
 * l'image vienne d'un autre domaine.
 */
export default function FondDoux({ src, className }: { src: string | null; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!src) return;
    let vivant = true;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      const c = ref.current;
      const ctx = c?.getContext("2d");
      if (!vivant || !c || !ctx || !img.naturalHeight) return;
      // Tout petit d'abord, puis agrandi par etapes : en un seul saut, on voyait
      // les carres.
      const ratio = img.naturalWidth / img.naturalHeight;
      let source: CanvasImageSource = img;
      for (const h of [84, 168, 336]) {
        const cible = h === 336 ? c : document.createElement("canvas");
        cible.height = h;
        cible.width = Math.max(1, Math.round(ratio * h));
        const x = h === 336 ? ctx : cible.getContext("2d");
        if (!x) return;
        x.imageSmoothingQuality = "high";
        x.drawImage(source, 0, 0, cible.width, h);
        source = cible;
      }
    };
    img.src = src;
    return () => {
      vivant = false;
    };
  }, [src]);
  return <canvas ref={ref} width={1} height={1} aria-hidden className={className} style={{ filter: "none", willChange: "auto", objectFit: "cover" }} />;
}
