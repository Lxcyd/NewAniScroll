import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { MdPause, MdPlayArrow, MdVolumeOff, MdVolumeUp } from "react-icons/md";

import { bilan, reglageTrailer, suisTrailer } from "@/lib/player/trailerSobre";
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
 * Les lumieres sont celles du PC : une seconde copie, toujours muette, floutee, calee sur
 * l'horloge de la premiere (cf. TrailerGlow).
 */
const ORIGIN = "https://www.youtube-nocookie.com";
const SRC = (id: string) => `${ORIGIN}/embed/${id}?enablejsapi=1&controls=0&mute=1&playsinline=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&cc_load_policy=0`;
/** De quoi naitre avant le premier apercu : n'importe quelle vraie bande-annonce fait l'affaire. */
const NAISSANCE = "5xqEp7R9SYM";
const MAX_ZOOM = 1.6;
const FOIS_COPIE = 2;
const ENDED = 0;
const PLAYING = 1;
const PAUSED = 2;
/** Un ordre envoye a un lecteur occupe se perd : on le redit. */
const REDIS_MS = 600;
/** Une pause si tot apres avoir demande le son : Safari l'a refuse. */
const REFUS_MS = 1400;
const ECART_S = 0.12;
const REPOS_MS = 1200;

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
  charge(id: string, a = 0) {
    this.id = null;
    this.t = 0;
    this.dis("loadVideoById", id, a);
  }
  /** Sous-titres automatiques : par video, et une bande blanche dans les lumieres. */
  sansTexte() {
    this.dis("unloadModule", "captions");
    this.dis("unloadModule", "cc");
  }
  /** Son horloge, prolongee entre deux messages. */
  heure() {
    return this.t + (this.etat === PLAYING && this.vu ? (performance.now() - this.vu) / 1000 : 0);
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

/** Le droit au son : inconnu, donne par un appui, confirme en jouant, ou refuse. */
type Son = "inconnu" | "donne" | "oui" | "refuse";

export default function ApercuVideo({ ytId, image, lumiere }: { ytId: string | null; image: string | null; lumiere: HTMLElement | null }) {
  const { t } = useTranslation();
  const ambiance = useAmbientLights();
  const dataSaver = useDataSaver();
  const video = useRef(new Lecteur());
  const copie = useRef(new Lecteur());
  /** L'iframe garde l'adresse de sa naissance : la changer la rechargerait. */
  const naissance = useRef(ytId ?? NAISSANCE);
  const naissanceCopie = useRef<string | null>(null);
  const son = useRef<Son>("inconnu");
  const [temoin, setTemoin] = useState<Son>("inconnu");
  const droit = useCallback((s: Son) => {
    son.current = s;
    setTemoin(s);
  }, []);
  const [vue, setVue] = useState(false);
  const [copieLa, setCopieLa] = useState(false);
  const [copieVue, setCopieVue] = useState(false);
  const [boutons, setBoutons] = useState(false);
  const [pause, setPause] = useState(false);
  const [muet, setMuet] = useState(true);
  /** Economie de donnees : il faut appuyer. */
  const [lance, setLance] = useState<string | null>(null);
  const [fois] = useState(() => reglageTrailer().fois);

  const joue = ytId && (!dataSaver || lance === ytId) ? ytId : null;
  const veut = useRef<string | null>(null);
  const envoye = useRef(0);
  const vueRef = useRef(false);
  const pauseVoulue = useRef(false);
  const sonDemande = useRef(0);
  /** Autorisation silencieuse en cours : a remettre en pause des la premiere image. */
  const essai = useRef(0);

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
    setCopieVue(false);
    setBoutons(false);
    setPause(false);
    setMuet(true);
    if (!joue) {
      v.dis("mute");
      v.dis("pauseVideo");
      copie.current.dis("pauseVideo");
      return;
    }
    essai.current = 0;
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
    const c = copie.current;
    const surMessage = (e: MessageEvent) => {
      if (e.origin !== ORIGIN) return;
      const qui = e.source === v.el?.contentWindow ? v : e.source === c.el?.contentWindow ? c : null;
      if (!qui) return;
      let data: any;
      try {
        data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      qui.lis(data);
      if (qui === c) return;
      if (data?.event === "onError") {
        if (veut.current && isFatalTrailerError(data.info)) markTrailerBlocked(veut.current);
        veut.current = null;
        vueRef.current = false;
        setVue(false);
        return;
      }
      if (!veut.current) {
        /* Autorise : la video tournait sans son, elle s'arrete. */
        if (v.etat === PLAYING) {
          if (essai.current && son.current === "inconnu") droit("donne");
          v.dis("pauseVideo");
        }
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

    let copieRedite = 0;
    let recale = 0;
    let copieTexte: string | null = null;
    let etatAvant: unknown;
    const tour = window.setInterval(() => {
      const maintenant = performance.now();
      if (!v.parle) v.ecoute();
      if (!c.parle) c.ecoute();
      const id = veut.current;
      if (!id) copieTexte = null;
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
      /* LA COPIE : meme video, meme etat, meme heure. */
      if (!vueRef.current || !c.pret) return;
      const h = v.heure();
      if (c.id !== id) {
        if (maintenant - copieRedite > REDIS_MS * 2) {
          copieRedite = maintenant;
          c.dis("mute");
          c.charge(id, h + 0.3);
        }
        return;
      }
      const tourne = v.etat === PLAYING;
      if (v.etat !== etatAvant || (tourne !== (c.etat === PLAYING) && maintenant - copieRedite > REDIS_MS)) {
        etatAvant = v.etat;
        copieRedite = maintenant;
        c.dis(tourne ? "playVideo" : "pauseVideo");
      }
      const ecart = c.heure() - h;
      if (Math.abs(ecart) > ECART_S && maintenant - recale > REPOS_MS) {
        recale = maintenant;
        c.dis("seekTo", Math.max(0, h + 0.03), true);
      }
      if (c.t > 0 && Math.abs(ecart) < 0.4 && copieTexte !== id) {
        copieTexte = id;
        c.sansTexte();
        setCopieVue(true);
      }
    }, 100);

    /* UN APPUI, ET SAFARI ACCORDE LE SON. Le message part dans l'appui meme, l'autorisation voyage
       avec lui. Panneau ferme : lecture muette aussitot arretee. Son refuse : on le redemande. */
    const surAppui = () => {
      if (!v.pret || !v.parle) return;
      if (veut.current) {
        if (vueRef.current && son.current === "refuse" && !readMuted()) {
          droit("donne");
          pauseVoulue.current = false;
          demandeSon();
        } else if (!vueRef.current && son.current === "inconnu") {
          // Le doigt qui se leve de l'appui long : c'est peut-etre le premier appui de la visite.
          v.dis("mute");
          v.dis("playVideo");
        }
        return;
      }
      if (son.current === "oui" || son.current === "donne") return;
      if (performance.now() - essai.current < 1500) return;
      essai.current = performance.now();
      son.current = "inconnu";
      v.dis("mute");
      v.dis("playVideo");
    };
    document.addEventListener("touchend", surAppui, true);
    document.addEventListener("click", surAppui, true);
    return () => {
      window.removeEventListener("message", surMessage);
      window.clearInterval(tour);
      document.removeEventListener("touchend", surAppui, true);
      document.removeEventListener("click", surAppui, true);
    };
  }, [demandeSon, droit]);

  /* La copie nait apres la premiere image, jamais avec elle, puis reste. */
  useEffect(() => {
    if (!vue || !ambiance || dataSaver || copieLa) return;
    const tm = window.setTimeout(() => {
      naissanceCopie.current = veut.current;
      setCopieLa(true);
    }, 500);
    return () => window.clearTimeout(tm);
  }, [vue, ambiance, dataSaver, copieLa]);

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
      {/* L'image ET la copie dans le meme flou : cote a cote, l'image fixe gardait sa couleur par-dessous. */}
      {lumiere && ambiance && !dataSaver && createPortal(
        <div className="as-apercu-halo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {ytId && image && <img src={image} alt="" decoding="async" data-cede={(copieVue && vue) || undefined} />}
          {copieLa && (
            <div className="as-apercu-copie" data-vue={(copieVue && vue) || undefined} style={taille(FOIS_COPIE)}>
              <iframe
                ref={(el) => void (copie.current.el = el)}
                src={SRC(naissanceCopie.current!)}
                title=""
                tabIndex={-1}
                allow="autoplay; encrypted-media; compute-pressure"
                onLoad={() => {
                  copie.current.repart();
                  copie.current.ecoute();
                }}
              />
            </div>
          )}
        </div>,
        lumiere,
      )}
      {ytId && TEMOIN() && (
        <p className="as-apercu-temoin">
          son : {temoin === "oui" ? "accordé" : temoin === "refuse" ? "refusé" : "en attente"} · lumières : {copieVue ? "suivent la vidéo" : copieLa ? "en préparation" : "image fixe"} · ×{fois}
        </p>
      )}
    </>
  );
}

/** PROVISOIRE (26/12/2026) : ce que l'iPhone a accepte, sur dev seulement. A retirer quand Luc a confirme. */
const TEMOIN = () => /^dev\.|^localhost$/.test(window.location.hostname);
