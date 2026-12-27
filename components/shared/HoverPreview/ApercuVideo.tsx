import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { MdPause, MdPlayArrow, MdVolumeOff, MdVolumeUp } from "react-icons/md";

import { Lecteur, ORIGIN, PLAYING } from "@/lib/player/lecteurYoutube";
import { bilan, FOIS_MIN, reglageTrailer, suisTrailer } from "@/lib/player/trailerSobre";
import { useAmbientLights } from "@/lib/prefs/ambientLights";
import { useDataSaver } from "@/lib/prefs/dataSaver";
import { readMuted, writeMuted } from "@/lib/prefs/previewVolume";
import { detectBars, peekBars, type TrailerBars } from "@/lib/preview/trailerBars";
import { isFatalTrailerError, markTrailerBlocked } from "@/lib/preview/trailerBlocked";
import LumieresApercu from "./LumieresApercu";

/**
 * LA BANDE-ANNONCE DE L'APERCU AU DOIGT : UN SEUL LECTEUR, GARDE TOUTE LA VISITE
 * (26/12/2026, Luc : « toujours muet au lancement, ca doit marcher comme sur PC »).
 *
 * Safari n'accorde le son qu'apres un appui, mais il l'accorde A UN LECTEUR, pour toute sa vie
 * (WebKit, `removeBehaviorRestrictionsAfterFirstUserGesture`). Un lecteur neuf a chaque appui long
 * repartait donc sans droit. Celui-ci reste en vie dans le panneau ferme (`Sheet garde`) et change
 * de video par `loadVideoById`, comme TrailerStage sur PC.
 *
 * EN ATTENTE, IL JOUE DEJA, MUET (27/12/2026). Sur l'iPhone de Luc, un appui accordait le son a la
 * video en cours, jamais au lecteur a l'arret : Safari l'accorderait (essai au simulateur), YouTube
 * ne transmet sans doute pas l'ordre. Le premier appui de la visite, ou qu'il tombe, trouve donc une
 * video en cours ; elle s'arrete aussitot apres.
 *
 * Pas Vidstack : il recharge l'iframe a chaque video, donc un lecteur neuf.
 *
 * UNE SEULE IFRAME, a x3 (27/12/2026) : a x9 avec une copie floutee pour les lumieres, l'iPhone
 * fermait la page ; a x5 seule, encore une fois sur cinq. Les lumieres : LumieresApercu.
 */
const SRC = (id: string) => `${ORIGIN}/embed/${id}?enablejsapi=1&controls=0&mute=1&playsinline=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&cc_load_policy=0`;
/** De quoi naitre avant le premier apercu : n'importe quelle vraie bande-annonce fait l'affaire. */
const NAISSANCE = "5xqEp7R9SYM";
const MAX_ZOOM = 1.6;
const ENDED = 0;
const PAUSED = 2;
/** Un ordre envoye a un lecteur occupe se perd : on le redit. */
const REDIS_MS = 600;
/** Une pause si tot apres avoir demande le son : Safari l'a refuse. */
const REFUS_MS = 1400;
/** Sans aucun appui, le lecteur en attente cesse de jouer ; un contact le relance. */
const ATTENTE_MS = 60_000;
/** Ensuite elle repart a chaque doigt pose, le temps d'un appui, et pas plus de trois appuis. */
const CONTACT_MS = 1500;
const ESSAIS_MAX = 3;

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
  const [fois] = useState(() => Math.min(FOIS_MIN, reglageTrailer().fois));

  const joue = ytId && (!dataSaver || lance === ytId) ? ytId : null;
  const veut = useRef<string | null>(null);
  const envoye = useRef(0);
  const vueRef = useRef(false);
  const pauseVoulue = useRef(false);
  const sonDemande = useRef(0);
  /** La video a tourne depuis la demande : seule une pause d'APRES est un refus. */
  const reparti = useRef(false);
  /** Appuis tombes pendant que la video en attente jouait ; et pour la ligne temoin, ceux d'avant. */
  const essais = useRef(0);
  const compte = useRef({ prete: 0, bons: 0, tot: 0 });
  /** Jusqu'a quand le lecteur en attente peut jouer. 0 : il se tait. */
  const attente = useRef(0);
  const [suivie, setSuivie] = useState<string | null>(null);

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
    reparti.current = v.etat === PLAYING;
    // A l'arret (Safari vient de refuser), elle repart d'abord : YouTube ignore le son d'une video arretee.
    v.dis("playVideo");
    v.dis("setVolume", 100);
    v.dis("unMute");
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
        if (v.etat === PLAYING) {
          compte.current.prete ||= performance.now();
          if (performance.now() > attente.current) v.dis("pauseVideo");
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
      if (sonDemande.current && !reparti.current && v.etat === PLAYING) {
        reparti.current = true;
        sonDemande.current = performance.now();
      }
      if (sonDemande.current && reparti.current && v.etat === PAUSED && !pauseVoulue.current) refuse();
    };
    /** Refuse : l'image d'abord, le son au prochain contact. Les appuis suivants recomptent. */
    const refuse = () => {
      sonDemande.current = 0;
      essais.current = 0;
      droit("refuse");
      setMuet(true);
      v.dis("mute");
      v.dis("playVideo");
    };
    window.addEventListener("message", surMessage);

    const tour = window.setInterval(() => {
      const maintenant = performance.now();
      if (!v.parle) v.ecoute();
      const id = veut.current;
      if (document.hidden) return;
      if (!id) {
        if (son.current === "oui" || dataSaver) return;
        if (!attente.current) attente.current = maintenant + ATTENTE_MS;
        if (v.etat === PLAYING) {
          if (maintenant > attente.current) v.dis("pauseVideo");
        } else if (v.parle && maintenant < attente.current && maintenant - envoye.current > 2 * REDIS_MS) {
          envoye.current = maintenant;
          v.dis("mute");
          v.dis("playVideo");
        }
        return;
      }
      if (sonDemande.current && maintenant - sonDemande.current > REFUS_MS) {
        if (v.etat === PLAYING) {
          sonDemande.current = 0;
          droit("oui");
        } else if (v.etat === PAUSED && !pauseVoulue.current) refuse();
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
      if (son.current === "oui") return;
      if (!v.pret || !v.parle) return void compte.current.tot++;
      if (veut.current) {
        // Nos boutons savent quoi faire.
        const cible = e.target as Element;
        if (cible.closest?.(".as-preview-videobtn, .as-trailer-son")) return;
        if (cible.closest?.("a[href], .as-sheet-veil")) {
          // L'appui qui s'en va compte aussi : la video joue encore.
          if (v.etat === PLAYING) autorise();
        } else if (vueRef.current && !sonDemande.current && !readMuted()) {
          pauseVoulue.current = false;
          droit("essaye");
          demandeSon();
        }
        return;
      }
      if (dataSaver || essais.current >= ESSAIS_MAX) return;
      if (v.etat !== PLAYING) {
        // Trop tot : la lecture demandee DANS l'appui a une petite chance, le suivant une vraie.
        compte.current.tot++;
        v.dis("playVideo");
      }
      autorise();
      if (v.etat !== PLAYING) return;
      attente.current = performance.now() + 250;
      window.setTimeout(() => !veut.current && v.dis("pauseVideo"), 260);
    };
    /** Avec son puis muet, dans l'appui : rien ne s'entend, et le droit reste au lecteur. */
    const autorise = () => {
      v.dis("unMute");
      v.dis("mute");
      if (v.etat !== PLAYING) return;
      essais.current++;
      compte.current.bons++;
      droit("essaye");
    };
    /** Un doigt se pose : la video en attente repart, pour jouer deja quand l'appui se termine. */
    const surContact = () => {
      if (veut.current || !v.parle || son.current === "oui" || dataSaver || essais.current >= ESSAIS_MAX) return;
      attente.current = Math.max(attente.current, performance.now() + CONTACT_MS);
      if (v.etat === PLAYING) return;
      envoye.current = performance.now();
      v.dis("mute");
      v.dis("playVideo");
    };
    document.addEventListener("click", surAppui, true);
    document.addEventListener("touchstart", surContact, { capture: true, passive: true });
    return () => {
      window.removeEventListener("message", surMessage);
      window.clearInterval(tour);
      document.removeEventListener("click", surAppui, true);
      document.removeEventListener("touchstart", surContact, true);
    };
  }, [demandeSon, droit, dataSaver]);

  useEffect(() => {
    if (!boutons || pause) return;
    const tm = window.setTimeout(() => setBoutons(false), 2500);
    return () => window.clearTimeout(tm);
  }, [boutons, pause]);

  const fermee = bilan();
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
          {temoin === "refuse" && muet && (
            <button
              type="button"
              className="as-trailer-son"
              onClick={(e) => {
                e.stopPropagation();
                writeMuted(false);
                demandeSon();
              }}
            >
              <MdVolumeUp size={20} aria-hidden />
              {t("anime.trailerSound")}
            </button>
          )}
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
        <>
          {/* L'image fixe d'abord, et pour les videos dont les couleurs ne sont pas pretes. */}
          <div className="as-apercu-halo" data-off={suivie === ytId || undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt="" decoding="async" />
          </div>
          <div className="as-apercu-couleurs" data-on={suivie === ytId || undefined}>
            {joue && <LumieresApercu key={joue} ytId={joue} lecteur={video} surPret={setSuivie} />}
          </div>
        </>,
        lumiere,
      )}
      {ytId && TEMOIN() && (
        <p className="as-apercu-temoin">
          son : {temoin === "oui" ? "accordé" : temoin === "refuse" ? "refusé" : temoin === "essaye" ? "demandé" : "aucun appui avant"} · ×{fois} · prête à {(compte.current.prete / 1000).toFixed(1)} s · appuis {compte.current.bons} (trop tôt {compte.current.tot})
          {fermee?.cause === "tuee" && ` · page fermée par l'iPhone : ×${fermee.reglage.fois}, ${fermee.etape}, à ${Math.round(fermee.temps)} s de vidéo, après ${Math.round((fermee.t - fermee.depuis) / 1000)} s`}
        </p>
      )}
    </>
  );
}

/** PROVISOIRE (26/12/2026) : ce que l'iPhone a accepte, sur dev seulement. A retirer quand Luc a confirme. */
const TEMOIN = () => /^dev\.|^localhost$/.test(window.location.hostname);
