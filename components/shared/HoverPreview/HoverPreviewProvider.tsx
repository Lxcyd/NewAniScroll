import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/router";

import { PREVIEW_ATTR } from "@/lib/preview/anchor";
import { isPreviewLocked, onPreviewUnlocked } from "@/lib/preview/previewLock";
import { fetchPreview } from "@/lib/preview/previewStore";
import { isTrailerBlocked } from "@/lib/preview/trailerBlocked";
import { getDataSaver } from "@/lib/prefs/dataSaver";
import { startViewportPrefetch } from "@/lib/preview/viewportPrefetch";
import { usePreviewPrefs } from "@/lib/prefs/previewPrefs";
import PreviewCard, { type AnchorRect } from "./PreviewCard";
import PreviewSheet from "./PreviewSheet";
import TrailerStage from "./TrailerStage";
import { prepareTrailer } from "./stageStore";

/**
 * Site-wide anime hover preview — a port of Hayase's card preview
 * (`ui/cards/small.svelte` + the `hover` action in `modules/navigate.ts`),
 * mounted once in _app.
 *
 * Two deliberate departures from the original, both forced by this codebase:
 *
 *  1. Hayase renders the preview as an absolutely-positioned CHILD of the card.
 *     Our carousels are `overflow-x-scroll`, which would clip it, so the card is
 *     portalled to <body> and positioned against the anchor's rect. Same
 *     geometry — centred on the card, spilling over its neighbours.
 *  2. Hayase attaches the hover action per card. We have no shared card
 *     component (see lib/preview/anchor.ts), so one delegated `pointerover`
 *     listener on `document` finds the nearest `data-anime-preview` ancestor.
 *
 * The timing is Hayase's in shape — a delay re-armed on every `pointermove`, so
 * the card appears when the pointer STOPS on a poster and never while it is
 * travelling across one — but not in length. The length is the viewer's now:
 * see `lib/prefs/previewPrefs.ts`, which also holds the reasoning that used to
 * live here and sets the floor of the range.
 *
 * SEULE LA MAIN OUVRE LA CARTE (Luc, 30/12/2026). Une affiche amenée sous un
 * curseur immobile par la molette, le pavé tactile ou un carrousel n'est pas un
 * survol : `pointerover` se contente de la noter, et c'est un vrai déplacement
 * de la souris (`pointermove`) qui lance le compte à rebours.
 */

/** Below this the popup would cover most of the viewport — not worth showing. */
const MIN_VIEWPORT_WIDTH = 1024;

/**
 * Temps passé sur une affiche avant d'y démarrer la bande-annonce, cachée et
 * muette (20/12/2026). Le délai d'ouverture (300 ms par défaut) était perdu :
 * la vidéo n'était demandée qu'une fois la carte ouverte. Assez long pour
 * qu'une souris qui traverse une rangée ne charge rien.
 */
const PREPARE_MS = 80;

/**
 * Déplacement exigé après un défilement avant qu'un survol compte de nouveau.
 * Lever deux doigts du pavé tactile fait trembler le curseur d'un ou deux
 * pixels : sans cette marge, la carte s'ouvrirait à la fin du défilement.
 */
const REPRISE_PX = 6;

type OpenState = {
  id: number;
  el: HTMLElement;
  rect: AnchorRect;
};

function rectOf(el: HTMLElement): AnchorRect {
  const r = el.getBoundingClientRect();
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

export default function HoverPreviewProvider() {
  const router = useRouter();
  const prefs = usePreviewPrefs();
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState<OpenState | null>(null);

  // Read inside the DOM listeners, which are bound once and must not close over
  // a stale `open`.
  const openRef = useRef<OpenState | null>(null);
  openRef.current = open;

  /**
   * The open card's own "you moved" handler, while it is mounted.
   *
   * One card exists at a time, so this is a single slot rather than a list. The
   * identity of {@link subscribeRect} never changes, so subscribing costs the
   * card one effect for its whole life.
   */
  const rectListener = useRef<((rect: AnchorRect) => void) | null>(null);
  const subscribeRect = useCallback((cb: (rect: AnchorRect) => void) => {
    rectListener.current = cb;
    return () => {
      if (rectListener.current === cb) rectListener.current = null;
    };
  }, []);

  // Only on a real pointer: a touch device fires a synthetic hover on tap, which
  // would pop the card over the link the user just pressed.
  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    // The viewer's switch is ANDed with the two conditions the device imposes:
    // turning it on cannot make a preview work on a touch screen.
    const apply = () =>
      setEnabled(prefs.enabled && mq.matches && window.innerWidth >= MIN_VIEWPORT_WIDTH);
    apply();
    mq.addEventListener("change", apply);
    window.addEventListener("resize", apply);
    return () => {
      mq.removeEventListener("change", apply);
      window.removeEventListener("resize", apply);
    };
  }, [prefs.enabled]);

  /**
   * Warm the connection the trailer will need, at page load rather than at
   * hover. A cold origin costs a DNS lookup plus a TLS handshake before the
   * first byte of video moves, and that is most of the delay between the card
   * appearing and the picture starting — doing it up front takes it off the
   * critical path entirely.
   *
   * Back to YouTube's own hosts. This warmed our Worker while trailers were
   * proxied MP4s; the proxy is gone and the preview is an embed again, so the
   * origins that matter are the embed document, its images and the media host.
   */
  useEffect(() => {
    if (!enabled) return;
    const links = [
      // The host EmbedTrailer actually loads — warming www.youtube.com while the
      // frame goes to youtube-nocookie buys nothing.
      ["preconnect", "https://www.youtube-nocookie.com"],
      // Where the player fetches its poster — the first pixels the viewer sees.
      //
      // The MEDIA host is deliberately absent: googlevideo hostnames are minted
      // per session and per region (rr3---sn-<random>), so pinning one would
      // warm a door this visitor will never walk through.
      ["preconnect", "https://i.ytimg.com"],
      // Le code du lecteur lui-même (TrailerTile le chauffe aussi).
      ["preconnect", "https://www.youtube.com"],
      /*
       * The player's anti-bot script comes off google.com, and it is IN the
       * boot's critical path — the player will not start without it.
       *
       * Taken from lite-youtube-embed's warm list, which is the most-measured
       * public work on this. It is the one host we were missing; the ad hosts
       * it also warms are marked "not certain if in the critical path" in that
       * project's own comments, and a preconnect we cannot justify is a
       * connection opened on the visitor's behalf for nothing.
       */
      ["preconnect", "https://www.google.com"],
    ].map(([rel, href]) => {
      const link = document.createElement("link");
      link.rel = rel;
      link.href = href;
      // PAS de `crossOrigin` : ces connexions servent à une iframe et à ses
      // scripts, qui en ouvrent des « créditées ». Anonymes, elles ne sont pas
      // réutilisées et tout était rouvert au moment du survol.
      document.head.appendChild(link);
      return link;
    });
    return () => links.forEach((l) => l.remove());
  }, [enabled]);

  // Payloads and banners for the cards already on screen, so a hover finds the
  // artwork in cache instead of starting its download. See viewportPrefetch.
  useEffect(() => {
    // Apercu eteint ou ecran tactile : seulement ce qu'il faut aux infos des affiches.
    return startViewportPrefetch(enabled);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setOpen(null);
      return;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    let pendingEl: HTMLElement | null = null;
    /** Last pointer position seen, so a re-fired event at rest isn't movement. */
    let lastPos: { x: number; y: number } | null = null;
    /** L'affiche sous le curseur, qui attend un vrai mouvement pour s'armer. */
    let candidate: HTMLElement | null = null;
    /** Où était le curseur au dernier défilement ; null dès que la main a repris. */
    let repos: { x: number; y: number } | null = null;

    /** La main a-t-elle déplacé le curseur, ou est-ce la page qui a glissé ? */
    const aBouge = (p: PointerEvent) => {
      if (repos) return Math.hypot(p.clientX - repos.x, p.clientY - repos.y) > REPRISE_PX;
      return !!lastPos && (lastPos.x !== p.clientX || lastPos.y !== p.clientY);
    };
    /**
     * A button is down somewhere on the page.
     *
     * The press is the whole reason: dragging a carousel scrolls posters PAST a
     * pointer that never moves, so `pointerover` fires on card after card while
     * `pointermove` — the thing that re-arms the countdown — never does. The
     * countdown therefore ran to term mid-drag and the card opened over the row
     * being dragged, then travelled with it. Closing on `pointerdown` was not
     * enough: it only kills the countdown that was already running, not the ones
     * the drag itself arms afterwards. Nothing is armed while the button is
     * held, and the drag ends with no preview until the hand moves again — which
     * is also the right answer for the press that turns out to be a plain click.
     */
    let pressed = false;

    const cancel = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      pendingEl = null;
    };

    /** L'affiche dont on prépare la vidéo. Survit à l'ouverture de sa carte :
     *  la lâcher là mettrait en pause la vidéo que la carte vient réclamer. */
    let preparedEl: HTMLElement | null = null;
    let prepTimer: ReturnType<typeof setTimeout> | null = null;
    const unprepare = () => {
      if (prepTimer) clearTimeout(prepTimer);
      prepTimer = null;
      preparedEl = null;
      prepareTrailer(null);
    };
    const prepare = (el: HTMLElement) => {
      if (preparedEl === el) return;
      unprepare();
      if (getDataSaver()) return;
      const id = Number(el.getAttribute(PREVIEW_ATTR));
      if (!Number.isFinite(id) || id <= 0) return;
      preparedEl = el;
      prepTimer = setTimeout(async () => {
        prepTimer = null;
        const trailer = (await fetchPreview(id))?.trailer?.id;
        if (preparedEl !== el || !trailer || isTrailerBlocked(trailer)) return;
        prepareTrailer(trailer);
      }, PREPARE_MS);
    };

    const close = () => {
      candidate = null;
      cancel();
      unprepare();
      // The card has a dialog of its own open — reaching for it means leaving
      // the card, and that must not be read as "done with the preview".
      if (isPreviewLocked()) return;
      if (openRef.current) setOpen(null);
    };

    const show = (el: HTMLElement) => {
      const id = Number(el.getAttribute(PREVIEW_ATTR));
      if (!Number.isFinite(id) || id <= 0 || !el.isConnected) return;
      const rect = rectOf(el);
      if (!rect.width || !rect.height) return;
      setOpen({
        id,
        el,
        rect,
      });
    };

    /** La page défile : l'attente en cours tombe, il faudra rebouger la souris. */
    const freeze = (pos: { x: number; y: number } | null) => {
      repos = pos;
      if (!pendingEl) return;
      candidate = pendingEl;
      cancel();
      unprepare();
    };

    /** (Re)start the countdown for `el`. Called on every move of the hand. */
    const armCountdown = (el: HTMLElement) => {
      if (timer) clearTimeout(timer);
      pendingEl = el;
      timer = setTimeout(() => {
        timer = null;
        pendingEl = null;
        show(el);
      }, prefs.delay);
    };

    /**
     * Le bouton est-il enfoncé — MAINTENANT, d'après l'événement lui-même.
     *
     * `pressed` est un cache, et un cache de cette nature est une classe de
     * bugs, pas un bug : chaque geste qui avale son `pointerup` le laisse posé,
     * et plus AUCUN survol ne s'arme de toute la vie de la page. On a déjà
     * rattrapé `pointercancel`, `dragend`, `drop` et `blur` un par un ; il
     * suffit d'un avaleur de plus, jamais prévu, pour rendre la page muette.
     *
     * `PointerEvent.buttons` porte la vérité sur chaque événement, sans
     * mémoire à tenir. Le lire ICI, à l'instant d'armer, retire au cache tout
     * pouvoir de bloquer : il ne sert plus que de repli quand l'événement ne
     * dit rien (ce qui n'arrive pas sur un vrai pointeur).
     */
    const boutonEnfonce = (e?: Event) => {
      const b = (e as PointerEvent | undefined)?.buttons;
      return typeof b === "number" ? b !== 0 : pressed;
    };

    const arm = (el: HTMLElement, e?: Event) => {
      // Already showing this card — nothing to do.
      if (openRef.current?.el === el) return;
      // A drag in progress, or a click being made: not a hover.
      if (boutonEnfonce(e)) {
        unprepare();
        return cancel();
      }
      armCountdown(el);
      prepare(el);
      // Start the fetch immediately: the wait for stillness buys nothing here,
      // and the card is mounted before the response lands either way.
      const id = Number(el.getAttribute(PREVIEW_ATTR));
      if (Number.isFinite(id) && id > 0) void fetchPreview(id);
      prefetchNeighbours(el);
    };

    /**
     * Warm the two cards on either side of the one under the pointer.
     *
     * Hovering a card is almost never the first thing that happens to it — the
     * pointer arrives along a row. By the time it settles on the next poster,
     * that poster's payload (and, through previewStore, its banner) is already
     * in hand, so the card opens filled instead of opening bare and catching up
     * half a second later.
     *
     * This costs nothing in a sweep: every card crossed would have been fetched
     * on its own hover anyway, and previewStore dedupes for the life of the
     * page. It only moves the work earlier.
     */
    const prefetchNeighbours = (el: HTMLElement) => {
      const all = Array.from(
        document.querySelectorAll<HTMLElement>(`[${PREVIEW_ATTR}]`),
      );
      const i = all.indexOf(el);
      if (i < 0) return;
      for (const sibling of [all[i - 1], all[i + 1]]) {
        const id = Number(sibling?.getAttribute(PREVIEW_ATTR));
        if (Number.isFinite(id) && id > 0) void fetchPreview(id);
      }
    };

    const anchorAt = (target: EventTarget | null): HTMLElement | null => {
      const node = target as Element | null;
      if (!node || typeof node.closest !== "function") return null;
      return node.closest(`[${PREVIEW_ATTR}]`) as HTMLElement | null;
    };

    /**
     * LE VERROU DU BOUTON ENFONCÉ SE RELIT SUR CHAQUE ÉVÉNEMENT, il ne se
     * mémorise pas.
     *
     * `pressed` était posé au `pointerdown` et levé au `pointerup` — et tout
     * geste qui avale le `pointerup` le laissait posé POUR TOUJOURS : plus aucun
     * survol ne s'armait de toute la vie de la page. Les avaleurs sont
     * nombreux : un glisser-déposer natif (attraper une jaquette, que le
     * navigateur transforme en `dragstart`, puis `dragend` — jamais de
     * `pointerup`), un relâchement au-dessus d'une fenêtre d'un autre programme,
     * une capture de pointeur perdue.
     *
     * `PointerEvent.buttons` porte la réponse sur CHAQUE événement : zéro veut
     * dire qu'aucun bouton n'est enfoncé, maintenant, quoi qu'il se soit passé
     * avant. Le verrou n'est donc plus qu'un cache de cette valeur, et il se
     * répare tout seul au premier mouvement qui suit le geste perdu.
     */
    const syncPressed = (e: Event) => {
      const b = (e as PointerEvent).buttons;
      if (typeof b === "number") pressed = b !== 0;
    };

    const onPointerOver = (e: Event) => {
      syncPressed(e);
      const p = e as PointerEvent;
      // Curseur déjà posé au chargement : sa position n'est pas un mouvement.
      if (!lastPos) lastPos = { x: p.clientX, y: p.clientY };
      const node = e.target as Element | null;
      if (!node || typeof node.closest !== "function") return;
      // Inside the popup itself — that's still "hovering the preview".
      if (node.closest("[data-preview-popup]")) {
        candidate = null;
        cancel();
        return;
      }
      const anchor = anchorAt(e.target);
      if (!anchor) return close();
      // Une AUTRE affiche a glissé sous un curseur immobile : ce qui était
      // ouvert ou en attente ne vaut plus, et elle-même n'ouvre rien.
      if (!aBouge(p) && anchor !== pendingEl && anchor !== openRef.current?.el) close();
      // Le `pointermove` qui suit un vrai déplacement l'arme aussitôt.
      candidate = anchor;
    };

    // Every move restarts the countdown, so the card only opens once the pointer
    // settles. Without it, sweeping a row would flash a card per poster crossed.
    //
    // "Every move" is meant literally: no slop, no threshold. A single pixel of
    // drift is the hand still choosing, and letting small displacements through
    // is exactly what let a fidgeting pointer open cards it never stopped on.
    // Only a position that has not changed at all counts as at rest — which is
    // why the previous coordinates are compared rather than just counting the
    // event: browsers do emit pointermove without displacement.
    const onPointerMove = (e: Event) => {
      const wasPressed = pressed;
      syncPressed(e);
      /* LE VERROU VIENT DE SE LEVER, et rien n'attend. C'est le geste qui a
         avalé son `pointerup` : sans ce rattrapage, la jaquette sous le
         pointeur resterait muette jusqu'à ce qu'on aille en survoler une autre,
         puisque `pointerover` ne se redéclenche pas sans changer d'élément.
         Uniquement sur la TRANSITION, pour ne pas rouvrir une carte que la
         touche Échap vient de fermer. */
      if (wasPressed && !pressed && !pendingEl && !openRef.current) {
        candidate = anchorAt(e.target);
      }
      const p = e as PointerEvent;
      const moved = aBouge(p);
      lastPos = { x: p.clientX, y: p.clientY };
      if (!moved) return;
      repos = null;
      if (pressed) return;
      const under = anchorAt(e.target);
      if (candidate && candidate === under) {
        candidate = null;
        arm(under, e);
      } else if (pendingEl && pendingEl === under) {
        armCountdown(pendingEl);
      }
    };

    // Molette et pavé tactile. Écouté en plus de `scroll` : certaines rangées
    // changent de carte à la molette sans rien faire défiler.
    const onWheel = (e: WheelEvent) => freeze({ x: e.clientX, y: e.clientY });

    // The card travels with the page.
    //
    // Hayase gets this for free: its popup is a CHILD of the poster, so it
    // scrolls because the poster does. Ours is portalled to <body> and
    // positioned, so "moves with the page" has to be re-created — one rAF per
    // scroll frame, re-measuring the anchor and handing the new rect down.
    //
    // Handed down through a subscription rather than through state. Publishing
    // a new `open` object per scroll frame re-rendered the whole card — the
    // trailer, the ambient stack, the synopsis — and its own layout effect then
    // re-rendered it a second time to apply the position: two full React passes
    // per frame, during a scroll, which is exactly when the browser has the
    // least to spare. The card moves itself now (see PreviewCard), and `rect` is
    // kept in step for whatever renders next.
    let raf = 0;
    const onScroll = (e: Event) => {
      // Inertie, clavier, flèches d'un carrousel : l'affiche visée s'en va.
      if (pendingEl && (e.target as Node | null)?.contains?.(pendingEl)) freeze(lastPos);
      if (raf || !openRef.current) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const live = openRef.current;
        if (!live) return;
        if (!live.el.isConnected) return close();
        live.rect = rectOf(live.el);
        rectListener.current?.(live.rect);
      });
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };

    // Clicking a card navigates; dragging a carousel shouldn't drag a popup
    // along. But a press INSIDE the popup is aimed at the popup — this listener
    // is on `document` in the capture phase, so without the exemption it tore
    // the card down before pause / mute / favourite ever saw their own click.
    const onPointerDown = (e: Event) => {
      const node = e.target as Element | null;
      if (node && typeof node.closest === "function" && node.closest("[data-preview-popup]")) {
        return;
      }
      pressed = true;
      close();
    };
    const onPointerUp = () => {
      pressed = false;
    };
    // Alt-tab pendant un glissement : sans ca, la page revient avec un bouton
    // encore "enfonce" pour toujours, et plus aucun survol ne s'arme.
    const onBlur = () => {
      pressed = false;
      close();
    };

    // Dialog dismissed: the pointer is long gone from the card by then, so the
    // card goes too rather than lingering as a ghost.
    const unsubscribe = onPreviewUnlocked(() => setOpen(null));

    document.addEventListener("pointerover", onPointerOver, true);
    document.addEventListener("pointermove", onPointerMove, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    // Sur `window` et pas `document` : un relachement hors de la page (au-dessus
    // de la barre de defilement, ou apres etre sorti de la fenetre) doit quand
    // meme rendre le survol, sans quoi la page reste sourde jusqu'au clic
    // suivant.
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerUp, true);
    /* Le glisser-déposer natif : attraper une jaquette peut devenir un
       `dragstart`, et le navigateur ne rend alors JAMAIS de `pointerup`. */
    window.addEventListener("dragend", onPointerUp, true);
    window.addEventListener("drop", onPointerUp, true);
    document.addEventListener("scroll", onScroll, true);
    document.addEventListener("wheel", onWheel, { capture: true, passive: true });
    document.addEventListener("keydown", onKey);
    // Pointer left the window entirely — no further pointerover will arrive.
    document.addEventListener("mouseleave", close);
    window.addEventListener("blur", onBlur);

    return () => {
      cancel();
      unprepare();
      unsubscribe();
      document.removeEventListener("pointerover", onPointerOver, true);
      document.removeEventListener("pointermove", onPointerMove, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
      window.removeEventListener("dragend", onPointerUp, true);
      window.removeEventListener("drop", onPointerUp, true);
      document.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("wheel", onWheel, true);
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mouseleave", close);
      window.removeEventListener("blur", onBlur);
    };
    // `prefs.delay` is read inside the countdown, so the listeners have to be
    // rebound when it changes or the old value keeps arming the card.
  }, [enabled, prefs.delay]);

  /**
   * AU DOIGT : un appui long ouvre l'apercu, en panneau du bas (PreviewSheet).
   *
   * Le survol n'existe pas sur un ecran tactile, et l'apercu (bande-annonce,
   * synopsis, ajout a la liste) etait donc tout simplement absent du telephone.
   * Le geste tactile qui veut dire « montre-m'en plus sans y aller » est l'appui
   * long — c'est aussi celui des menus contextuels natifs, qu'on neutralise sur
   * les jaquettes (styles/mobile.css, -webkit-touch-callout).
   *
   * Chemin entierement separe de celui de la souris ci-dessus : rien de ce qui
   * suit ne tourne quand `hover: hover` est vrai.
   */
  const [touchMode, setTouchMode] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(hover: none) and (pointer: coarse)");
    const apply = () => setTouchMode(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (!touchMode) return;
    const LONG_MS = 480;
    const SLOP = 10;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let start: { x: number; y: number } | null = null;
    /** L'appui long vient d'ouvrir une carte : le `click` qui suit le
     *  relachement ne doit PAS suivre le lien de la jaquette. */
    let swallowClick = false;

    const cancel = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      start = null;
    };
    const anchorAt = (target: EventTarget | null): HTMLElement | null => {
      const node = target as Element | null;
      if (!node || typeof node.closest !== "function") return null;
      return node.closest(`[${PREVIEW_ATTR}]`) as HTMLElement | null;
    };

    const onTouchStart = (e: TouchEvent) => {
      // Safari ne donne pas toujours de `click` apres un appui long : l'attendre
      // encore mangerait l'appui suivant, celui du panneau.
      swallowClick = false;
      const el = anchorAt(e.target);
      if (!el || e.touches.length !== 1) return cancel();
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      const id = Number(el.getAttribute(PREVIEW_ATTR));
      // Rien n'est charge au simple toucher : la plupart des touchers sur une
      // jaquette sont des defilements, et chacun lancait une requete, le
      // decodage d'une banniere de 1900 px et le demarrage du lecteur YouTube.
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (!el.isConnected) return;
        const rect = rectOf(el);
        if (!rect.width || !rect.height || !(id > 0)) return;
        void fetchPreview(id);
        window.getSelection()?.removeAllRanges();
        swallowClick = true;
        navigator.vibrate?.(10);
        setOpen({ id, el, rect });
      }, LONG_MS);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!start) return;
      const t = e.touches[0];
      if (Math.hypot(t.clientX - start.x, t.clientY - start.y) > SLOP) cancel();
    };
    const onClick = (e: MouseEvent) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.preventDefault();
      e.stopPropagation();
    };
    // Le menu « Ouvrir le lien / Enregistrer l'image » d'Android sur appui long.
    const onContextMenu = (e: Event) => {
      if (anchorAt(e.target)) e.preventDefault();
    };
    document.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
    document.addEventListener("touchmove", onTouchMove, { capture: true, passive: true });
    document.addEventListener("touchend", cancel, true);
    document.addEventListener("touchcancel", cancel, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("contextmenu", onContextMenu, true);
    return () => {
      cancel();
      document.removeEventListener("touchstart", onTouchStart, true);
      document.removeEventListener("touchmove", onTouchMove, true);
      document.removeEventListener("touchend", cancel, true);
      document.removeEventListener("touchcancel", cancel, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("contextmenu", onContextMenu, true);
    };
  }, [touchMode]);

  /*
   * LE SECOND LECTEUR naît quand la première bande-annonce est à l'écran, au
   * repos : jamais en concurrence avec elle, et jamais pour qui n'en regarde
   * aucune. Il garde la vidéo précédente chargée. Ni au doigt ni sous Économie
   * de données.
   */
  const [second, setSecond] = useState<string | null>(null);
  const bearSecond = useCallback((id: string) => {
    if (getDataSaver()) return;
    setTimeout(() => setSecond((cur) => cur ?? id), 1500);
  }, []);

  // A popup surviving into the next page would float over unrelated content.
  useEffect(() => {
    const hide = () => setOpen(null);
    router.events.on("routeChangeStart", hide);
    // Same for a fiche opened in the sheet: it changes the URL without a
    // router navigation, so the card stayed on top of it (05/12, Death Note).
    window.addEventListener("aniscroll:virtual-page", hide);
    return () => {
      router.events.off("routeChangeStart", hide);
      window.removeEventListener("aniscroll:virtual-page", hide);
    };
  }, [router]);

  if ((!enabled && !touchMode) || typeof document === "undefined") return null;

  if (touchMode) return <PreviewSheet id={open?.id ?? null} onClosed={() => setOpen(null)} />;

  return createPortal(
    <>
      {/*
        The trailer player, and it is rendered whether or not a card is open —
        that is the entire reason it lives here rather than in the card.
        Mounting it per card meant booting YouTube's player from nothing on
        every poster: ~450 ms of iframe birth plus a settle delay to hide the
        boot's first, ugly layout, both paid again each time. One player that
        outlives the cards pays that once a session. It renders nothing at all
        until the first card claims it, so a visitor who never hovers never
        loads it.
      */}
      <TrailerStage onShown={bearSecond} />
      {second && <TrailerStage scene="hover2" bootWith={second} />}
      {open && (
        <PreviewCard
          // Remount on id change: the card owns its fetch and its position, and
          // both are per-anime. The trailer is no longer among them.
          key={open.id}
          id={open.id}
          rect={open.rect}
          subscribeRect={subscribeRect}
        />
      )}
    </>,
    document.body,
  );
}
