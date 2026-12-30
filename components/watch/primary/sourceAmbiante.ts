import { sobres } from "@/lib/player/lumieresDouces";

export type VueAmbiante = {
  ecran: "noir" | "image" | "vignette" | "video";
  image: { canvas: HTMLCanvasElement } | null;
};

/** Ce qui est A L'ECRAN, et rien d'autre : c'est ce que les lumieres projettent, comme
 *  le moteur du PC (LiveAmbient). `cle` change quand la source change. */
export function sourceAmbiante(el: HTMLElement | null | undefined, v: VueAmbiante): { cle: string; source: CanvasImageSource } | null {
  if (v.ecran === "image" && v.image) return { cle: `image ${v.image.canvas.dataset.cle ?? ""}`, source: v.image.canvas };
  const video = sobres() ? null : el?.querySelector("video");
  if (video && video.readyState >= 2 && video.videoWidth > 0 && (v.ecran === "video" || !video.paused || video.played.length > 0))
    return { cle: "video", source: video };
  // Android apres un plantage : l'image de l'episode, jamais la video (lib/player/lumieresDouces).
  if (sobres() && v.image) return { cle: `image ${v.image.canvas.dataset.cle ?? ""}`, source: v.image.canvas };
  if (v.ecran !== "vignette" && !sobres()) return null;
  const img = el?.querySelector<HTMLImageElement>("img.as-poster");
  return img?.complete && img.naturalWidth ? { cle: img.currentSrc, source: img } : null;
}
