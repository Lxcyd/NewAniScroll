import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MediaPlayerInstance } from "@vidstack/react";
import { pushLayer } from "@/lib/mobile/backStack";
import { getPlayerPrefs } from "@/lib/prefs/playerPrefs";
import { isPlayerFullscreen, setPlayerFullscreen, subscribePlayerFullscreen, togglePlayerFullscreen } from "./playerFullscreen";
import { cadreZoom, poseZoom, recaleZoom, REPOS, zoomVu, type Cadre } from "./zoomPlein";

/** Ce que le geste en cours affiche par-dessus la video. */
export type GestureHint =
  | { kind: "jump"; side: -1 | 1; total: number; key: number }
  | { kind: "scrub"; time: number; delta: number }
  | null;

const DOUBLE_MS = 230;
const CHAIN_MS = 650;
/** Le bord gauche appartient au geste retour de Safari. */
const EDGE = 26;
/** Les commandes restent, le temps d'atteindre un bouton. */
const IDLE_MS = 3500;
/** Ce qui se touche pour lui-meme : la barre, les menus, les boutons. */
const OWN = ".as-menu-veil,button,a,input,textarea,iframe,[role=slider],.vds-slider,.vds-menu-items,.vds-time-group,[data-no-gesture],.as-sheet-root";
/** Deux doigts pincent aussi par-dessus un bouton, mais pas un menu ni la barre. */
const OWN_2 = ".as-menu-veil,input,textarea,iframe,[role=slider],.vds-slider,.vds-menu-items,.as-sheet-root";

/**
 * Le lecteur au doigt (docs/mobile/GESTES.md) :
 *  - appui : montre ou cache les commandes ;
 *  - double appui a gauche ou a droite : recule ou avance du pas choisi dans les
 *    parametres (`seekStep`), chaque appui de plus en ajoute ; au centre : plein ecran ;
 *  - glisser a l'horizontale : avance ou recule, applique au relachement ;
 *  - plein ecran : tirer vers le bas en sort, pincer remplit l'ecran, sous les doigts.
 *
 * Remplace les gestes de Vidstack (caches par `.as-touch-player`, mobile.css) : les siens partaient EN PLUS
 * du double-clic du navigateur, donc un double appui sautait ET changeait de
 * plein ecran.
 */
export function usePlayerGestures(
  player: React.RefObject<MediaPlayerInstance>,
  el: HTMLElement | null,
  { enabled, blocked }: { enabled: boolean; blocked: () => boolean },
): GestureHint {
  const [hint, setHint] = useState<GestureHint>(null);
  const isBlocked = useRef(blocked);
  isBlocked.current = blocked;

  useEffect(() => {
    if (!el || !enabled) return;
    let mode: "idle" | "undecided" | "scrub" | "pull" | "pinch" = "idle";
    let x0 = 0;
    let y0 = 0;
    let t0 = 0;
    let from = 0;
    let to = 0;
    let pull = 0;
    let ecart0 = 1; // entre les deux doigts, au depart
    let spread = 1; // et ce qu'il est devenu
    let tap = 0; // minuterie de l'appui simple
    let hide = 0;
    let last = { t: 0, side: 0 };
    let total = 0;
    let key = 0;
    /* Vidstack montre lui-meme les commandes a chaque appui : l'etat qui compte
       est celui d'AVANT, sinon le notre les recachait aussitot. */
    let shown = false;
    const before = () => void (shown = !!player.current?.state.controlsVisible);

    const video = () => el.querySelector<HTMLVideoElement>("video");
    const later = (ms: number) => {
      window.clearTimeout(hide);
      hide = window.setTimeout(() => setHint(null), ms);
    };
    const seek = (t: number) => {
      const v = video();
      if (v && Number.isFinite(v.duration)) v.currentTime = Math.max(0, Math.min(v.duration - 0.1, t));
    };
    /* Avancer pendant la lecture ne montre que « +5 s » : les commandes, que Vidstack
       sort a chaque appui, se taisent le temps du saut (24/12/2026, Luc). */
    let discret = 0;
    /* Des le premier appui sur un cote : Vidstack y repond aussitot, avant qu'on sache
       s'il y en aura un second. Sans second, les commandes viennent (minuterie `tap`). */
    const attend = (x: number) => {
      const r = el.getBoundingClientRect();
      const at = (x - r.left) / r.width;
      if (shown || !player.current || player.current.state.paused || (at >= 0.36 && at <= 0.64)) return;
      window.clearTimeout(discret);
      el.setAttribute("data-saut", "");
    };
    const parle = () => {
      window.clearTimeout(discret);
      el.removeAttribute("data-saut");
    };
    const seTait = () => {
      const p = player.current;
      if (!p || p.state.paused) return;
      const cache = () => player.current && !player.current.state.paused && player.current.controls.hide(0);
      el.setAttribute("data-saut", "");
      cache();
      window.clearTimeout(discret);
      discret = window.setTimeout(() => {
        cache();
        // Une image de plus : Vidstack a retire `data-controls`.
        discret = window.setTimeout(() => el.removeAttribute("data-saut"), 60);
      }, CHAIN_MS + 150);
    };
    const jump = (side: -1 | 1) => {
      const v = video();
      if (!v || isBlocked.current()) return;
      seTait();
      const step = getPlayerPrefs().seekStep;
      total += step;
      seek(v.currentTime + side * step);
      setHint({ kind: "jump", side, total, key: ++key });
      later(CHAIN_MS);
    };
    const wrapper = () => el.parentElement;

    // Pincer remplit l'ecran : l'image suit les doigts, puis finit seule (zoomPlein.ts).
    let zoom = 1;
    let cadre: Cadre = { plein: 1, largeur: 0 };
    let image = 0; // une seule pose par image affichee
    const suit = () => {
      image = 0;
      poseZoom(el, Math.max(REPOS, Math.min(cadre.plein, zoom * spread)), cadre);
    };
    const lache = () => {
      const w = wrapper();
      if (!w?.hasAttribute("data-zoome")) return;
      cancelAnimationFrame(image);
      image = 0;
      const rempli = spread > 1.15 || (spread >= 0.87 && zoom * spread > (REPOS + cadre.plein) / 2);
      w.toggleAttribute("data-fill", rempli);
      w.removeAttribute("data-zoome");
      poseZoom(el, rempli ? cadre.plein : REPOS, cadre);
    };
    // Entree, sortie, rotation, nouvel episode : l'echelle change, sans animation.
    let cale = 0;
    const recale = () => {
      const w = wrapper();
      if (!w || mode === "pinch") return;
      w.setAttribute("data-zoome", "");
      recaleZoom(el);
      cancelAnimationFrame(cale);
      cale = requestAnimationFrame(() => (cale = requestAnimationFrame(() => mode !== "pinch" && w.removeAttribute("data-zoome"))));
    };
    const taille = new ResizeObserver(recale);
    taille.observe(el);
    el.addEventListener("loadedmetadata", recale, true);

    /** Un doigt de plus change de geste : l'ancien ne laisse rien derriere lui. Sans ca,
     *  l'heure visee par un glissement restait a l'ecran apres un zoom (26/12/2026). */
    const abandonne = () => {
      if (mode === "idle") return;
      if (mode === "pinch") lache();
      if (mode === "scrub") {
        window.clearTimeout(hide);
        setHint(null);
      }
      if (mode === "pull") settle();
      parle();
      mode = "idle";
    };
    const start = (e: TouchEvent) => {
      abandonne();
      const t = e.target as Element;
      x0 = e.touches[0].clientX;
      y0 = e.touches[0].clientY;
      const pince = e.touches.length === 2 && isPlayerFullscreen();
      if (pince ? Array.from(e.touches).some((d) => (d.target as Element).closest?.(OWN_2)) : t.closest(OWN)) return void (mode = "idle");
      if (pince) {
        mode = "pinch";
        window.clearTimeout(tap);
        parle();
        zoom = zoomVu(el);
        cadre = cadreZoom(el);
        spread = 1;
        wrapper()?.setAttribute("data-zoome", "");
        poseZoom(el, zoom, cadre);
        ecart0 = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) || 1;
        return;
      }
      if (e.touches.length !== 1) return void (mode = "idle");
      mode = "undecided";
      t0 = e.timeStamp;
      attend(x0);
    };
    const move = (e: TouchEvent) => {
      if (mode === "idle") return;
      if (mode === "pinch") {
        if (e.touches.length < 2) return;
        if (e.cancelable) e.preventDefault();
        spread = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) / ecart0;
        image ||= requestAnimationFrame(suit);
        return;
      }
      const p = e.touches[0];
      const dx = p.clientX - x0;
      const dy = p.clientY - y0;
      if (mode === "undecided") {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        const v = video();
        if (Math.abs(dx) > Math.abs(dy) * 1.4 && x0 > EDGE && v && Number.isFinite(v.duration) && !isBlocked.current()) {
          mode = "scrub";
          x0 = p.clientX;
          from = to = v.currentTime;
        } else if (isPlayerFullscreen() && dy > Math.abs(dx)) {
          mode = "pull";
          y0 = p.clientY;
        } else {
          parle();
          return void (mode = "idle"); // la page defile
        }
        window.clearTimeout(tap);
        parle();
      }
      if (e.cancelable) e.preventDefault();
      if (mode === "scrub") {
        const v = video();
        if (!v) return;
        // Toute la largeur vaut un huitieme de l'episode, entre 1 et 5 minutes.
        const span = Math.max(60, Math.min(300, v.duration / 8));
        to = Math.max(0, Math.min(v.duration - 1, from + ((p.clientX - x0) / el.clientWidth) * span));
        window.clearTimeout(hide);
        setHint({ kind: "scrub", time: to, delta: to - from });
      } else {
        pull = Math.max(0, p.clientY - y0);
        el.style.transform = `translate3d(0,${pull * 0.6}px,0) scale(${1 - Math.min(0.12, pull / 2400)})`;
      }
    };
    /* La barre de Vidstack ecoute AUSSI l'image : 20 px de cote, et elle avance a sa facon,
       150 s plus loin a la fin d'un zoom (mesure le 26/12/2026). Elle ne recoit pas ces
       mouvements-la ; les autres passent, la page se tire vers le bas en portrait. */
    const bouge = (e: TouchEvent) => {
      const p = e.touches[0];
      const cote = Math.abs(p.clientX - x0) > 20 && Math.abs(p.clientY - y0) <= 20;
      move(e);
      if ((cote || mode === "scrub" || mode === "pinch") && (e.target as Element).closest?.("[data-media-provider]")) e.stopPropagation();
    };
    const settle = () => {
      if (!el.style.transform) return;
      const now = el.style.transform;
      el.style.transform = "";
      el.animate([{ transform: now }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.22,1,.36,1)" });
    };
    const end = (e: TouchEvent) => {
      const was = mode;
      if (was === "pinch") {
        lache(); // des le premier doigt leve
        if (e.cancelable) e.preventDefault(); // pas de clic sur le bouton dessous
        if (!e.touches.length) mode = "idle";
        return;
      }
      mode = "idle";
      if (was === "scrub") {
        if (e.type === "touchend") seek(to);
        later(350);
        return;
      }
      if (was === "pull") {
        settle();
        if (e.type === "touchend" && pull > 90) setPlayerFullscreen(false);
        return;
      }
      if (was !== "undecided" || e.type !== "touchend" || e.timeStamp - t0 > 450) return was === "undecided" ? parle() : undefined;
      // Pas de clic ni de double-clic fabriques derriere : tout se decide ici.
      if (e.cancelable) e.preventDefault();
      const r = el.getBoundingClientRect();
      const at = (x0 - r.left) / r.width;
      const side = at < 0.36 ? -1 : at > 0.64 ? 1 : 0;
      const gap = e.timeStamp - last.t;
      const chained = total > 0 && side === last.side && gap < CHAIN_MS;
      if (side && (chained || (gap < DOUBLE_MS + 60 && side === last.side))) {
        window.clearTimeout(tap);
        if (!chained) total = 0;
        last = { t: e.timeStamp, side };
        jump(side as -1 | 1);
        return;
      }
      if (!side && gap < DOUBLE_MS + 60 && last.side === 0) {
        window.clearTimeout(tap);
        parle();
        last = { t: 0, side: 0 };
        togglePlayerFullscreen();
        return;
      }
      total = 0;
      last = { t: e.timeStamp, side };
      window.clearTimeout(tap);
      const hideAfter = shown;
      tap = window.setTimeout(() => {
        parle();
        const p = player.current;
        if (!p) return;
        if (hideAfter) return p.controls.hide(0);
        p.controls.show(0);
        if (!p.state.paused) p.controls.hide(IDLE_MS);
      }, DOUBLE_MS);
    };
    // Une souris branchee a la tablette garde son clic (lecture / pause).
    const click = (e: MouseEvent) => {
      if ((e as PointerEvent).pointerType !== "mouse" || (e.target as Element).closest(OWN) || isBlocked.current()) return;
      const v = video();
      if (v) v.paused ? player.current?.play() : player.current?.pause();
    };

    el.addEventListener("pointerdown", before, true);
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", bouge, { passive: false, capture: true });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    el.addEventListener("click", click);
    return () => {
      window.clearTimeout(tap);
      window.clearTimeout(hide);
      setHint(null);
      parle();
      cancelAnimationFrame(cale);
      cancelAnimationFrame(image);
      wrapper()?.removeAttribute("data-zoome");
      taille.disconnect();
      el.removeEventListener("loadedmetadata", recale, true);
      el.removeEventListener("pointerdown", before, true);
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", bouge, true);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
      el.removeEventListener("click", click);
    };
  }, [el, enabled, player]);

  return hint;
}

/** Tourner le telephone met la video en plein ecran, le redresser en sort ; le
 *  geste retour sort du plein ecran avant de quitter la page. Entree et sortie
 *  glissent d'un cadre a l'autre au lieu de sauter. */
export function useTouchFullscreen(enabled: boolean, fullscreen: boolean, started: () => boolean, el: HTMLElement | null) {
  const depart = useRef<DOMRect | null>(null);
  useEffect(() => {
    if (!enabled || !el) return;
    // Prevenu AVANT que React ne change le cadre : c'est la place de depart.
    return subscribePlayerFullscreen(() => {
      depart.current = el.getBoundingClientRect();
    });
  }, [enabled, el]);
  useLayoutEffect(() => {
    const a = depart.current;
    depart.current = null;
    if (!a || !el || !a.width || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const b = el.getBoundingClientRect();
    if (!b.width) return;
    const k = Math.min(a.width / b.width, a.height / b.height);
    const x = a.left + a.width / 2 - (b.left + b.width / 2);
    const y = a.top + a.height / 2 - (b.top + b.height / 2);
    if (Math.abs(k - 1) < 0.02 && Math.abs(x) + Math.abs(y) < 4) return;
    el.animate([{ transform: `translate3d(${x}px,${y}px,0) scale(${k})` }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(.22,1,.36,1)" });
  }, [fullscreen, el]);

  const auto = useRef(false);
  const ready = useRef(started);
  ready.current = started;

  useEffect(() => {
    if (!enabled) return;
    const mq = window.matchMedia("(orientation: landscape)");
    const turn = () => {
      // Une tablette couchee garde sa page.
      if (Math.min(screen.width, screen.height) >= 600) return;
      if (mq.matches && !isPlayerFullscreen() && ready.current()) {
        auto.current = true;
        setPlayerFullscreen(true);
      } else if (!mq.matches && auto.current) {
        auto.current = false;
        setPlayerFullscreen(false);
      }
    };
    mq.addEventListener("change", turn);
    return () => mq.removeEventListener("change", turn);
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !fullscreen) return;
    const leave = pushLayer(() => setPlayerFullscreen(false));
    return () => {
      if (!isPlayerFullscreen()) auto.current = false;
      leave();
    };
  }, [enabled, fullscreen]);
}
