import type { GestureHint } from "@/lib/player/usePlayerGestures";
import { Rounded } from "./materialRounded";

/** Ce que le doigt est en train de faire, par-dessus la video. */
export default function GestureOverlay({ hint }: { hint: GestureHint }) {
  if (!hint) return null;
  return (
    <div key={hint.key} aria-hidden className="as-gest-jump" data-side={hint.side < 0 ? "left" : "right"}>
      <Rounded name={hint.side < 0 ? "rewind" : "forward"} className="as-gest-arrows" />
      <span>{hint.side < 0 ? "−" : "+"}{hint.total} s</span>
    </div>
  );
}
