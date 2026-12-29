export type VueAmbiante = {
  ecran: "noir" | "image" | "vignette" | "video";
  image: { canvas: HTMLCanvasElement } | null;
};

/** Ce qui est A L'ECRAN, et rien d'autre : c'est ce que les lumieres projettent, comme
 *  le moteur du PC (LiveAmbient). `cle` change quand la source change. */
export function sourceAmbiante(el: HTMLElement | null | undefined, v: VueAmbiante): { cle: string; source: CanvasImageSource } | null {
  if (v.ecran === "image" && v.image) return { cle: `image ${v.image.canvas.dataset.cle ?? ""}`, source: v.image.canvas };
  const video = el?.querySelector("video");
  if (video && video.readyState >= 2 && video.videoWidth > 0 && (v.ecran === "video" || !video.paused || video.played.length > 0))
    return { cle: "video", source: video };
  if (v.ecran !== "vignette") return null;
  const img = el?.querySelector<HTMLImageElement>("img.as-poster");
  return img?.complete && img.naturalWidth ? { cle: img.currentSrc, source: img } : null;
}
