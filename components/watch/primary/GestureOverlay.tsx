import type { GestureHint } from "@/lib/player/usePlayerGestures";
import { Rounded } from "./materialRounded";

const clock = (s: number) => {
  const t = Math.max(0, Math.round(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(t % 60).padStart(2, "0")}`;
};

/** Ce que le doigt est en train de faire, par-dessus la video. */
export default function GestureOverlay({ hint }: { hint: GestureHint }) {
  if (!hint) return null;
  if (hint.kind === "jump")
    return (
      <div key={hint.key} aria-hidden className="as-gest-jump" data-side={hint.side < 0 ? "left" : "right"}>
        <Rounded name={hint.side < 0 ? "rewind" : "forward"} className="as-gest-arrows" />
        <span>{hint.side < 0 ? "−" : "+"}{hint.total} s</span>
      </div>
    );
  return (
    <div aria-hidden className="as-gest-scrub">
      <b>{clock(hint.time)}</b>
      <span>{hint.delta < 0 ? "−" : "+"}{clock(Math.abs(hint.delta))}</span>
    </div>
  );
}
