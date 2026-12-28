import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { usePlayerPrefs } from "@/lib/prefs/playerPrefs";
import { decoupe, type Segment } from "@/lib/watch/chapitres";

/**
 * La barre du lecteur (`.vds-slider-chapter`, globals.css) sans Vidstack : des capsules
 * separees par une petite coupure, remplies d'accent. Meme decoupage que le lecteur
 * (lib/watch/chapitres.ts). Les tailles vivent dans globals.css, `.as-capsules`.
 */
const NOM: Record<string, string> = { op: "player.chapterIntro", ed: "player.chapterOutro", recap: "player.chapterRecap", episode: "player.chapterEpisode" };

export const heure = (s: number) => {
  const n = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(n % 60).padStart(2, "0")}`;
};

export default function BarreChapitres({ temps, duree, segments, onCherche }: { temps: number; duree: number; segments: Segment[]; onCherche: (s: number) => void }) {
  const { t } = useTranslation();
  const { seekStep } = usePlayerPrefs();
  const rail = useRef<HTMLDivElement>(null);
  /* Pendant qu'on tire, la barre suit le doigt ; la tele ne saute qu'au lacher. */
  const [tire, setTire] = useState<number | null>(null);
  const tireRef = useRef<number | null>(null);
  const la = tire ?? temps;
  const capsules = decoupe(segments, duree) ?? [{ start: 0, end: duree || 1, type: "episode" }];
  const ici = capsules.find((c) => la >= c.start && la < c.end) ?? capsules[capsules.length - 1];

  const lis = (x: number) => {
    const r = rail.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (x - r.left) / r.width)) * duree;
  };
  const suit = (v: number | null) => {
    tireRef.current = v;
    setTire(v);
  };
  return (
    <div>
      <div
        ref={rail}
        role="slider"
        tabIndex={0}
        aria-label={t("tele.position")}
        aria-valuemin={0}
        aria-valuemax={Math.round(duree)}
        aria-valuenow={Math.round(la)}
        aria-valuetext={`${heure(la)} / ${heure(duree)}`}
        data-no-sheet-drag=""
        data-tire={tire != null || undefined}
        className="as-capsules"
        onPointerDown={(e) => {
          if (!(duree > 0) || e.button) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          suit(lis(e.clientX));
        }}
        onPointerMove={(e) => tireRef.current != null && suit(lis(e.clientX))}
        onPointerUp={() => {
          if (tireRef.current != null) onCherche(tireRef.current);
          suit(null);
        }}
        onPointerCancel={() => suit(null)}
        onKeyDown={(e) => {
          const pas = { ArrowLeft: -seekStep, ArrowDown: -seekStep, ArrowRight: seekStep, ArrowUp: seekStep }[e.key];
          if (!pas || !(duree > 0)) return;
          e.preventDefault();
          onCherche(Math.min(duree, Math.max(0, temps + pas)));
        }}
      >
        {capsules.map((c) => (
          <span key={c.start} style={{ width: `${((c.end - c.start) / (duree || 1)) * 100}%` }}>
            <i style={{ width: `${!(duree > 0) ? 0 : Math.min(1, Math.max(0, (la - c.start) / (c.end - c.start || 1))) * 100}%` }} />
          </span>
        ))}
      </div>
      <div className="flex justify-between font-karla text-[13px] tabular-nums text-white/60">
        <span>
          {heure(la)}
          {capsules.length > 1 && ` · ${NOM[ici.type] ? t(NOM[ici.type]) : ici.type}`}
        </span>
        <span>{duree > 0 ? heure(duree) : ""}</span>
      </div>
    </div>
  );
}
