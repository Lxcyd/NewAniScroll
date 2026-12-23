import { useEffect, useRef, useState } from "react";
import { useMediaState, type MediaPlayerInstance } from "@vidstack/react";
import { useTranslation } from "react-i18next";

/** L'iPhone accepte `video.volume = x`, puis le remet a 1 juste apres (WebKit 241657) :
    lu tout de suite, il se faisait passer pour reglable, et le curseur ne savait faire
    que 0 et 100 % (24/12/2026, Luc). On relit donc un instant plus tard. */
let reglable: Promise<boolean> | null = null;
const volumeReglable = () =>
  (reglable ??= new Promise((ok) => {
    const v = document.createElement("video");
    v.volume = 0.5;
    window.setTimeout(() => ok(v.volume === 0.5), 60);
  }));

const FERME_APRES_MS = 3500;
const SORTIE_MS = 220;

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
  const [part, setPart] = useState(false);
  const ferme = () => {
    window.clearTimeout(timer.current);
    ouvert.current = false;
    (playerRef.current?.el as HTMLElement | null | undefined)?.removeAttribute("data-volume");
    setPart(true);
    timer.current = window.setTimeout(() => setMontre(null), SORTIE_MS);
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
    let reglable = false;
    void volumeReglable().then((r) => (reglable = r));
    const bouton = (e: Event) => (e.target as Element).closest?.<HTMLElement>(".vds-mute-button");
    /* Vidstack coupe le son au relachement (`pointerup`) : en capture, avant lui. */
    const relache = (e: PointerEvent) => {
      const b = bouton(e);
      if (!b || e.pointerType === "mouse") return;
      if (!reglable) {
        setPart(false);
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
        setPart(false);
        setMontre("curseur");
      }
      plusTard();
    };
    const clic = (e: MouseEvent) => {
      if (reglable && e.detail > 0 && bouton(e)) e.stopImmediatePropagation();
    };
    const dehors = (e: PointerEvent) => {
      if (ouvert.current && !boite.current?.contains(e.target as Node) && !bouton(e)) ferme();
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

  /* Le niveau sous le doigt, sans attendre la reponse du lecteur. */
  const [tire, setTire] = useState<number | null>(null);
  const piste = useRef<HTMLDivElement>(null);
  const son = useRef({ v: 0, image: 0 });
  useEffect(() => () => cancelAnimationFrame(son.current.image), []);

  if (!montre) return null;
  if (montre === "mot")
    return (
      <div className="as-vol-mot" data-part={part || undefined} role="status">
        {t("player.phoneVolume")}
      </div>
    );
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
  /* Au plus un reglage par image : le doigt en envoie davantage. */
  const suit = (x: number) => {
    const r = piste.current!.getBoundingClientRect();
    const v = Math.round(Math.min(1, Math.max(0, (x - r.left) / r.width)) * 100) / 100;
    setTire(v);
    son.current.v = v;
    son.current.image ||= requestAnimationFrame(() => {
      son.current.image = 0;
      regle(son.current.v);
    });
  };
  const lache = () => {
    if (tire === null) return;
    cancelAnimationFrame(son.current.image);
    son.current.image = 0;
    regle(son.current.v);
    setTire(null);
  };
  const niveau = tire ?? (muted ? 0 : volume);
  return (
    <div
      ref={boite}
      className="as-vol"
      data-part={part || undefined}
      data-tire={tire !== null || undefined}
      style={{ left: place.x, bottom: place.y, "--as-vol": niveau } as React.CSSProperties}
      data-no-gesture=""
      data-no-sheet-drag=""
      role="slider"
      tabIndex={0}
      aria-label={t("player.volume")}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(niveau * 100)}
      onKeyDown={(e) => {
        const pas = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05 }[e.key];
        if (!pas) return;
        e.preventDefault();
        e.stopPropagation();
        regle(Math.min(1, Math.max(0, niveau + pas)));
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        suit(e.clientX);
      }}
      onPointerMove={(e) => {
        if (tire === null) return;
        e.stopPropagation();
        suit(e.clientX);
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        lache();
      }}
      onPointerCancel={lache}
    >
      <div ref={piste} className="as-vol-piste">
        <i />
        <b />
      </div>
    </div>
  );
}
