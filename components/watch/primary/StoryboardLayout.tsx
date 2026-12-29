import { useEffect, useState, type ComponentProps } from "react";
import { DefaultVideoLayout } from "@vidstack/react/player/layouts/default";
import { decoupe, type Segment } from "@/lib/watch/chapitres";
import { imagesChapitres } from "@/lib/watch/imagesChapitres";
import { hms, indexPlanche, type Storyboard } from "@/lib/watch/planche";
import { saveData } from "@/lib/fiche/store";

/** Les chapitres de l'episode, et de quoi prendre leurs images dans la video. */
export type SourceChapitres = {
  /** Anime, episode et lecteur ; null : ne rien prendre dans la video (planche, iPhone). */
  cle: string | null;
  segments: Segment[];
  duree: number;
  joueur: HTMLElement | null;
  /** hls.js, une fois branche : il connait deja les morceaux de l'episode. */
  moteur: () => any;
};

const MENU_OUVERT = ".vds-chapters-menu[data-open], .vds-chapters-menu-items[data-open]";

/** Les images des chapitres en index VTT, une fois TOUTES pretes et le menu ferme. */
function useImagesChapitres(c: SourceChapitres | undefined, debuts: number[], duree: number): string | undefined {
  const [vtt, setVtt] = useState<string | undefined>();
  const cle = debuts.join(",");
  useEffect(() => {
    setVtt(undefined);
    if (!c?.cle || !c.joueur || !cle || saveData()) return;
    const { joueur, moteur } = c;
    const arret = new AbortController();
    let url: string | undefined;
    void imagesChapitres({
      cle: c.cle, debuts, duree, moteur, signal: arret.signal,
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
  }, [c?.cle, c?.joueur, cle]);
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
 * L'image (0,75 a 1 Mo) se charge au premier survol du lecteur, ou d'elle-meme apres
 * CALME_S de lecture sans accroc, en priorite basse, pour que le menu Chapitres ait ses
 * images d'office (Luc, 30/12/2026). L'avance du flux n'est pas lisible ici (lecteur HLS du
 * navigateur, `buffered` couvre tout l'episode) : on compte donc du temps reellement joue.
 */
const CALME_S = 5;
export default function StoryboardLayout({
  storyboard,
  chapitres,
  ...props
}: { storyboard?: Storyboard; chapitres?: SourceChapitres } & ComponentProps<typeof DefaultVideoLayout>) {
  const [armed, setArmed] = useState(false);
  const [vtt, setVtt] = useState<string | undefined>();

  // A la seconde, comme la piste des chapitres : hls.js retouche la duree en cours de route.
  const duree = chapitres && Number.isFinite(chapitres.duree) ? Math.round(chapitres.duree) : 0;
  const debuts = chapitres && duree ? (decoupe(chapitres.segments, duree) ?? []).map((s) => s.start) : [];
  const cleDebuts = debuts.join(",");
  const joueur = chapitres?.joueur;
  const images = useImagesChapitres(storyboard ? undefined : chapitres, debuts, duree);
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
    if (!sprite || armed || !joueur || !cleDebuts || saveData()) return;
    let joue = 0, avant = -1;
    const h = window.setInterval(() => {
      const v = joueur.querySelector("video");
      const t = v?.currentTime ?? -1;
      // Une attente, un saut ou une pause : on recompte.
      joue = v && !v.paused && v.readyState >= 3 && t > avant && t - avant < 2 ? joue + 0.5 : 0;
      avant = t;
      if (joue >= CALME_S) setArmed(true);
    }, 500);
    return () => window.clearInterval(h);
  }, [sprite, armed, joueur, cleDebuts]);

  useEffect(() => {
    if (!storyboard || !armed) return;
    const { sprite, width, height } = storyboard;
    let url: string | undefined;
    let cancelled = false;
    const img = new Image();
    (img as any).fetchPriority = "low";
    img.onload = () => {
      if (cancelled) return;
      const cols = Math.floor(img.naturalWidth / width);
      const rows = Math.round(img.naturalHeight / height);
      if (!cols || !rows) return;
      const index = indexPlanche(storyboard, cols, cols * rows, debuts);
      url = URL.createObjectURL(new Blob([index], { type: "text/vtt" }));
      setVtt(url);
    };
    img.src = sprite;
    return () => {
      cancelled = true;
      setVtt(undefined);
      if (url) URL.revokeObjectURL(url);
    };
  }, [storyboard?.sprite, storyboard?.interval, storyboard?.width, storyboard?.height, armed, cleDebuts]);

  // `as-images-chapitres` : ces images ne valent que pour le menu, la barre a HoverPreview.
  return (
    <DefaultVideoLayout
      {...props}
      className={!vtt && images ? "as-images-chapitres" : undefined}
      thumbnails={vtt ?? images}
    />
  );
}
