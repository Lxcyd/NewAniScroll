import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { MdPause, MdPlayArrow, MdVolumeOff, MdVolumeUp } from "react-icons/md";

import { bilan, FOIS_SOBRE, reglageTrailer, suisTrailer } from "@/lib/player/trailerSobre";
import { useAmbientLights } from "@/lib/prefs/ambientLights";
import { useDataSaver } from "@/lib/prefs/dataSaver";
import { readMuted, writeMuted } from "@/lib/prefs/previewVolume";
import { detectBars, peekBars, type TrailerBars } from "@/lib/preview/trailerBars";
import { isFatalTrailerError, markTrailerBlocked } from "@/lib/preview/trailerBlocked";

/**
 * LA BANDE-ANNONCE DE L'APERCU AU DOIGT : UN SEUL LECTEUR, GARDE TOUTE LA VISITE
 * (26/12/2026, Luc : « toujours muet au lancement, ca doit marcher comme sur PC »).
 *
 * Safari n'accorde le son qu'apres un appui, mais il l'accorde A UN LECTEUR, pour toute sa vie
 * (WebKit, `removeBehaviorRestrictionsAfterFirstUserGesture`). Un lecteur neuf a chaque appui long
 * repartait donc sans droit. Celui-ci reste en vie dans le panneau ferme (`Sheet garde`) et change
 * de video par `loadVideoById`, comme TrailerStage sur PC. Le premier appui de la visite, ou qu'il
 * tombe, le fait jouer une fraction de seconde SANS SON : il est autorise.
 *
 * Pas Vidstack : il recharge l'iframe a chaque video, donc un lecteur neuf.
 *
 * UNE SEULE IFRAME, a x5 et non x9 (27/12/2026) : une seconde copie floutee faisait les lumieres,
 * et l'iPhone fermait la page peu apres la premiere image. L'image fixe eclaire.
 */
const ORIGIN = "https://www.youtube-nocookie.com";
const SRC = (id: string) => `${ORIGIN}/embed/${id}?enablejsapi=1&controls=0&mute=1&playsinline=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&cc_load_policy=0`;
/** De quoi naitre avant le premier apercu : n'importe quelle vraie bande-annonce fait l'affaire. */
const NAISSANCE = "5xqEp7R9SYM";
const MAX_ZOOM = 1.6;
const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
/** Un ordre envoye a un lecteur occupe se perd : on le redit. */
const REDIS_MS = 600;
/** Une pause si tot apres avoir demande le son : Safari l'a refuse. */
const REFUS_MS = 1400;

/** Le dernier etat connu d'une iframe YouTube, et de quoi lui parler. */
class Lecteur {
  el: HTMLIFrameElement | null = null;
  pret = false;
  parle = false;
  t = 0;
  vu = 0;
  etat: unknown;
  id: string | null = null;
  envoie(event: string, reste: object) {
    if (this.pret) this.el?.contentWindow?.postMessage(JSON.stringify({ event, ...reste }), ORIGIN);
  }
  dis(func: string, ...args: unknown[]) {
    this.envoie("command", { func, args });
  }
  ecoute() {
    this.envoie("listening", { id: 1, channel: "widget" });
  }
  charge(id: string) {
    this.id = null;
    this.t = 0;
    this.dis("loadVideoById", id);
  }
  /** Sous-titres automatiques : a redire pour chaque video. */
  sansTexte() {
    this.dis("unloadModule", "captions");
    this.dis("unloadModule", "cc");
  }
  lis(data: any) {
    this.parle = true;
    const i = data?.info;
    if (i?.videoData?.video_id) this.id = i.videoData.video_id;
    if (typeof i?.currentTime === "number") {
      this.t = i.currentTime;
      this.vu = performance.now();
    }
    const s = data?.event === "onStateChange" ? i : i?.playerState;
    if (s !== undefined) this.etat = s;
  }
  repart() {
    this.pret = true;
    this.parle = false;
    this.id = null;
    this.etat = undefined;
    this.t = 0;
  }
}

/** Le son : pas encore demande, essaye dans un appui, entendu pour de vrai, ou refuse. */
type Son = "inconnu" | "essaye" | "oui" | "refuse";

export default function ApercuVideo({ ytId, image, lumiere }: { ytId: string | null; image: string | null; lumiere: HTMLElement | null }) {
  const { t } = useTranslation();
  const ambiance = useAmbientLights();
  const dataSaver = useDataSaver();
  const video = useRef(new Lecteur());
  /** L'iframe garde l'adresse de sa naissance : la changer la rechargerait. */
  const naissance = useRef(ytId ?? NAISSANCE);
  const son = useRef<Son>("inconnu");
  const [temoin, setTemoin] = useState<Son>("inconnu");
  const droit = useCallback((s: Son) => {
    son.current = s;
    setTemoin(s);
  }, []);
  const [vue, setVue] = useState(false);
  const [boutons, setBoutons] = useState(false);
  const [pause, setPause] = useState(false);
  const [muet, setMuet] = useState(true);
  /** Economie de donnees : il faut appuyer. */
  const [lance, setLance] = useState<string | null>(null);
  const [fois] = useState(() => Math.min(FOIS_SOBRE, reglageTrailer().fois));

  const joue = ytId && (!dataSaver || lance === ytId) ? ytId : null;
  const veut = useRef<string | null>(null);
  const envoye = useRef(0);
  const vueRef = useRef(false);
  const pauseVoulue = useRef(false);
  const sonDemande = useRef(0);

  const [bandes, setBandes] = useState<TrailerBars | null>(null);
  useEffect(() => {
    if (!joue) return;
    let vivant = true;
    setBandes(peekBars(joue));
    void detectBars(joue).then((b) => vivant && setBandes(b));
    return () => {
      vivant = false;
    };
  }, [joue]);
  const zoom = bandes ? Math.min(MAX_ZOOM, Math.max(1, 1 / (1 - 2 * bandes.tb), 1 / (1 - 2 * bandes.lr))) : 1;

  const demandeSon = useCallback(() => {
    const v = video.current;
    sonDemande.current = performance.now();
    v.dis("setVolume", 100);
    v.dis("unMute");
    v.dis("playVideo");
    setMuet(false);
  }, []);

  /* La video demandee. Fermer ne demonte rien : pause, en silence. */
  useEffect(() => {
    const v = video.current;
    veut.current = joue;
    vueRef.current = false;
    pauseVoulue.current = false;
    sonDemande.current = 0;
    setVue(false);
    setBoutons(false);
    setPause(false);
    setMuet(true);
    if (!joue) {
      v.dis("mute");
      v.dis("pauseVideo");
      return;
    }
    // Une seule video YouTube a la fois : celle de la fiche se retire (TrailerTile).
    window.dispatchEvent(new Event("aniscroll:apercu"));
    v.dis("mute");
    v.charge(joue);
    envoye.current = performance.now();
  }, [joue]);

  /* Le journal de la page tuee (lib/player/trailerSobre). */
  useEffect(() => {
    if (!joue) return;
    bilan();
    return suisTrailer(joue, { ...reglageTrailer(), fois }, () => ({
      etape: vueRef.current ? "affiche" : "lance",
      temps: video.current.t,
      joue: video.current.etat === PLAYING,
    }));
  }, [joue, fois]);

  useEffect(() => {
    const v = video.current;
    const surMessage = (e: MessageEvent) => {
      if (e.origin !== ORIGIN) return;
      if (e.source !== v.el?.contentWindow) return;
      let data: any;
      try {
        data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      v.lis(data);
      if (data?.event === "onError") {
        if (veut.current && isFatalTrailerError(data.info)) markTrailerBlocked(veut.current);
        veut.current = null;
        vueRef.current = false;
        setVue(false);
        return;
      }
      if (!veut.current) {
        /* Essai silencieux d'un appui : la video tournait sans son, elle s'arrete. */
        if (v.etat === PLAYING) v.dis("pauseVideo");
        return;
      }
      if (v.id !== veut.current) return;
      setPause(v.etat === PAUSED || v.etat === ENDED);
      if (v.etat === PLAYING && v.t > 0.04 && !vueRef.current) {
        vueRef.current = true;
        setVue(true);
        v.sansTexte();
        if (!readMuted()) demandeSon();
      }
      if (sonDemande.current && v.etat === PAUSED && !pauseVoulue.current) {
        /* Refuse : l'image d'abord, le son au prochain contact. */
        sonDemande.current = 0;
        droit("refuse");
        setMuet(true);
        v.dis("mute");
        v.dis("playVideo");
      }
    };
    window.addEventListener("message", surMessage);

    const tour = window.setInterval(() => {
      const maintenant = performance.now();
      if (!v.parle) v.ecoute();
      const id = veut.current;
      if (!id || document.hidden) return;
      if (sonDemande.current && maintenant - sonDemande.current > REFUS_MS) {
        sonDemande.current = 0;
        if (v.etat === PLAYING) droit("oui");
      }
      if (!vueRef.current && v.pret && maintenant - envoye.current > REDIS_MS) {
        envoye.current = maintenant;
        if (v.id !== id) v.charge(id);
        else v.dis("playVideo");
      }
    }, 100);

    /* UN APPUI, ET SAFARI ACCORDE LE SON. Les ordres partent dans l'appui meme, l'autorisation voyage
       avec eux. `click` seul : Safari ne tient pas tout `touchend` pour un geste, et en l'ecoutant
       d'abord on ratait le vrai (27/12/2026). On recommence a chaque appui tant que le son n'a pas
       ete ENTENDU : une lecture muette reussit aussi sans autorisation et ne prouve rien.
       « Avec son » puis « muet » sur une video arretee : silencieux, et c'est deja un geste. */
    const surAppui = (e: MouseEvent) => {
      if (!v.pret || !v.parle || son.current === "oui") return;
      if (veut.current) {
        // Un lien ou le fond : on s'en va. Nos deux boutons, eux, savent quoi faire.
        const part = (e.target as Element).closest?.("a[href], .as-sheet-veil, .as-preview-videobtn");
        if (!part && vueRef.current && !sonDemande.current && !readMuted()) {
          pauseVoulue.current = false;
          droit("essaye");
          demandeSon();
        }
        return;
      }
      droit("essaye");
      if (v.etat !== PLAYING) v.dis("unMute");
      v.dis("mute");
      v.dis("playVideo");
    };
    document.addEventListener("click", surAppui, true);
    return () => {
      window.removeEventListener("message", surMessage);
      window.clearInterval(tour);
      document.removeEventListener("click", surAppui, true);
    };
  }, [demandeSon, droit]);

  useEffect(() => {
    if (!boutons || pause) return;
    const tm = window.setTimeout(() => setBoutons(false), 2500);
    return () => window.clearTimeout(tm);
  }, [boutons, pause]);

  const taille = (f: number) => ({ "--fois": f, "--zoom": zoom }) as CSSProperties;
  return (
    <>
      <div className="as-apercu-video" data-vue={vue || undefined} data-joue={(vue && !pause) || undefined} data-muet={muet || undefined} data-son={temoin} style={taille(fois)}>
        <iframe
          ref={(el) => void (video.current.el = el)}
          src={SRC(naissance.current)}
          title=""
          tabIndex={-1}
          allow="autoplay; encrypted-media; compute-pressure"
          onLoad={() => {
            video.current.repart();
            video.current.ecoute();
            envoye.current = 0;
          }}
        />
      </div>
      {vue && (
        <div className="as-apercu-touches" data-on={boutons || pause || undefined} onClick={() => setBoutons((b) => !b)}>
          <button
            type="button"
            className="as-preview-videobtn"
            aria-label={t(pause ? "player.play" : "player.pause")}
            onClick={(e) => {
              e.stopPropagation();
              pauseVoulue.current = !pause;
              video.current.dis(pause ? "playVideo" : "pauseVideo");
              setBoutons(true);
            }}
          >
            {pause ? <MdPlayArrow size={34} /> : <MdPause size={34} />}
          </button>
          <button
            type="button"
            className="as-preview-videobtn"
            aria-label={t(muet ? "player.unmute" : "player.mute")}
            onClick={(e) => {
              e.stopPropagation();
              writeMuted(!muet);
              if (muet) return demandeSon();
              sonDemande.current = 0;
              video.current.dis("mute");
              setMuet(true);
            }}
          >
            {muet ? <MdVolumeOff size={24} /> : <MdVolumeUp size={24} />}
          </button>
        </div>
      )}
      {ytId && dataSaver && lance !== ytId && (
        <button type="button" className="as-apercu-lancer" aria-label={t("player.play")} onClick={() => setLance(ytId)}>
          <MdPlayArrow size={52} color="#fff" />
        </button>
      )}
      {lumiere && ytId && image && ambiance && !dataSaver && createPortal(
        <div className="as-apercu-halo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt="" decoding="async" />
        </div>,
        lumiere,
      )}
      {ytId && TEMOIN() && (
        <p className="as-apercu-temoin">
          son : {temoin === "oui" ? "accordé" : temoin === "refuse" ? "refusé" : temoin === "essaye" ? "demandé" : "aucun appui avant"} · ×{fois}
          {bilan()?.cause === "tuee" && " · page fermée par l'iPhone juste avant"}
        </p>
      )}
    </>
  );
}

/** PROVISOIRE (26/12/2026) : ce que l'iPhone a accepte, sur dev seulement. A retirer quand Luc a confirme. */
const TEMOIN = () => /^dev\.|^localhost$/.test(window.location.hostname);
