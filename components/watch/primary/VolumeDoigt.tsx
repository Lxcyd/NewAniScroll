import { useEffect, useRef, useState } from "react";
import { useMediaState, type MediaPlayerInstance } from "@vidstack/react";
import { useTranslation } from "react-i18next";

/** Safari sur iPhone ignore le volume regle par un site (WebKit 241657). */
function volumeReglable() {
  const v = document.createElement("video");
  v.volume = 0.5;
  return v.volume === 0.5;
}

const FERME_APRES_MS = 3500;

/**
 * Le volume au doigt (24/12/2026, Luc : « comme YouTube »). Un appui sur le
 * haut-parleur ouvre le curseur DANS la barre, colle a sa droite, a la place du temps ;
 * un second appui coupe ou remet le son. La ou un curseur serait sans effet (iPhone) :
 * le bouton coupe ou remet le son, et un mot renvoie aux boutons du telephone.
 */
export default function VolumeDoigt({ playerRef }: { playerRef: React.RefObject<MediaPlayerInstance> }) {
  const { t } = useTranslation();
  const volume = useMediaState("volume", playerRef);
  const muted = useMediaState("muted", playerRef);
  const [montre, setMontre] = useState<null | "curseur" | "mot">(null);
  const [place, setPlace] = useState({ x: 0, y: 0 });
  const boite = useRef<HTMLDivElement>(null);
  const timer = useRef(0);

  const ouvert = useRef(false);
  const ferme = () => {
    window.clearTimeout(timer.current);
    ouvert.current = false;
    (playerRef.current?.el as HTMLElement | null | undefined)?.removeAttribute("data-volume");
    setMontre(null);
  };
  const plusTard = (ms = FERME_APRES_MS) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(ferme, ms);
  };

  const coupe = () => {
    const p = playerRef.current;
    if (!p) return;
    const muet = p.state.muted || p.state.volume === 0;
    if (muet && p.state.volume === 0) p.provider?.setVolume(0.5);
    p.provider?.setMuted(!muet);
  };

  useEffect(() => {
    const el = playerRef.current?.el as HTMLElement | null | undefined;
    if (!el) return;
    const reglable = volumeReglable();
    const bouton = (e: Event) => (e.target as Element).closest?.<HTMLElement>(".vds-mute-button");
    /* Vidstack coupe le son au relachement (`pointerup`) : en capture, avant lui. */
    const relache = (e: PointerEvent) => {
      const b = bouton(e);
      if (!b || e.pointerType === "mouse") return;
      if (!reglable) {
        setMontre("mot");
        return plusTard(2600);
      }
      e.stopImmediatePropagation();
      const p = playerRef.current;
      p?.controls.show(0);
      p?.controls.hide(FERME_APRES_MS + 400);
      if (ouvert.current) coupe();
      else {
        const r = b.getBoundingClientRect();
        const cadre = el.getBoundingClientRect();
        setPlace({ x: r.right - cadre.left, y: cadre.bottom - (r.top + r.bottom) / 2 });
        ouvert.current = true;
        el.setAttribute("data-volume", "");
        setMontre("curseur");
      }
      plusTard();
    };
    const clic = (e: MouseEvent) => {
      if (reglable && e.detail > 0 && bouton(e)) e.stopImmediatePropagation();
    };
    const dehors = (e: PointerEvent) => {
      if (!boite.current?.contains(e.target as Node) && !bouton(e)) ferme();
    };
    el.addEventListener("pointerup", relache, true);
    el.addEventListener("click", clic, true);
    document.addEventListener("pointerdown", dehors, true);
    return () => {
      window.clearTimeout(timer.current);
      el.removeEventListener("pointerup", relache, true);
      el.removeEventListener("click", clic, true);
      document.removeEventListener("pointerdown", dehors, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!montre) return null;
  if (montre === "mot") return <div className="as-vol-mot" role="status">{t("player.phoneVolume")}</div>;
  const regle = (v: number) => {
    const p = playerRef.current;
    if (!p) return;
    /* Le lecteur lui-meme : `p.muted = x` est sans effet si le son a ete coupe
       autrement entre-temps (bouton de Vidstack, demarrage muet). */
    p.provider?.setVolume(v);
    p.provider?.setMuted(v === 0);
    p.controls.show(0);
    p.controls.hide(FERME_APRES_MS + 400);
    plusTard();
  };
  const niveau = muted ? 0 : volume;
  return (
    <div ref={boite} className="as-vol" style={{ left: place.x, bottom: place.y }} data-no-gesture="" data-no-sheet-drag="">
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={niveau}
        aria-label={t("player.volume")}
        onChange={(e) => regle(Number(e.target.value))}
        style={{ "--as-vol": `${niveau * 100}%` } as React.CSSProperties}
      />
    </div>
  );
}
