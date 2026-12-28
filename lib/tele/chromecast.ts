import { lisEtat, marque, pose, poseMorceaux, SANS_CAPACITES, type Media } from "./etat";
import { jetonRefuse, jetonTele } from "./compte";
import { lacheCompte } from "./code";
import { lisReglages, pourLaTele, rgba } from "./reglages";
import { suites, type Transport } from "./transport";

/**
 * LE CHROMECAST. Google garde la seance ouverte d'une page a l'autre ; ce fichier l'ouvre,
 * envoie l'episode, relaie les commandes et recopie l'etat de la tele dans etat.ts.
 *
 * `NEXT_PUBLIC_CAST_APP_ID` : notre propre lecteur (tv.aniscroll.com). Vide = le lecteur
 * standard de Google, qui n'a ni position ni decalage des sous-titres.
 */
export const APP_ID = process.env.NEXT_PUBLIC_CAST_APP_ID || "";
/** Canal de notre lecteur, pour ce que Google ne prevoit pas. */
const CANAL = "urn:x-cast:com.aniscroll.tele";

const w = () => window as any;
let joueur: any = null;
let manette: any = null;
let sdk: Promise<boolean> | null = null;
/** La tele a deja laisse un envoi sans reponse : le suivant a tout son temps. */
let lente = false;
let depuis = 0;
/** Notre recepteur vient de se presenter (tele.js, « sait »). */
let connu: (() => void) | null = null;
/** Le chargement en cours : un ancien episode qui s'arrete n'est pas une fin. */
let tour = 0;

const contexte = () => w().cast?.framework?.CastContext?.getInstance?.();
const seance = () => contexte()?.getCurrentSession?.() ?? null;

/** Charge le SDK de Google. Faux si ce navigateur ne sait pas diffuser. */
export function prepare(): Promise<boolean> {
  if (sdk) return sdk;
  // Chrome et ses cousins seulement (ni iPhone, ni Firefox) : inutile de demander le script.
  if (typeof window === "undefined" || !w().chrome) return Promise.resolve(false);
  sdk = new Promise((fini) => {
    let regle = false;
    const essaie = () => {
      if (regle || !w().chrome?.cast?.media || !contexte()) return regle;
      regle = true;
      branche();
      fini(true);
      return true;
    };
    if (essaie()) return;
    const avant = w().__onGCastApiAvailable;
    w().__onGCastApiAvailable = (oui: boolean) => {
      avant?.(oui);
      if (oui) essaie();
    };
    const s = document.createElement("script");
    s.src = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
    s.async = true;
    s.onerror = () => fini(false);
    document.head.appendChild(s);
    /* Edge et des Chrome durcis n'appellent pas toujours la fonction ci-dessus. */
    let essais = 0;
    const id = setInterval(() => {
      if (essaie() || ++essais > 40) clearInterval(id);
    }, 500);
  });
  return sdk;
}

function branche() {
  const { framework } = w().cast;
  const cast = w().chrome.cast;
  const ctx = contexte();
  ctx.setOptions({
    receiverApplicationId: APP_ID || cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
    autoJoinPolicy: cast.AutoJoinPolicy.ORIGIN_SCOPED,
  });
  joueur = new framework.RemotePlayer();
  manette = new framework.RemotePlayerController(joueur);
  manette.addEventListener(framework.RemotePlayerEventType.ANY_CHANGE, recopie);
  ctx.addEventListener(framework.CastContextEventType.SESSION_STATE_CHANGED, (e: any) => {
    const S = framework.SessionState;
    if (S.SESSION_STARTING && e.sessionState === S.SESSION_STARTING) {
      depuis = performance.now();
      pose({ liaison: true });
    }
    if (e.sessionState === S.SESSION_STARTED || e.sessionState === S.SESSION_RESUMED) ouvre();
    else if (e.sessionState === S.SESSION_ENDED) ferme();
  });
  pose({ dispo: true });
  if (seance()) ouvre();
}

/** Notre page entre dans la piece du compte : les autres appareils la voient (compte.ts). */
export async function donneCompte(): Promise<void> {
  if (!APP_ID || !seance()) return;
  const jeton = await jetonTele();
  seance()?.sendMessage?.(CANAL, { type: "compte", jeton, nom: seance()?.getCastDevice?.()?.friendlyName || "" })?.catch?.(() => {});
}

function ouvre() {
  marque(true);
  lacheCompte(); // la seance de Google passe avant
  pose({
    via: "chromecast",
    natif: false,
    modele: "",
    chrono: null,
    appareil: seance()?.getCastDevice?.()?.friendlyName || "",
    capacites: { vitesse: true, volume: true, apparence: true, position: !!APP_ID, decalage: !!APP_ID },
  });
  if (APP_ID) {
    const s = seance();
    s?.addMessageListener?.(CANAL, (_: string, texte: string) => {
      try {
        recois(JSON.parse(texte));
      } catch {
        /* pas pour nous */
      }
    });
    s?.sendMessage?.(CANAL, { type: "qui", reglages: pourLaTele() })?.catch?.(() => {});
    void donneCompte();
  }
  const deja = seance()?.getMediaSession?.();
  if (deja) surveille(deja);
  recopie();
}

/* UNE SEULE HEURE : celle que notre page tele envoie. Celle de Google peut rester bloquee au depart,
   et changer de lecteur y ramenait (Luc, 26/12/2026) ; elle ne sert qu'aux recepteurs muets.
   Tant que la video n'est pas placee (chargement, saut), on garde l'heure demandee. */
let attendue: { t: number; a: number } | null = null;
function placee(t: number, avance: boolean): number {
  if (!attendue) return t;
  if (Math.abs(t - attendue.t) < 2.5 || (avance && t > 0 && performance.now() - attendue.a > 6000)) attendue = null;
  return attendue?.t ?? t;
}

/** Notre recepteur parle : ce que la tele sait lire, et ses images perdues. */
function recois(m: any) {
  if (lisEtat().via !== "chromecast") return;
  if (m?.type === "sait") {
    pose({ natif: !!m.natif, modele: String(m.modele || "").slice(0, 200) });
    connu?.();
  } else if (m?.type === "heure") {
    const t = placee(Number(m.t) || 0, !!m.avance);
    pose({ reel: { t, a: performance.now(), avance: !!m.avance && !attendue }, ...(!lisEtat().charge && { temps: t }) });
  }
  else if (m?.type === "compte-refuse") void (jetonRefuse() && donneCompte());
  else if (m?.type === "pilote") pose({ pilote: !!m.toi });
  else if (m?.type === "piste") pose({ piste: Number(m.piste) });
  else if (m?.type === "segments") poseMorceaux(m);
  else if (m?.type === "episode") {
    /* Un autre appareil du compte a lance autre chose. */
    if (lisEtat().charge || !m.media?.url || m.media.url === lisEtat().media?.url) return;
    tour++;
    attendue = null;
    aSuivre = m.media.url;
    pose({ media: m.media, piste: Number(m.piste), duree: 0, segments: [], temps: Number(m.temps) || 0 });
  } else if (m?.type === "mesure") pose({ mesure: { perte: Number(m.perte) || 0, origine: true } });
}

function ferme() {
  attendue = null;
  const { media, temps, via } = lisEtat();
  marque(false);
  lente = false;
  tour++;
  if (via && via !== "chromecast") return; // l'ordinateur a deja pris le relais
  pose({ via: null, appareil: "", prete: false, charge: false, media: null, lecture: false, temps: 0, duree: 0, reel: null, vitesse: 1, piste: -1, segments: [], capacites: SANS_CAPACITES, agrandie: false, natif: false, mesure: null, chrono: null, pilote: true });
  if (via) suites.coupe(media, temps);
}

/** Lance par un autre appareil : la seance de Google est a suivre des qu'elle est la. */
let aSuivre = "";
const joue = () => ["PLAYING", "PAUSED"].includes(joueur?.playerState);

/** L'etat de la tele → le notre. */
function recopie() {
  if (!joueur || lisEtat().via !== "chromecast") return;
  const p: Parameters<typeof pose>[0] = { volume: joueur.volumeLevel ?? 1, muet: !!joueur.isMuted };
  if (joueur.isMediaLoaded && !lisEtat().charge) {
    p.lecture = !joueur.isPaused;
    if (!lisEtat().reel) p.temps = placee(joueur.currentTime || 0, true);
    if (joueur.duration > 0) p.duree = joueur.duration;
    if (joue()) p.prete = true;
    if (aSuivre && joueur.mediaInfo?.contentId === aSuivre && seance()?.getMediaSession?.()) {
      aSuivre = "";
      surveille(seance().getMediaSession());
    }
    /* Page rechargee : l'episode en cours revient de la tele. */
    const venu = joueur.mediaInfo?.customData?.media as Media | undefined;
    if (venu && !lisEtat().media) {
      p.media = venu;
      const actives: number[] = seance()?.getMediaSession?.()?.activeTrackIds || [];
      p.piste = APP_ID ? joueur.mediaInfo.customData.piste ?? -1 : actives.length ? actives[0] - 1 : -1;
    }
  }
  pose(p);
}

function surveille(m: any) {
  const monTour = tour;
  m.addUpdateListener((vivant: boolean) => {
    if (monTour !== tour) return;
    const raison = m.idleReason;
    if (vivant && m.playerState !== "IDLE") return;
    const media = lisEtat().media;
    if (!media || !raison) return;
    tour++;
    if (raison === "FINISHED") suites.fini(media);
    else if (raison === "ERROR") suites.echec(media);
  });
}

/** Ouvre le choix de l'appareil. A appeler DANS le clic. `ecoute` : attendre que la tele dise si
    elle lit le HLS elle-meme (anizone) ; les autres lecteurs partent tout de suite. */
export async function connecte(ecoute = false): Promise<boolean> {
  if (seance()) return true;
  const ctx = contexte();
  if (!ctx) return false;
  try {
    depuis = 0;
    const presente = APP_ID && ecoute ? new Promise<void>((r) => (connu = r)) : null;
    await ctx.requestSession();
    const relie = performance.now();
    if (presente && seance()) await Promise.race([presente, new Promise((r) => setTimeout(r, 2500))]);
    connu = null;
    if (depuis) pose({ chrono: { liaison: (relie - depuis) / 1000, source: 0, tele: 0, essais: 0 } });
    return !!seance();
  } catch (e) {
    if (e === "cancel") return false;
    throw e;
  } finally {
    pose({ liaison: false });
  }
}

/** Envoie un episode. Rejette si la tele refuse. */
async function charge(media: Media, temps: number, piste: number): Promise<void> {
  const s = seance();
  if (!s) throw new Error("no_session");
  const M = w().chrome.cast.media;
  const monTour = ++tour;
  const info = new M.MediaInfo(media.url, media.hls && !media.natif ? "application/x-mpegURL" : "video/mp4");
  info.streamType = M.StreamType.BUFFERED;
  /* `natif` (anizone) : annonce comme un fichier simple, il va droit a la balise <video>, dont
     le lecteur HLS se passe de CORS. Le lecteur de Google, lui, en exige. */
  if (media.hls && !media.natif && M.HlsSegmentFormat) {
    info.hlsSegmentFormat = media.fmp4 ? M.HlsSegmentFormat.FMP4 : M.HlsSegmentFormat.TS;
    if (M.HlsVideoSegmentFormat) info.hlsVideoSegmentFormat = media.fmp4 ? M.HlsVideoSegmentFormat.FMP4 : M.HlsVideoSegmentFormat.MPEG2_TS;
  }
  const meta = new M.TvShowMediaMetadata();
  meta.seriesTitle = media.titre;
  meta.title = media.sousTitre;
  meta.episode = media.episode;
  if (media.image) meta.images = [new (w().chrome.cast.Image)(media.image)];
  info.metadata = meta;
  /* Notre lecteur dessine les sous-titres lui-meme (worker-tele/public/tele.js). */
  info.tracks = (APP_ID ? [] : media.pistes).map((p, i) => {
    const t = new M.Track(i + 1, M.TrackType.TEXT);
    t.trackContentId = p.src;
    t.trackContentType = "text/vtt";
    t.subtype = M.TextTrackType.SUBTITLES;
    t.name = p.label;
    t.language = p.language;
    return t;
  });
  info.textTrackStyle = style();
  info.customData = { media, piste, reglages: pourLaTele() };
  const req = new M.LoadRequest(info);
  req.currentTime = Math.max(0, temps);
  attendue = { t: req.currentTime, a: performance.now() };
  req.autoplay = true;
  if (piste >= 0 && !APP_ID) req.activeTrackIds = [piste + 1];
  /* `loadMedia` dit seulement que la demande est passee : on attend que la tele lise. */
  await new Promise<void>((ok, non) => {
    const { ANY_CHANGE } = w().cast.framework.RemotePlayerEventType;
    let partie = false;
    const fin = (e?: Error) => {
      clearTimeout(trop);
      clearTimeout(muette);
      manette.removeEventListener(ANY_CHANGE, voit);
      if (e) non(e);
      else {
        lente = false;
        ok();
      }
    };
    const voit = () => {
      if (monTour !== tour) return fin(new Error("remplace"));
      if (joueur?.playerState === "BUFFERING" && joueur.mediaInfo?.contentId === media.url) clearTimeout(muette);
      if (!partie) return;
      const m = s.getMediaSession();
      if (m?.playerState === "IDLE" && m.idleReason === "ERROR") fin(new Error("refus"));
      else if (joue()) fin();
    };
    const trop = setTimeout(() => fin(new Error("delai")), 25_000);
    /* Aucun signe : un autre lecteur, sans attendre davantage. Une seule fois, au cas ou la
       tele ou son Wi-Fi seraient simplement lents. */
    const muette = lente ? undefined : setTimeout(() => {
      lente = true;
      fin(new Error("delai"));
    }, 12_000);
    manette.addEventListener(ANY_CHANGE, voit);
    s.loadMedia(req).then(
      (code: unknown) => {
        if (code) return fin(new Error(String(code)));
        partie = true;
        clearTimeout(muette);
        voit();
      },
      (e: unknown) => fin(new Error(String(e))),
    );
  });
  const m = s.getMediaSession();
  if (m) surveille(m);
}
/** Laisse la tele a l'image de l'ordinateur, qui a deja pris la place : un arret pourrait la couper. */
export const quitte = () => contexte()?.endCurrentSession(false);

/** A la fin d'un chargement : l'etat de la tele etait ignore pendant ce temps. */
export const relis = () => recopie();

function style() {
  const M = w().chrome.cast.media;
  const r = lisReglages();
  const st = new M.TextTrackStyle();
  st.foregroundColor = rgba(r.couleur, 1);
  st.backgroundColor = r.fond ? rgba(r.couleurFond, r.opaciteFond) : "#00000000";
  st.edgeType = r.fond ? M.TextTrackEdgeType.NONE : M.TextTrackEdgeType.OUTLINE;
  st.edgeColor = "#000000FF";
  st.fontScale = r.taille / 100;
  st.fontGenericFamily = r.police === "serif" ? M.TextTrackFontGenericFamily.SERIF : r.police === "monospace" ? M.TextTrackFontGenericFamily.MONOSPACED_SANS_SERIF : M.TextTrackFontGenericFamily.SANS_SERIF;
  return st;
}

export const parChromecast: Transport = {
  cible: APP_ID ? "page" : "chromecast",
  charge,
  bascule: () => manette?.playOrPause(),
  va: (t: number) => {
    if (!joueur) return;
    attendue = { t, a: performance.now() };
    const parGoogle = () => {
      joueur.currentTime = t;
      manette.seek();
    };
    /* Notre page se place elle-meme : par Google, le saut commencait 0,5 a 0,9 s plus tard. */
    const envoi = APP_ID && seance()?.sendMessage?.(CANAL, { type: "va", temps: t });
    if (envoi) envoi.catch(parGoogle);
    else parGoogle();
  },
  volume: (v: number) => {
    if (!joueur) return;
    joueur.volumeLevel = v;
    manette.setVolumeLevel();
  },
  muet: () => manette?.muteOrUnmute(),
  arrete: () => contexte()?.endCurrentSession(true),
  message: (m) => {
    if (APP_ID) seance()?.sendMessage?.(CANAL, m)?.catch?.(() => {});
  },
  /** Piste et apparence partent ensemble : Google n'a qu'un message pour les deux. */
  sousTitres: (piste: number): Promise<void> =>
    new Promise((ok, non) => {
      const s = seance();
      const m = s?.getMediaSession?.();
      if (!m) return ok();
      if (APP_ID) return void s.sendMessage(CANAL, { type: "sous-titres", piste, reglages: pourLaTele() }).then(ok, non);
      const M = w().chrome.cast.media;
      m.editTracksInfo(new M.EditTracksInfoRequest(piste >= 0 ? [piste + 1] : [], style()), ok, non);
    }),
  /* Le SDK web n'a pas de bouton vitesse ; le recepteur, lui, comprend le message. */
  vitesse: (v: number): Promise<unknown> => {
    const s = seance();
    const m = s?.getMediaSession?.();
    if (!m) return Promise.resolve();
    return s.sendMessage("urn:x-cast:com.google.cast.media", {
      type: "SET_PLAYBACK_RATE",
      playbackRate: v,
      mediaSessionId: m.mediaSessionId,
      requestId: Math.floor(Math.random() * 1e6) + 1,
    });
  },
};
