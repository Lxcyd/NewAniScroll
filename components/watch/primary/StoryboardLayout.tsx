import { useEffect, useState, type ComponentProps } from "react";
import { DefaultVideoLayout } from "@vidstack/react/player/layouts/default";
import { decoupe, type Segment } from "@/lib/watch/chapitres";
import { imagesChapitres } from "@/lib/watch/imagesChapitres";
import { saveData } from "@/lib/fiche/store";

/** Planche de vignettes fournie par l'hote (anizone) : une image, des cases
 *  de `width`×`height` rangees ligne par ligne, une case toutes `interval` s. */
export type Storyboard = {
  sprite: string;
  interval: number;
  width: number;
  height: number;
};

/** De quoi prendre une image par chapitre dans la video, quand l'hote n'a pas de planche. */
export type SourceChapitres = {
  src: string;
  segments: Segment[];
  duree: number;
  joueur: HTMLElement | null;
  /** hls.js, une fois branche : il connait deja les morceaux de l'episode. */
  moteur: () => any;
};

const hms = (t: number) => {
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${s
    .toFixed(3)
    .padStart(6, "0")}`;
};

const MENU_OUVERT = ".vds-chapters-menu[data-open], .vds-chapters-menu-items[data-open]";

/** Les images des chapitres en index VTT, une fois TOUTES pretes et le menu ferme. */
function useImagesChapitres(c?: SourceChapitres): string | undefined {
  const [vtt, setVtt] = useState<string | undefined>();
  // A la seconde, comme la piste des chapitres : hls.js retouche la duree en cours de route.
  const duree = c && Number.isFinite(c.duree) ? Math.round(c.duree) : 0;
  const debuts = c && duree ? (decoupe(c.segments, duree) ?? []).map((s) => s.start) : [];
  const cle = debuts.join(",");
  useEffect(() => {
    setVtt(undefined);
    if (!c?.src || !c.joueur || !cle || saveData()) return;
    const { src, joueur, moteur } = c;
    const arret = new AbortController();
    let url: string | undefined;
    void imagesChapitres({
      src, debuts, duree, moteur, signal: arret.signal,
      lecture: () => joueur.querySelector("video"),
    }).then(async (images) => {
      // Menu deja ouvert : il garde sa forme, les images seront la a la prochaine ouverture.
      while (images && !arret.signal.aborted && document.querySelector(MENU_OUVERT)) await new Promise((r) => setTimeout(r, 300));
      if (!images || arret.signal.aborted) return;
      const corps = images.map((u, i) =>
        `${hms(Math.max(0, debuts[i] - (i ? 0.01 : 0)))} --> ${hms((debuts[i + 1] ?? duree + 60) - 0.01)}\n${u}\n`);
      url = URL.createObjectURL(new Blob([`WEBVTT\n\n${corps.join("\n")}`], { type: "text/vtt" }));
      setVtt(url);
    });
    return () => {
      arret.abort();
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.src, c?.joueur, cle]);
  return vtt;
}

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
  chapitres,
  ...props
}: { storyboard?: Storyboard; chapitres?: SourceChapitres } & ComponentProps<typeof DefaultVideoLayout>) {
  const [armed, setArmed] = useState(false);
  const [vtt, setVtt] = useState<string | undefined>();

  const images = useImagesChapitres(storyboard ? undefined : chapitres);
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

  // `as-images-chapitres` : ces images ne valent que pour le menu, la barre a HoverPreview.
  return (
    <DefaultVideoLayout
      {...props}
      className={!vtt && images ? "as-images-chapitres" : undefined}
      thumbnails={vtt ?? images}
    />
  );
}
