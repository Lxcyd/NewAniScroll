import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Lecteur, ORIGIN, PLAYING } from "@/lib/player/lecteurYoutube";
import { COLONNES, COULEURS, PAR_SECONDE, RANGEES } from "./couleurs";
import { Scene, useEtapes } from "./scene";

/**
 * Le combat contre Revolte, dans la bande-annonce officielle de la saison 2 (YouTube, rien chez nous).
 * Avant 60 s : au-dela, YouTube ne livre pas toujours la suite. UNE SEULE VIDEO, au PC comme au doigt :
 * une copie pour la lumiere doublait le chargement et faisait fermer la page a Safari. La lumiere vient
 * des couleurs du passage, relevees d'avance (couleurs.ts) et calees sur l'heure de la video.
 */
const VIDEO = "Fgj15FVP6IU";
const DEBUT = 36;
const FIN = 46.3;
/** Eteint ici : juste apres l'explosion doree, rallume sur le ciel orange. */
const OFF: [number, number] = [41, 43.05];
/** L'iframe est montee plus grande puis reduite, et trois fois plus haute : l'habillage de YouTube
    devient minuscule ou sort du cadre (cf. globals.css, bande-annonce au doigt). */
const FOIS = 5;
const IMAGE = `https://i.ytimg.com/vi/${VIDEO}/maxresdefault.jpg`;
const SRC = `${ORIGIN}/embed/${VIDEO}?enablejsapi=1&autoplay=1&mute=1&controls=0&playsinline=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&cc_load_policy=0&start=${DEBUT}`;

export default function Ambiance() {
  const { t } = useTranslation();
  const { n, pret, boite } = useEtapes([4000, 2500]);
  const video = useRef(new Lecteur());
  const toile = useRef<HTMLCanvasElement>(null);
  /** L'image de la video est la : la photo s'efface. Bloquee, la photo reste et l'eclaire. */
  const [joue, setJoue] = useState(false);
  const [on, setOn] = useState(true);

  useEffect(() => {
    const v = video.current;
    const octets = Uint8Array.from(atob(COULEURS), (c) => c.charCodeAt(0));
    const cases = COLONNES * RANGEES;
    const images = octets.length / (cases * 3);
    const ctx = toile.current!.getContext("2d")!;
    const pixels = ctx.createImageData(COLONNES, RANGEES);
    const recoit = (e: MessageEvent) => {
      if (e.origin !== ORIGIN || e.source !== v.el?.contentWindow) return;
      try {
        v.lis(typeof e.data === "string" ? JSON.parse(e.data) : e.data);
      } catch {
        /* pas pour nous */
      }
    };
    window.addEventListener("message", recoit);
    let vue = -1;
    let saut = 0;
    let relance = performance.now();
    const tour = window.setInterval(() => {
      const la = performance.now();
      if (!v.parle) v.ecoute();
      if (v.pret && v.etat !== PLAYING && la - relance > 1500) {
        relance = la;
        v.dis("playVideo");
      }
      const h = v.heure();
      if (h >= FIN && la - saut > 1500) {
        saut = la;
        v.dis("seekTo", DEBUT, true);
        return;
      }
      if (v.etat !== PLAYING || h < DEBUT || h > FIN + 0.3) return;
      if (h > DEBUT + 0.25) setJoue(true);
      setOn(h < OFF[0] || h > OFF[1]);
      const i = Math.min(images - 1, Math.floor((h - DEBUT) * PAR_SECONDE));
      if (i === vue) return;
      vue = i;
      for (let k = 0; k < cases; k++) {
        const o = (i * cases + k) * 3;
        pixels.data.set([octets[o], octets[o + 1], octets[o + 2], 255], k * 4);
      }
      ctx.putImageData(pixels, 0, 0);
    }, 50);
    return () => {
      window.removeEventListener("message", recoit);
      window.clearInterval(tour);
    };
  }, []);

  const allume = joue ? on : n === 0;
  const fondu = "absolute inset-0 h-full w-full transition-opacity duration-300";
  return (
    <Scene boite={boite} pret={pret} allume={allume} etiquette={t(allume ? "settings.aide.scene.allume" : "settings.aide.scene.eteint")}>
      <div className="absolute left-[17%] top-1/2 aspect-video w-[66%] -translate-y-1/2">
        <div data-lumiere="" className={`absolute inset-0 scale-[1.08] transition-opacity duration-300 [filter:blur(34px)_saturate(1.8)] ${allume ? "opacity-90" : "opacity-0"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={IMAGE} alt="" className={`${fondu} object-cover ${joue ? "opacity-0" : ""}`} />
          <canvas ref={toile} width={COLONNES} height={RANGEES} className={`${fondu} ${joue ? "" : "opacity-0"}`} />
        </div>
        <div className="absolute inset-0 overflow-hidden rounded-lg bg-black">
          <iframe
            ref={(el) => void (video.current.el = el)}
            src={SRC}
            title=""
            tabIndex={-1}
            allow="autoplay; encrypted-media; compute-pressure"
            onLoad={() => {
              video.current.repart();
              video.current.ecoute();
            }}
            className="pointer-events-none absolute left-1/2 top-1/2 max-w-none border-0"
            style={{ width: `${FOIS * 100}%`, height: `${FOIS * 300}%`, transform: `translate(-50%, -50%) scale(${1.01 / FOIS})` }}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img data-photo="" src={IMAGE} alt="" className={`${fondu} object-cover ${joue ? "opacity-0" : ""}`} />
        </div>
      </div>
    </Scene>
  );
}
