import Link from "next/link";
import { openFicheFromPreview } from "./openFromPreview";
import dynamic from "next/dynamic";
import { useSession } from "next-auth/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { animeHref } from "@/lib/prefs/clickTarget";
import { useDataSaver } from "@/lib/prefs/dataSaver";
import { pickTitle, useTitlePref } from "@/lib/prefs/titlePref";
import { peekLocalEntry, useLocalList } from "@/lib/list/localList";
import { fetchPreview, peekPreview, type PreviewData } from "@/lib/preview/previewStore";
import { largeurPage } from "@/lib/notifications/panneau";
import { lockPreview, unlockPreview } from "@/lib/preview/previewLock";
import PreviewBody from "./PreviewBody";
import TrailerAmbient from "./TrailerAmbient";
import { attachStage, detachStage } from "./stageStore";
import { isTrailerBlocked, subscribeBlocked } from "@/lib/preview/trailerBlocked";
import { storyboardFrames } from "@/lib/preview/trailerBars";

// Behind `listOpen`, which starts false: the editor is a full dialog with its
// own AniList mutations, and a visitor who only hovers cards never opens it.
// Deferring the import keeps it out of the preview chunk without changing when
// the dialog appears.
const ListEditor = dynamic(() => import("@/components/shared/listEditor"), {
  ssr: false,
});

export type AnchorRect = { top: number; left: number; width: number; height: number };

/**
 * Wider and taller than Hayase's 17.5rem × 20rem. Ours has to fully cover the
 * poster it pops over — a preview with the original card peeking out around it
 * reads as a rendering glitch — and our grids run larger posters than Hayase's.
 */
const WIDTH = 364;
/**
 * Taller than it was (424) because the meta row is now the info page's — score
 * with its rank, favourites, episodes with runtime and status — plus a chips
 * row. Those replaced a single line of "TV · 12 Episodes · Summer 2026 · 74%",
 * and they need the room.
 *
 * Nothing below the banner is a fixed height any more: the text column grows to
 * whatever is left and the synopsis takes the remainder, so this number decides
 * how much synopsis there is rather than leaving a gap under a clamped one.
 */
const HEIGHT = 468;
/**
 * How close to the window's SIDE the card may come.
 *
 * Wide enough for the drop shadow to land somewhere rather than being sliced off
 * by the viewport — the shadow is what makes the card read as floating above the
 * page, and a shadow cut down the middle reads as a bug instead. Sides only: see
 * `placeAt` for why the top and bottom are left free to overflow.
 */
const EDGE_GAP = 16;

/** Card surface. Kept in sync with the banner gradient in globals.css. */
const SURFACE = "#1a1a24";

/**
 * Artwork for the top 45 % of the card, and it is the INFO PAGE's chain, not
 * Hayase's: `bannerImage` already arrives resolved from /api/v2/preview (see
 * lib/images/heroBanner), and the cover stretches behind it when nothing wide
 * exists — exactly what the info page does.
 *
 * Two things deliberately absent. Hayase inserts the YouTube trailer thumbnail
 * between the two; it is a fine picture but it is not the one the info page
 * shows, and the card is a preview OF that page. And the grid poster we hover is
 * NOT used as a stand-in while the payload flies: it is a portrait cover in a
 * 16:9 slot, so painting it meant every card visibly swapped its banner a
 * fraction of a second after opening. Better to show nothing for that instant.
 */
function bannerUrl(data: PreviewData | null): string | null {
  if (!data) return null;
  return data.bannerImage ?? data.coverImage?.large ?? null;
}

export default function PreviewCard({
  id,
  rect,
  subscribeRect,
}: {
  id: number;
  rect: AnchorRect;
  /**
   * Register for the anchor's position while the page scrolls. See the provider:
   * the updates arrive outside React so that a scroll moves this card without
   * rebuilding it, trailer and glow included.
   */
  subscribeRect?: (cb: (rect: AnchorRect) => void) => () => void;
}) {
  const { t } = useTranslation();
  /**
   * Is the light coming from the player itself.
   *
   * The same condition TrailerStage mounts its blurred copy on — kept in step
   * by reading the same preference rather than by passing a flag through the
   * stage store, which would have to travel outside React to get here.
   */
  const dataSaver = useDataSaver();
  const liveGlow = !dataSaver;
  const { data: session } = useSession();
  const token = (session as any)?.user?.token ?? null;
  const titlePref = useTitlePref();

  const cardRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<PreviewData | null>(() => peekPreview(id) ?? null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  /** The live position — ahead of `pos` whenever the page is scrolling. */
  const posRef = useRef<{ top: number; left: number } | null>(null);
  /** null = trailer not started, true = unplayable (keep the banner), false = playing. */
  const [hideFrame, setHideFrame] = useState<boolean | null>(null);
  /** Fade in on decode rather than on mount — a half-painted banner is a flash too. */
  const [bannerReady, setBannerReady] = useState(false);
  /** Live transport state from the trailer. Artwork shows whenever it's false. */
  const [playing, setPlaying] = useState(false);
  /**
   * A-T-ON DÉJÀ VU L'IMAGE — et c'est une porte à sens unique, comme
   * `everDrewFrameRef` dans TrailerAmbient, pour exactement la même raison mais
   * sur l'autre chemin.
   *
   * EN PAUSE, LA LUMIÈRE REPARTAIT SUR L'AFFICHE. Quand la lueur vient du
   * lecteur lui-même (`liveGlow` : une seconde iframe floutée, cf.
   * TrailerStage), la couche ci-dessous s'efface pendant la lecture et la copie
   * du lecteur fait tout le travail. `playing` retombe à faux à chaque pause —
   * la couche revenait donc à pleine opacité, et comme elle ne reçoit AUCUNE
   * `frames` dans ce mode, elle n'avait jamais rien dessiné d'autre que la
   * bannière : mettre en pause rallumait la carte avec les couleurs de
   * l'affiche par-dessus une image de trailer restée à l'écran. D'où les deux
   * lumières qui n'ont rien à voir l'une avec l'autre.
   *
   * L'iframe de lueur, elle, reçoit le même `pauseVideo` que le lecteur
   * principal (cf. MIRRORED) : elle reste donc affichée sur sa dernière image.
   * Il suffit de ne plus lui repasser devant. Une pause fige la lumière, elle
   * ne la rembobine pas.
   */
  const [everPlayed, setEverPlayed] = useState(false);
  /* Remis à zéro au changement d'anime : la carte est réutilisée d'un titre à
     l'autre, et la porte doit se refermer avec le trailer qu'elle gardait. */
  useEffect(() => setEverPlayed(false), [id]);
  /** La copie floutée éclaire la carte : jusque-là, la lumière de l'affiche reste. */
  const [glowLive, setGlowLive] = useState(false);
  const onGlow = useCallback(() => setGlowLive(true), []);
  /*
   * The glow mounts WITH the player, not after it.
   *
   * Deferring it until the player was buffered looked like the obvious saving —
   * two elements pulling one file, and the one nobody looks at directly was
   * taking bandwidth from the one they do. It was a bad trade. A layer that
   * mounts while `playing` is already true is born at full opacity, because a
   * CSS transition does not run on the initial render, and it is born before it
   * has decoded a frame: a black blurred rectangle appearing in one step,
   * off-register with the card and behind the picture's clock. Starting both
   * together is what makes the fade-in a fade and the two copies agree.
   */
  /**
   * The list editor, opened from the card and rendered over everything.
   *
   * While it is open the card holds a preview lock (see lib/preview/previewLock):
   * without it, moving the pointer toward the dialog would leave the card, the
   * provider would close the card, and the dialog — a child of the card — would
   * be unmounted mid-reach.
   */
  const [listOpen, setListOpen] = useState(false);

  // Local list state drives the play-button label and the bookmark fill, the
  // same way Hayase reads its auth aggregator.
  useLocalList();
  const entry = peekLocalEntry(id);

  useEffect(() => {
    let cancelled = false;
    fetchPreview(id).then((d) => {
      if (!cancelled && d) setData(d);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  /**
   * Centred on the poster — held off the side edges, free to run off the top
   * and bottom.
   *
   * The two axes are not the same problem, which is what an all-round clamp got
   * wrong. VERTICALLY the card must be allowed to overflow: a poster near the
   * top of the window cannot hold a 468px card inside it, and pulling the card
   * down to fit DETACHES it from the thing it describes — it comes to rest over
   * a neighbouring row and the reader has to work out which poster it is
   * talking about. Half a card off the top is still unmistakably the card OF
   * the poster it covers.
   *
   * HORIZONTALLY the opposite holds, because the window's side is a hard visual
   * edge in a way the fold is not: a card flush against the glass has its
   * shadow and its rounded corners sliced off and reads as a rendering fault.
   * The nudge is bounded by construction — at most half the card's width can
   * ever be taken back, since a poster whose centre is on screen cannot be
   * further than that from the edge — so the card still overlaps its own
   * poster. It just stops touching the glass.
   *
   * `Math.max` last, and the order matters: on a window too narrow to hold the
   * card, `Math.min` alone would push it off to the left instead of the right.
   *
   * Rounded to whole pixels, which is not cosmetic bookkeeping: a poster is
   * rarely at an integer offset, so centring on it lands the card on half
   * pixels. Everything the card clips — the rounded corners, the video's box —
   * is then antialiased against whatever sits behind it, and a half-covered row
   * of pixels along the top of the picture reads as a one-pixel outline.
   */
  const placeAt = (r: AnchorRect) => ({
    left: Math.round(
      Math.max(EDGE_GAP, Math.min(r.left + r.width / 2 - WIDTH / 2, largeurPage() - WIDTH - EDGE_GAP)),
    ),
    top: Math.round(r.top + r.height / 2 - HEIGHT / 2),
  });
  useLayoutEffect(() => {
    const p = placeAt(rect);
    posRef.current = p;
    setPos(p);
    // `placeAt` is pure and reads nothing but its argument.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rect]);

  /**
   * Follow the anchor down the page without a render.
   *
   * The measurement still happens once per scroll frame in the provider; what
   * changes is where it lands. Writing the two offsets onto the element skips
   * the render entirely, and `posRef` keeps the value the next real render will
   * paint with — without it, any re-render for another reason (the payload
   * arriving, the trailer starting) would reassert the position the card had
   * when it opened and snap it back up the page.
   */
  useEffect(() => {
    if (!subscribeRect) return;
    return subscribeRect((r) => {
      const p = placeAt(r);
      posRef.current = p;
      const el = cardRef.current;
      if (!el) return;
      el.style.left = `${p.left}px`;
      el.style.top = `${p.top}px`;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscribeRect]);

  const onHide = useCallback((hidden: boolean) => setHideFrame(hidden), []);
  const onPlayingChange = useCallback((next: boolean) => {
    setPlaying(next);
    if (next) setEverPlayed(true);
  }, []);
  /**
   * How far through the trailer the shared player says it is.
   *
   * Only the ambient light uses it, and only because it cannot read the picture:
   * a cross-origin embed cannot be sampled, so the glow is composed from the
   * video's three published stills and this says which two to sit between.
   */
  const [progress, setProgress] = useState<number | null>(null);
  const onProgress = useCallback((p: number) => setProgress(p), []);

  /** The box the shared player draws over. It stays empty; it is only measured. */
  const slotRef = useRef<HTMLDivElement>(null);

  const title = data ? pickTitle(data.title, titlePref) : "";
  // Same treatment the info page gives its synopsis: translated on demand and
  // cached server-side, because AniList only ever ships English.
  const banner = bannerUrl(data);
  /**
   * Claim the shared player for this card, and give it back on the way out.
   *
   * The claim holds as soon as we have an id and the video hasn't been ruled
   * unplayable; `playing` is the finer, live state.
   *
   * There used to be a third condition: a cached verdict from our proxy, which
   * could say a video was region-blocked or deleted before we mounted anything.
   * That verdict came from an endpoint the proxy served, and the proxy is gone.
   * The embed now reports its own failure through `onError`, which is later —
   * the frame shows and then hides — but it is YouTube's own answer about the
   * visitor's own region rather than ours about our datacentre's.
   *
   * `listOpen` is a condition and not an oversight: the trailer used to be
   * paused while the list dialog was up — ambience for a card you glance at is
   * noise over a form you fill in — and that behaviour was lost when the preview
   * became a cross-origin embed with no element to pause. Releasing the stage
   * pauses the player and puts the artwork back, which is what it did before.
   */
  const trailerId = data?.trailer?.id ?? null;
  /*
   * Memoised, and not for tidiness: TrailerAmbient keys its blend loop on this
   * array, so a fresh one on every render would tear the loop down and rebuild
   * it several times a second — and the glow would restart from its first still
   * each time instead of drifting.
   */
  const glowFrames = useMemo(
    () => (trailerId ? storyboardFrames(trailerId) : null),
    [trailerId],
  );
  /*
   * A trailer already known to be unwatchable from here is never mounted again.
   *
   * The first hover of the session still mounts it and finds out — that is the
   * only way to learn, now that the answer comes from the player rather than
   * from a server that was guessing on the visitor's behalf. Every hover after
   * that keeps the artwork and asks nothing.
   *
   * Subscribed rather than read once: the verdict usually lands WHILE this very
   * card is open, and a card that only checked at mount would sit on a dead
   * frame until the pointer left.
   */
  const blocked = useSyncExternalStore(
    subscribeBlocked,
    () => isTrailerBlocked(trailerId),
    () => false,
  );
  useEffect(() => {
    const el = slotRef.current;
    if (!el || !trailerId || hideFrame || listOpen || blocked) return;
    setProgress(null);
    setGlowLive(false);
    attachStage("hover", {
      el,
      id: trailerId,
      handlers: { onPlaying: onPlayingChange, onHide, onProgress, onGlow },
    });
    return () => {
      detachStage("hover", el);
      // The player is shared, so it does not tell this card it has stopped — it
      // has already moved on. Put the artwork back ourselves.
      onPlayingChange(false);
    };
  }, [trailerId, hideFrame, listOpen, blocked, onPlayingChange, onHide, onProgress, onGlow]);

  /*
   * Open the real list editor rather than silently filing the anime under
   * "Planning".
   *
   * The button used to be a one-click toggle into PLANNING, which is a guess:
   * most of the time the thing you want from a card you are hovering is
   * "watching, episode 4" or a score. This is the same editor the info page
   * opens, so the choice is the same choice in both places — and it works
   * signed out too, editing the local list.
   */
  /**
   * The trailer used to be PAUSED while the list dialog was up — ambience for a
   * card you glance at is noise over a form you fill in — and resumed after,
   * with a flag so a trailer you had paused yourself stayed paused.
   *
   * That went through the <video> element, which no longer exists: the preview
   * is a cross-origin embed again. It is rebuildable over postMessage, and is
   * written down here rather than quietly dropped.
   */
  const onOpenList = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    lockPreview();
    setListOpen(true);
  };

  const closeList = useCallback(() => {
    setListOpen(false);
    // Releasing is what lets the provider close the card again — and it closes
    // it, since the pointer left long ago. See lib/preview/previewLock.
    unlockPreview();
  }, []);

  // A card torn down while the editor is open (route change, Escape handled
  // upstream) must not leave the lock held — nothing would ever release it and
  // every later hover would refuse to close.
  useEffect(
    () => () => {
      if (listOpen) unlockPreview();
    },
    [listOpen],
  );

  // Lifted from components/anime/v2/Hero.tsx (`hStyles`): the secondary action
  // there is rgba(255,255,255,.04) on a #2f3447 hairline at radius 11, and the
  // CTA is the brand gradient with its own glow. Hard-coded rather than read
  // from `--line-2`, which is declared inside the info page's CSS module and so
  // doesn't exist for a popup portalled to <body>.
  // The shape lives in globals.css (`.as-preview-iconbtn`): an inline
  // `background` beats any `:hover` rule, and these need one. The "on" state
  // travels as a data attribute for the same reason.

  return (
    <div
      ref={cardRef}
      data-preview-popup=""
      className="as-preview-root fixed z-[80]"
      style={{
        width: WIDTH,
        height: HEIGHT,
        // The live position, so a render triggered while the page scrolls
        // paints where the card actually is rather than where it opened.
        top: posRef.current?.top ?? pos?.top ?? 0,
        left: posRef.current?.left ?? pos?.left ?? 0,
        // Painted off-screen for one frame while we measure — otherwise the card
        // flashes at (0,0) before the layout effect places it.
        visibility: pos ? "visible" : "hidden",
      }}
    >
      {/* Ambient light, in two stages through ONE component: the artwork holds
          the glow from the first frame, then the trailer takes over and the
          light follows the video. Both stages go through the same projector
          stack, so the hand-off is a dissolve rather than one layer swapping
          for another.

          The clip box is the VIDEO's box, cut open on three sides: the glow may
          spill left, right and above as far as the blur reaches, and is cut dead
          at the bottom of the picture. Light coming off a screen doesn't wrap
          around to backlight the text under it. */}
      <div
        className="as-preview-ambient-clip pointer-events-none absolute -z-10"
        aria-hidden
        style={{
          /*
           * It steps aside for the real thing.
           *
           * While the trailer runs, the light comes from a blurred copy of the
           * PLAYER (see TrailerStage) — the actual moving picture, not an
           * interpolation between three stills. Two glows stacked would read as
           * one muddy one, so this fades out as that one fades in, on the same
           * 240 ms. Under Data Saver there is no second player, so this stays
           * and keeps doing the job.
           */
          /* `glowLive` (20/12/2026) : la copie démarre après l'image, l'affiche
             éclaire en attendant. Même porte à sens unique que `everPlayed`,
             ET PAS `playing` : une pause ne doit pas rendre la
             main à l'affiche (cf. la note sur `everPlayed` plus haut). Sans
             `liveGlow` — Data Saver, pas de second lecteur — cette couche est
             la seule lumière et ne s'efface jamais. */
          opacity: glowLive && liveGlow ? 0 : 1,
          transition: "opacity 240ms",
        }}
      >
        {/* `playing` is the card's own transport state, so the glow starts
            drifting exactly when the picture appears — and falls back to the
            banner when it does not. The frames are the video's own; see
            TrailerAmbient for why there are only three of them. */}
        <TrailerAmbient
          banner={banner}
          playing={playing}
          frames={liveGlow ? null : glowFrames}
          progress={progress}
        />
      </div>

      <div
        className="as-preview-card relative flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-card ring-1 ring-white/10"
        style={{
          // The bottom of the banner fades into this, so the gradient and the
          // card have to read the same value.
          ["--as-preview-bg" as any]: SURFACE,
          /* AUCUN FOND sur la carte elle-même (28/10/2026) : le corps a le sien,
             la bannière est couverte par l'image ou la bande-annonce. Pendant la
             lecture, l'image passe à opacity 0 et le lecteur (TrailerStage,
             couche à part) arrondit son propre coin : un fond sombre ici
             réapparaissait sous ce bord lissé, en liseré noir. */
          // Drop shadow ONLY, and a tight one.
          //
          // There used to be a second shadow here in the anime's dominant
          // colour. It looked like ambient light and it was not: a box-shadow
          // wraps all four sides, so it lit the card from underneath the
          // synopsis as much as from behind the video — which is exactly the
          // "glow all around the window" that the real ambient layer is clipped
          // to avoid. One source of light per card.
          //
          // The negative spread is what removes the dark outline that used to
          // trace the rounded corners. A rounded edge is antialiased — its
          // outermost pixels are half-covered by definition, at any position and
          // any zoom — so whatever sits directly BEHIND the card shows through
          // them. With the shadow reaching the corners, that was 50 % black
          // between a bright picture and a bright page, which is exactly how a
          // one-pixel line is drawn. Pulled 12 px inside the box, the shadow no
          // longer touches any edge the eye follows; it still falls below the
          // card, which is all it was ever for.
          boxShadow: "0 18px 38px -12px rgba(0,0,0,.62)",
        }}
      >
        {/* The surface, not black, behind the picture. Nothing legitimately
            shows through here — banner and trailer both cover the box — so the
            only thing this colour ever paints is the antialiased edge where the
            rounded clip meets it, and against black that edge was a visible
            dark outline. Matching the card makes the seam the card. */}
        {/* Plus de fond propre (28/10/2026) : celui de la carte, en retrait
            d'un pixel, est derrière — un second, au bord de l'arrondi, y
            redessinait le trait. */}
        <div
          className="as-preview-banner relative h-[45%] shrink-0 cursor-pointer"
          /* Le haut de la carte ouvre la fiche (openFromPreview) : c'est là
             que tombe le clic donné à l'affiche quand la carte s'est ouverte
             par-dessus. */
          onClick={(e) => openFicheFromPreview(e, e.currentTarget)}
        >
          {/* No radius on any of these: see the note in NativeTrailer — the card
              owns the corners, and a second curve at the same radius only draws
              a seam. Pas de squelette tant que la banniere manque (20/11/2026,
              Luc) : l'emplacement reste au fond de la carte. */}
          {banner && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={banner}
              alt=""
              draggable={false}
              // Both paths matter: `complete` covers the warm case, where the
              // banner is already in the HTTP cache (see warmImage) and the load
              // event fired before React attached a handler.
              ref={(node) => {
                if (node?.complete) setBannerReady(true);
              }}
              onLoad={() => setBannerReady(true)}
              // h-full w-full, not `size-full`: Tailwind 3.3 here, `size-*` is 3.4+.
              className={`h-full w-full object-cover transition-opacity duration-300 ${
                /* `everPlayed`, PAS `playing` (28/10/2026) : la moindre pause
                   (tampon, changement de qualité) rendait l'affiche SOUS le
                   lecteur resté affiché — deux arrondis lissés empilés au même
                   bord, le halo n'y passait plus qu'à moitié : liseré sombre. */
                bannerReady && !(everPlayed && hideFrame !== true) ? "opacity-100" : "opacity-0"
              }`}
            />
          )}
          {/* The slot the shared player draws over — see TrailerStage. It holds
              no picture of its own; it exists to be MEASURED, so the player can
              sit exactly here without ever being moved into the card (which
              would reload its iframe and undo the whole point). */}
          <div ref={slotRef} className="absolute inset-0" aria-hidden />
        </div>

        <PreviewBody id={id} data={data} token={token} surface={SURFACE} onOpenList={onOpenList} />
      </div>

      {/* The list editor, portalled to <body> rather than left inside the card.
          Inside, it would inherit the card's stacking context and its clipping,
          and a full-screen dialog cannot live inside a 364 px box that hides its
          overflow. The card still owns it — it mounts and unmounts with the
          card, and holds the preview lock for as long as it is open. */}
      {listOpen &&
        data &&
        createPortal(
          <ListEditor
            animeId={id}
            session={session}
            stats={entry?.status || undefined}
            prg={entry?.progress ?? 0}
            max={data.episodes ?? undefined}
            // The editor wants the info page's full media object; the preview
            // payload is a slice of the same AniList entry, and the fields it
            // reads (id, title, episodes, cover) are all in it.
            info={data as any}
            close={closeList}
          />,
          document.body,
        )}
    </div>
  );
}
