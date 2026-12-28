import { useEffect, useState } from "react";

/**
 * `?mesure=1` : la fluidite reelle, lue sur l'appareil (docs/mobile/PERFORMANCE.md).
 * Seul un vrai iPhone dit s'il rame ; une capture d'ecran de ce panneau suffit.
 * Reste actif tout l'onglet ; la croix l'arrete.
 */
export default function Mesure({ onStop }: { onStop: () => void }) {
  const [vue, setVue] = useState<{ ips: number; p95: number; pire: number; lentes: number; part: number } | null>(null);
  useEffect(() => {
    let id = 0;
    let avant = 0;
    let affiche = 0;
    let deltas: { t: number; d: number }[] = [];
    const tick = (t: number) => {
      if (avant) deltas.push({ t, d: t - avant });
      avant = t;
      if (t - affiche > 500) {
        affiche = t;
        // Une pause (onglet cache) n'est pas une saccade.
        deltas = deltas.filter((x) => t - x.t < 5000 && x.d < 1500);
        if (deltas.length > 5) {
          const tri = deltas.map((x) => x.d).sort((a, b) => a - b);
          const total = tri.reduce((a, b) => a + b, 0);
          const pas = tri[tri.length >> 1];
          const lentes = tri.filter((d) => d > pas * 1.5).length;
          setVue({
            ips: Math.round((1000 * tri.length) / total),
            p95: Math.round(tri[Math.floor(tri.length * 0.95)] * 10) / 10,
            pire: Math.round(tri[tri.length - 1]),
            lentes,
            part: Math.round((100 * lentes) / tri.length),
          });
        }
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <div className="fixed left-2 z-[20000] rounded-lg bg-black/[0.85] py-1.5 pl-2.5 pr-1 font-mono text-[11px] leading-snug text-white" style={{ top: "calc(env(safe-area-inset-top) + 70px)", contain: "content" }}>
      <button type="button" onClick={onStop} aria-label="Fermer la mesure" className="float-right grid h-9 w-9 place-items-center text-white/60">✕</button>
      <b className={vue && vue.ips < 50 ? "text-red-400" : "text-green-400"}>{vue?.ips ?? "…"} img/s</b>
      <br />95 % sous {vue?.p95 ?? "…"} ms
      <br />pire : {vue?.pire ?? "…"} ms
      <br />lentes : {vue?.lentes ?? 0} ({vue?.part ?? 0} %)
    </div>
  );
}
