import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useTouchUI } from "@/lib/mobile/useTouchUI";
import { usePlayerPrefs } from "@/lib/prefs/playerPrefs";
import { useTele } from "@/lib/tele/etat";
import { useInfos, voisin } from "@/lib/tele/infos";
import { agrandis, bascule, estVF, saute, va } from "@/lib/tele/seance";
import { Icone } from "./icones";

/** La telecommande reduite, au centre en bas (Luc, 27/12/2026) : ±5 s, pause, episode suivant ; la
    progression sous l'episode. Au doigt, une seule ligne : sans les ±5 s, qui sont dans la grande. Image FIXE de l'episode, jamais la video. Au doigt, on la tire
    vers le haut pour agrandir ; a la souris elle ne bouge pas (Luc, 26/12/2026). */
const BTN = "grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-white/[0.1] disabled:pointer-events-none disabled:opacity-30";

export default function Reduite() {
  const { t } = useTranslation();
  const touch = useTouchUI();
  const { seekStep } = usePlayerPrefs();
  const media = useTele((e) => e.media);
  const lecture = useTele((e) => e.lecture);
  const charge = useTele((e) => e.charge);
  const appareil = useTele((e) => e.appareil);
  const part = useTele((e) => (e.duree > 0 ? Math.round((e.temps / e.duree) * 1000) / 10 : 0));
  const infos = useInfos(media?.aniId, !!media && estVF(media.server));
  const carte = useRef<HTMLDivElement>(null);
  const tenue = useRef<{ x: number; y: number; bouge: boolean; dy: number } | null>(null);
  const glisse = useRef(false);

  useEffect(() => {
    document.body.classList.add("has-tele");
    return () => document.body.classList.remove("has-tele");
  }, []);

  const suit = (e: PointerEvent) => {
    const d = tenue.current;
    const c = carte.current;
    if (!d || !c) return;
    if (!d.bouge) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      d.bouge = true;
      glisse.current = true;
    }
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
    carte.current.style.transform = "";
    if (d.dy < -36) agrandis(true);
  };
  return (
    <div
      ref={carte}
      role="region"
      aria-label={t("tele.title")}
      className="as-tele-mini text-white"
      onPointerDown={(e) => {
        glisse.current = false;
        if (e.button || !touch) return;
        tenue.current = { x: e.clientX, y: e.clientY, bouge: false, dy: 0 };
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
      <button type="button" onClick={() => agrandis(true)} aria-label={t("tele.expand")} title={t("tele.expand")} className="as-tele-mini-infos">
        {media?.image ? <img src={media.image} alt="" draggable={false} className="h-[58px] w-[103px] shrink-0 rounded-lg object-cover" /> : <span className="grid h-[58px] w-[58px] shrink-0 place-items-center"><Icone nom="tele" /></span>}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-outfit text-[15px] font-semibold leading-tight">{media?.titre ?? appareil}</span>
          <span className="block truncate font-karla text-[13px] text-white/60">{charge ? t("tele.loading") : media?.sousTitre ?? t("tele.connected")}</span>
          {media && (
            <span aria-hidden data-tele-part="" className="mt-[7px] block h-[4px] w-[92%] overflow-hidden rounded-full bg-white/[0.16]">
              <span className="block h-full rounded-full bg-action" style={{ width: `${part}%` }} />
            </span>
          )}
        </span>
      </button>
      {media && (
        <div className="as-tele-mini-commandes">
          <Saut n={-seekStep} disabled={charge} nom={t("tele.backN", { n: seekStep })} />
          <button type="button" className="as-tele-mini-lecture" disabled={charge} onClick={bascule} aria-label={t(lecture ? "player.pause" : "player.play")}>
            <Icone nom={lecture ? "pause" : "lecture"} taille={20} />
          </button>
          <Saut n={seekStep} disabled={charge} nom={t("tele.forwardN", { n: seekStep })} />
          <button type="button" className={BTN} disabled={!voisin(infos, media.episode, 1)} onClick={() => void va(1)} aria-label={t("player.nextEpisode")}>
            <Icone nom="suivant" />
          </button>
        </div>
      )}
      <button type="button" className={`${BTN} max-md:hidden`} onClick={() => agrandis(true)} aria-label={t("tele.expand")}>
        <Icone nom="agrandir" />
      </button>
    </div>
  );
}

function Saut({ n, nom, disabled }: { n: number; nom: string; disabled: boolean }) {
  return (
    <button type="button" className={`${BTN} as-tele-mini-saut relative`} disabled={disabled} onClick={() => saute(n)} aria-label={nom} title={nom}>
      <Icone nom={n < 0 ? "recule" : "avance"} taille={28} />
      <span className="absolute font-karla text-[9.5px] font-bold tabular-nums">{Math.abs(n)}</span>
    </button>
  );
}
