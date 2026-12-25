import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { useTele } from "@/lib/tele/etat";
import { useInfos, voisin } from "@/lib/tele/infos";
import { agrandis, bascule, estVF, va } from "@/lib/tele/seance";
import { Icone } from "./icones";

/** La telecommande reduite : image FIXE de l'episode, jamais la video. Sur PC, une carte
    qu'on deplace et qui retient sa place ; au doigt, une barre au-dessus des onglets qu'on
    tire vers le haut pour agrandir. */
const PLACE = "aniscroll.tele.place";
const MARGE = 8;
const BTN = "grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-white/[0.1] disabled:pointer-events-none disabled:opacity-30";

export default function Reduite() {
  const { t } = useTranslation();
  const touch = useTouchUI();
  const media = useTele((e) => e.media);
  const lecture = useTele((e) => e.lecture);
  const charge = useTele((e) => e.charge);
  const appareil = useTele((e) => e.appareil);
  const part = useTele((e) => (e.duree > 0 ? Math.round((e.temps / e.duree) * 1000) / 10 : 0));
  const infos = useInfos(media?.aniId, !!media && estVF(media.server));
  const carte = useRef<HTMLDivElement>(null);
  const tenue = useRef<{ x: number; y: number; gx: number; gy: number; bouge: boolean; dy: number } | null>(null);
  const glisse = useRef(false);

  useEffect(() => {
    document.body.classList.add("has-tele");
    return () => document.body.classList.remove("has-tele");
  }, []);

  const met = (x: number, y: number) => {
    const c = carte.current!;
    const px = Math.min(innerWidth - c.offsetWidth - MARGE, Math.max(MARGE, x));
    const py = Math.min(innerHeight - c.offsetHeight - MARGE, Math.max(MARGE, y));
    c.style.left = `${px}px`;
    c.style.top = `${py}px`;
    c.style.bottom = "auto";
    return [px, py];
  };
  useEffect(() => {
    if (touch) return;
    const remet = () => {
      try {
        const p = JSON.parse(localStorage.getItem(PLACE) || "null");
        if (p) met(p[0] * innerWidth, p[1] * innerHeight);
      } catch {
        /* place illisible : le coin d'office */
      }
    };
    remet();
    window.addEventListener("resize", remet);
    return () => window.removeEventListener("resize", remet);
  }, [touch]);

  const suit = (e: PointerEvent) => {
    const d = tenue.current;
    const c = carte.current;
    if (!d || !c) return;
    if (!d.bouge) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      d.bouge = true;
      glisse.current = true;
    }
    if (!touch) return void met(e.clientX - d.gx, e.clientY - d.gy);
    // Elle suit le doigt ; c'est le lacher qui agrandit (fin), jamais le milieu du geste.
    d.dy = Math.min(0, e.clientY - d.y);
    c.style.transform = `translateY(${d.dy * 0.5}px)`;
  };
  // Sur la fenetre, pas sur la carte : une souris rapide en sort avant le premier mouvement.
  const lache = useRef<(() => void) | null>(null);
  const ecoute = () => {
    lache.current?.();
    window.addEventListener("pointermove", suit);
    window.addEventListener("pointerup", fin);
    window.addEventListener("pointercancel", fin);
    lache.current = () => {
      window.removeEventListener("pointermove", suit);
      window.removeEventListener("pointerup", fin);
      window.removeEventListener("pointercancel", fin);
      lache.current = null;
    };
  };
  useEffect(() => () => lache.current?.(), []);

  const fin = () => {
    lache.current?.();
    const d = tenue.current;
    tenue.current = null;
    if (!d?.bouge || !carte.current) return;
    if (touch) {
      carte.current.style.transform = "";
      if (d.dy < -36) agrandis(true);
      return;
    }
    const r = carte.current.getBoundingClientRect();
    try {
      localStorage.setItem(PLACE, JSON.stringify([r.left / innerWidth, r.top / innerHeight]));
    } catch {
      /* stockage refuse */
    }
  };
  return (
    <div
      ref={carte}
      role="region"
      aria-label={t("tele.title")}
      className="as-tele-mini text-white"
      onPointerDown={(e) => {
        glisse.current = false;
        if (e.button) return;
        const r = e.currentTarget.getBoundingClientRect();
        tenue.current = { x: e.clientX, y: e.clientY, gx: e.clientX - r.left, gy: e.clientY - r.top, bouge: false, dy: 0 };
        ecoute();
      }}
      // Un deplacement n'est pas un appui.
      onClickCapture={(e) => {
        if (!glisse.current) return;
        glisse.current = false;
        e.stopPropagation();
        e.preventDefault();
      }}
    >
      <button type="button" onClick={() => agrandis(true)} aria-label={t("tele.expand")} title={t("tele.expand")} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        {media?.image ? <img src={media.image} alt="" draggable={false} className="h-[50px] w-[88px] shrink-0 rounded-lg object-cover" /> : <span className="grid h-[50px] w-[50px] shrink-0 place-items-center"><Icone nom="tele" /></span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-outfit text-[15px] font-semibold leading-tight">{media?.titre ?? appareil}</span>
          <span className="block truncate font-karla text-[13px] text-white/60">{charge ? t("tele.loading") : media?.sousTitre ?? t("tele.connected")}</span>
        </span>
      </button>
      {media && (
        <>
          <button type="button" className={BTN} disabled={charge} onClick={bascule} aria-label={t(lecture ? "player.pause" : "player.play")}>
            <Icone nom={lecture ? "pause" : "lecture"} />
          </button>
          <button type="button" className={BTN} disabled={!voisin(infos, media.episode, 1)} onClick={() => void va(1)} aria-label={t("player.nextEpisode")}>
            <Icone nom="suivant" />
          </button>
        </>
      )}
      <button type="button" className={`${BTN} max-sm:hidden`} onClick={() => agrandis(true)} aria-label={t("tele.expand")}>
        <Icone nom="agrandir" />
      </button>
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-white/[0.14]">
        <span className="block h-full bg-action" style={{ width: `${part}%` }} />
      </span>
    </div>
  );
}
