import { lisEtat, pose, SANS_CAPACITES, VIDE, type Media } from "./etat";
import { b64, BASE_TELE } from "./adresse";
import { suites, type Transport } from "./transport";

/**
 * APPLE TV ET TELES AIRPLAY, depuis Safari. Le lecteur de la page passe par hls.js, dont
 * AirPlay ne sait rien envoyer : une balise <video> a part, hors de la page, lit la playlist
 * elle-meme. Safari la donne a la tele ; nos commandes agissent sur la balise.
 *
 * Les sous-titres d'une balise ne partent pas sur la tele : ils entrent dans la playlist
 * (worker-tele, /airplay.m3u8). Leur taille se regle alors dans les reglages de l'Apple TV.
 */
type VideoSafari = HTMLVideoElement & { webkitShowPlaybackTargetPicker?: () => void; webkitCurrentPlaybackTargetIsWireless?: boolean };

let v: VideoSafari | null = null;
let quandLiee: (() => void) | null = null;
let muette = false; // changement d'episode : les evenements de l'ancien ne comptent pas

export const airplayDispo = () => typeof window !== "undefined" && "WebKitPlaybackTargetAvailabilityEvent" in window;

function balise(): VideoSafari {
  if (v) return v;
  const e = document.createElement("video") as VideoSafari;
  e.setAttribute("x-webkit-airplay", "allow");
  e.setAttribute("playsinline", "");
  e.preload = "auto";
  e.dataset.teleAirplay = "";
  e.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;bottom:0;left:0";
  document.body.appendChild(e);
  const etat = () => {
    if (muette || lisEtat().via !== "airplay") return;
    pose({ lecture: !e.paused && !e.ended, temps: e.currentTime, duree: Number.isFinite(e.duration) ? e.duration : 0, volume: e.volume, muet: e.muted, vitesse: e.playbackRate });
  };
  for (const n of ["play", "pause", "timeupdate", "seeked", "durationchange", "volumechange", "ratechange"]) e.addEventListener(n, etat);
  e.addEventListener("ended", () => {
    const m = lisEtat().media;
    if (!muette && m) suites.fini(m);
  });
  e.addEventListener("error", () => {
    const m = lisEtat().media;
    if (!muette && m && lisEtat().via === "airplay") suites.echec(m);
  });
  e.addEventListener("webkitcurrentplaybacktargetiswirelesschanged", () => {
    if (e.webkitCurrentPlaybackTargetIsWireless) {
      quandLiee?.();
      quandLiee = null;
    } else if (lisEtat().via === "airplay") coupe();
  });
  return (v = e);
}

/** L'iPhone garde le volume pour ses boutons : la page l'ecrit, rien ne change. */
function volumeReglable(e: HTMLVideoElement): boolean {
  const avant = e.volume;
  e.volume = 0.5;
  const oui = e.volume === 0.5;
  e.volume = avant;
  return oui;
}

/** Dans le clic : la liste d'Apple s'ouvre. `lie` est appele quand une tele est choisie. */
export function ouvreAirplay(lie: () => void): void {
  const e = balise();
  quandLiee = () => {
    pose({ via: "airplay", appareil: "AirPlay", natif: true, capacites: { ...SANS_CAPACITES, vitesse: true, volume: volumeReglable(e) } });
    lie();
  };
  if (e.webkitCurrentPlaybackTargetIsWireless) {
    quandLiee();
    quandLiee = null;
    return;
  }
  e.webkitShowPlaybackTargetPicker?.();
}

function coupe() {
  const { media, temps, dispo } = lisEtat();
  muette = true;
  v?.pause();
  v?.remove();
  v = null;
  pose({ ...VIDE, dispo });
  suites.coupe(media, temps);
}

/** Anizone ne laisse pas lire ses fichiers : premier horodatage constant (mesure le 25/12/2026,
    trois series), et une duree qui couvre tout episode. */
const NATIF = { pts: 133508 / 90000, duree: 3 * 3600 };

/** Premier horodatage (secondes) du flux : l'origine des sous-titres dans la playlist. */
export function premierPts(octets: Uint8Array): number | null {
  for (let o = octets.indexOf(0x47); o >= 0 && o + 188 <= octets.length; o += 188) {
    if (octets[o] !== 0x47) return null;
    if (!(octets[o + 1] & 0x40)) continue; // pas un debut de paquet
    const p = o + 4 + (octets[o + 3] & 0x20 ? octets[o + 4] + 1 : 0);
    const video = octets[p] === 0 && octets[p + 1] === 0 && octets[p + 2] === 1 && octets[p + 3] >= 0xe0 && octets[p + 3] <= 0xef;
    if (!video || !(octets[p + 7] & 0x80)) continue;
    const [a, b, c, d, e] = octets.subarray(p + 9, p + 14);
    return (((a >> 1) & 7) * 2 ** 30 + (b << 22) + ((c >> 1) << 15) + (d << 7) + (e >> 1)) / 90000;
  }
  return null;
}

/** La playlist d'origine, avec nos sous-titres dedans. A defaut, l'adresse telle quelle. */
export async function avecSousTitres(m: Media): Promise<string> {
  if (!m.hls || !m.pistes.length) return m.url;
  try {
    const texte = await (await fetch(m.url)).text();
    const lignes = texte.split(/\r?\n/).filter((l) => l && !/TYPE=(SUBTITLES|CLOSED-CAPTIONS)/.test(l));
    const absolu = (u: string, base: string) => new URL(u, base).href;
    const variantes = lignes.filter((l) => !l.startsWith("#")).map((l) => absolu(l, m.url));
    const maitre = texte.includes("#EXT-X-STREAM-INF");
    const media = maitre ? variantes[0] : m.url;
    const liste = m.natif ? "" : maitre ? await (await fetch(media)).text() : texte;
    const premier = liste.split(/\r?\n/).find((l) => l && !l.startsWith("#"));
    const duree = m.natif ? NATIF.duree : [...liste.matchAll(/#EXTINF:([\d.]+)/g)].reduce((n, x) => n + Number(x[1]), 0);
    let pts = m.natif ? NATIF.pts : 0;
    if (premier) {
      const r = await fetch(absolu(premier, media), { headers: { range: "bytes=0-65535" } });
      pts = premierPts(new Uint8Array(await r.arrayBuffer()).subarray(0, 65536)) ?? 0;
    }
    const st = m.pistes.map((p, i) => {
      const q = `u=${encodeURIComponent(p.src)}&d=${Math.ceil(duree)}&p=${Math.round(pts * 90000)}`;
      return `#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="st",NAME="${p.label.replace(/["\r\n]/g, "")} ${i + 1}",LANGUAGE="${p.language.replace(/[^\w-]/g, "")}",AUTOSELECT=NO,DEFAULT=NO,URI="/st.m3u8?${q}"`;
    });
    const corps = maitre
      ? lignes
          .filter((l) => l !== "#EXTM3U")
          .map((l) =>
            l.startsWith("#EXT-X-STREAM-INF") ? `${l.replace(/,(SUBTITLES|CLOSED-CAPTIONS)=("[^"]*"|NONE)/g, "")},SUBTITLES="st"`
              : l.startsWith("#") ? l.replace(/URI="([^"]+)"/, (_, u) => `URI="${absolu(u, m.url)}"`)
                : absolu(l, m.url),
          )
      : [`#EXT-X-STREAM-INF:BANDWIDTH=4000000,SUBTITLES="st"`, m.url];
    const adresse = `${BASE_TELE}/airplay.m3u8?m=${b64(["#EXTM3U", ...st, ...corps].join("\n"))}`;
    return adresse.length < 15_000 ? adresse : m.url;
  } catch {
    return m.url;
  }
}

const montrePiste = (i: number) => {
  const t = Array.from(v?.textTracks ?? []).filter((x) => x.kind === "subtitles");
  t.forEach((x, n) => (x.mode = n === i ? "showing" : "disabled"));
};

export const parAirplay: Transport = {
  /* L'Apple TV demande la video sans adresse de page : comme notre page, pas comme Google. */
  cible: "page",
  charge: async (m, temps, piste) => {
    const e = balise();
    muette = true;
    const src = await avecSousTitres(m);
    await new Promise<void>((ok, non) => {
      const fin = (f: () => void) => () => {
        clearTimeout(trop);
        e.removeEventListener("loadedmetadata", bon);
        e.removeEventListener("error", mal);
        f();
      };
      const bon = fin(ok);
      const mal = fin(() => non(new Error("refus")));
      const trop = setTimeout(mal, 25_000);
      e.addEventListener("loadedmetadata", bon);
      e.addEventListener("error", mal);
      e.src = src;
      e.load();
    });
    if (temps > 0) e.currentTime = temps;
    montrePiste(piste);
    muette = false;
    await e.play();
  },
  bascule: () => void (v?.paused ? v.play().catch(() => {}) : v?.pause()),
  va: (t) => v && (v.currentTime = t),
  volume: (n) => v && (v.volume = n),
  muet: () => v && (v.muted = !v.muted),
  vitesse: async (n) => v && (v.playbackRate = n),
  sousTitres: async (i) => montrePiste(i),
  arrete: coupe,
};
