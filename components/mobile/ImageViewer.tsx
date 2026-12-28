import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { pushLayer } from "@/lib/mobile/backStack";
import { SPRINGS, setOffset, springTo } from "@/lib/mobile/spring";

type Img = { src: string; alt?: string };
type Props = {
  images: Img[];
  index: number;
  onClose: () => void;
  onError?: (e: React.SyntheticEvent<HTMLImageElement>) => void;
};

const MAX = 5;

/**
 * Images en plein ecran, au doigt (docs/mobile/KIT.md) : glisser pour passer a
 * la suivante (defilement natif), pincer ou double appui pour zoomer, tirer vers
 * le bas ou faire retour pour fermer. Le parent la monte ouverte et la demonte
 * dans `onClose`.
 */
export default function ImageViewer({ images, index, onClose, onError }: Props) {
  const { t } = useTranslation();
  const [at, setAt] = useState(index);
  const root = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const current = useRef(index);

  useEffect(() => pushLayer(() => close.current()), []);

  useEffect(() => {
    const s = strip.current;
    if (s) s.scrollLeft = index * s.clientWidth;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    // Rotation : rester sur la meme image.
    const onResize = () => s && (s.scrollLeft = current.current * s.clientWidth);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const r = root.current;
    const s = strip.current;
    const v = veil.current;
    if (!r || !s || !v) return;
    let z = { s: 1, x: 0, y: 0 };
    let mode: "idle" | "undecided" | "native" | "pull" | "pan" | "pinch" = "idle";
    let p0 = { x: 0, y: 0 };
    let base = z;
    let pinch = { d: 1, bx: 0, by: 0 };
    let trail: { t: number; y: number }[] = [];
    let tap = { t: 0, x: 0, y: 0 };
    let moved = false;

    const img = () => s.children[current.current]?.querySelector<HTMLImageElement>("img") ?? null;
    const paint = (animate = false) => {
      const el = img();
      if (!el) return;
      el.style.transition = animate ? "transform .26s cubic-bezier(.22,1,.36,1)" : "none";
      el.style.transform = z.s === 1 ? "" : `translate3d(${z.x}px,${z.y}px,0) scale(${z.s})`;
      // Zoomee, l'image prend le doigt ; sinon la bande defile.
      s.style.overflowX = z.s > 1 ? "hidden" : "auto";
    };
    /** L'image ne quitte pas l'ecran : pas de vide au-dela de ses bords. */
    const clamp = (n: typeof z) => {
      const el = img();
      if (!el || n.s <= 1) return { s: 1, x: 0, y: 0 };
      const mx = Math.max(0, (el.offsetWidth * n.s - r.clientWidth) / 2);
      const my = Math.max(0, (el.offsetHeight * n.s - r.clientHeight) / 2);
      return { s: n.s, x: Math.max(-mx, Math.min(mx, n.x)), y: Math.max(-my, Math.min(my, n.y)) };
    };
    const mid = (e: TouchEvent) => {
      const [a, b] = [e.touches[0], e.touches[1]];
      return {
        d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
        x: (a.clientX + b.clientX) / 2 - r.clientWidth / 2,
        y: (a.clientY + b.clientY) / 2 - r.clientHeight / 2,
      };
    };
    const start = (e: TouchEvent) => {
      if ((e.target as Element).closest("button")) return void (mode = "native");
      moved = false;
      if (e.touches.length === 2) {
        const m = mid(e);
        base = z;
        pinch = { d: m.d, bx: (m.x - z.x) / z.s, by: (m.y - z.y) / z.s };
        mode = "pinch";
        return;
      }
      p0 = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      base = z;
      trail = [{ t: e.timeStamp, y: p0.y }];
      mode = z.s > 1 ? "pan" : "undecided";
    };
    const move = (e: TouchEvent) => {
      if (mode === "native" || mode === "idle") return;
      if (mode === "pinch") {
        if (e.touches.length < 2) return;
        e.preventDefault();
        moved = true;
        const m = mid(e);
        const k = Math.max(0.7, Math.min(MAX, base.s * (m.d / pinch.d)));
        z = { s: k, x: m.x - pinch.bx * k, y: m.y - pinch.by * k };
        const el = img();
        if (el) {
          el.style.transition = "none";
          el.style.transform = `translate3d(${z.x}px,${z.y}px,0) scale(${z.s})`;
        }
        return;
      }
      const dx = e.touches[0].clientX - p0.x;
      const dy = e.touches[0].clientY - p0.y;
      if (mode === "undecided") {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        moved = true;
        mode = Math.abs(dy) > Math.abs(dx) ? "pull" : "native";
        if (mode === "native") return;
      }
      if (e.cancelable) e.preventDefault();
      if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
      if (mode === "pan") {
        z = clamp({ s: base.s, x: base.x + dx, y: base.y + dy });
        paint();
        return;
      }
      trail = [...trail.filter((q) => e.timeStamp - q.t < 90), { t: e.timeStamp, y: e.touches[0].clientY }];
      setOffset(s, dy);
      v.style.opacity = String(Math.max(0.2, 1 - Math.abs(dy) / (r.clientHeight * 0.7)));
    };
    const end = (e: TouchEvent) => {
      if (mode === "pinch") {
        if (e.touches.length) return;
        z = clamp(z.s < 1.08 ? { s: 1, x: 0, y: 0 } : z);
        paint(true);
      } else if (mode === "pull") {
        const first = trail[0];
        const last = trail[trail.length - 1];
        const vy = last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
        const dy = last.y - p0.y;
        if (e.type === "touchend" && Math.abs(dy + vy * 200) > r.clientHeight * 0.22) {
          const to = Math.sign(dy + vy * 200) * r.clientHeight;
          v.style.transition = "opacity .2s";
          v.style.opacity = "0";
          void springTo(s, to, { velocity: vy, preset: SPRINGS.exit, until: to }).then(() => close.current());
        } else {
          v.style.opacity = "1";
          void springTo(s, 0, { velocity: vy });
        }
      } else if (!moved && e.type === "touchend" && mode !== "native") {
        const p = e.changedTouches[0];
        if (e.timeStamp - tap.t < 300 && Math.hypot(p.clientX - tap.x, p.clientY - tap.y) < 32) {
          e.preventDefault();
          tap = { t: 0, x: 0, y: 0 };
          const x = p.clientX - r.clientWidth / 2;
          const y = p.clientY - r.clientHeight / 2;
          z = z.s > 1 ? { s: 1, x: 0, y: 0 } : clamp({ s: 2.5, x: -x * 1.5, y: -y * 1.5 });
          paint(true);
        } else tap = { t: e.timeStamp, x: p.clientX, y: p.clientY };
      }
      mode = "idle";
    };
    const onScroll = () => {
      const i = Math.round(s.scrollLeft / Math.max(1, s.clientWidth));
      if (i === current.current || !s.children[i]) return;
      z = { s: 1, x: 0, y: 0 };
      paint();
      current.current = i;
      setAt(i);
    };
    s.addEventListener("scroll", onScroll, { passive: true });
    r.addEventListener("touchstart", start, { passive: true });
    r.addEventListener("touchmove", move, { passive: false });
    r.addEventListener("touchend", end);
    r.addEventListener("touchcancel", end);
    return () => {
      s.removeEventListener("scroll", onScroll);
      r.removeEventListener("touchstart", start);
      r.removeEventListener("touchmove", move);
      r.removeEventListener("touchend", end);
      r.removeEventListener("touchcancel", end);
    };
  }, []);

  return createPortal(
    <div ref={root} role="dialog" aria-modal="true" aria-label={images[at]?.alt} className="as-viewer">
      <div ref={veil} className="as-viewer-veil" />
      <div ref={strip} className="as-viewer-strip">
        {images.map((im, i) => (
          <div key={`${im.src}-${i}`} className="as-viewer-slide">
            {Math.abs(i - at) <= 1 && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={im.src} alt={im.alt ?? ""} decoding="async" draggable={false} onError={onError} />
            )}
          </div>
        ))}
      </div>
      <div className="as-viewer-bar">
        <span>{images.length > 1 ? `${at + 1} / ${images.length}` : ""}</span>
        <button type="button" onClick={onClose} aria-label={t("anime.close")}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
    </div>,
    document.body,
  );
}
