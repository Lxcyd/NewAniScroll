import { useEffect, useState, type ComponentProps } from "react";
import { DefaultVideoLayout } from "@vidstack/react/player/layouts/default";

/** Planche de vignettes fournie par l'hote (anizone) : une image, des cases
 *  de `width`×`height` rangees ligne par ligne, une case toutes `interval` s. */
export type Storyboard = {
  sprite: string;
  interval: number;
  width: number;
  height: number;
};

const hms = (t: number) => {
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${s
    .toFixed(3)
    .padStart(6, "0")}`;
};

/**
 * DefaultVideoLayout + vignettes de survol tirees de la planche de l'hote.
 *
 * Pourquoi : un flux `noCors` (anizone) n'a pas d'apercu HoverPreview — ses
 * pixels sont illisibles et le CDN refuse tout XHR. Mais anizone publie sa
 * propre planche (storyboard.webp), qu'un <img> sans crossorigin charge tres
 * bien. Son index (storyboard.vtt) est, lui, verrouille par CORS : on le
 * REFAIT ici. Le nombre de colonnes varie d'un episode a l'autre (16 ou 60
 * mesures), on le lit donc dans la largeur de l'image.
 *
 * L'image (~1 Mo) ne se charge qu'au premier survol du lecteur : qui regarde
 * sans toucher la barre ne la paie pas.
 */
export default function StoryboardLayout({
  storyboard,
  ...props
}: { storyboard?: Storyboard } & ComponentProps<typeof DefaultVideoLayout>) {
  const [armed, setArmed] = useState(false);
  const [vtt, setVtt] = useState<string | undefined>();

  const sprite = storyboard?.sprite;
  useEffect(() => setArmed(false), [sprite]);

  /* Ecoute sur le document, pas sur `player.el` : au premier rendu l'instance
     n'a pas encore son element, et l'effet ne repasserait jamais. */
  useEffect(() => {
    if (!sprite || armed) return;
    const arm = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.("[data-media-player]")) setArmed(true);
    };
    document.addEventListener("pointerover", arm, true);
    return () => document.removeEventListener("pointerover", arm, true);
  }, [sprite, armed]);

  useEffect(() => {
    if (!storyboard || !armed) return;
    const { sprite, interval, width, height } = storyboard;
    let url: string | undefined;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const cols = Math.floor(img.naturalWidth / width);
      const rows = Math.round(img.naturalHeight / height);
      if (!cols || !rows) return;
      let out = "WEBVTT\n";
      for (let i = 0; i < cols * rows; i++) {
        const x = (i % cols) * width;
        const y = Math.floor(i / cols) * height;
        out += `\n${hms(i * interval)} --> ${hms((i + 1) * interval)}\n${sprite}#xywh=${x},${y},${width},${height}\n`;
      }
      url = URL.createObjectURL(new Blob([out], { type: "text/vtt" }));
      setVtt(url);
    };
    img.src = sprite;
    return () => {
      cancelled = true;
      setVtt(undefined);
      if (url) URL.revokeObjectURL(url);
    };
  }, [storyboard?.sprite, storyboard?.interval, storyboard?.width, storyboard?.height, armed]);

  /* Une planche refaite ici l'emporte ; sinon celles qu'on nous passe (la
     bande-annonce de la fiche, /w/sb du Worker). */
  return <DefaultVideoLayout {...props} thumbnails={vtt ?? props.thumbnails} />;
}
