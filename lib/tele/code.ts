import { lisEtat, pose, poseMorceaux, SANS_CAPACITES, VIDE, type Media } from "./etat";
import { pourLaTele } from "./reglages";
import { suites, type Transport } from "./transport";
import { BASE_TELE } from "./adresse";
import { jetonRefuse, jetonTele } from "./compte";

/**
 * TOUTE AUTRE TELE : elle ouvre tv.aniscroll.com, affiche un code, et le Worker relaie nos
 * messages (worker-tele/). La tele ne donne son heure qu'aux changements et toutes les 15 s ;
 * entre deux, on la prolonge ici. La telecommande du compte (compte.ts) parle a la tele avec les
 * memes messages ; la tele y dit en plus ce qu'elle joue, car un autre appareil l'a lance.
 */
const GARDE = "aniscroll.tele.code";
const SANS_NOUVELLES_MS = 60_000;
/** Une courte coupure de Wi-Fi ne fait pas clignoter la telecommande. */
const DOUTE_MS = 5000;
/** Page rechargee : la tele repond aussitot, ou elle est eteinte. */
const REPRISE_MS = 20_000;

type Salon = { code: string; cle: string; media?: Media | null; piste?: number; compte?: { moi: string; ouvre: () => WebSocket } };
const relaye = () => ![null, "chromecast", "airplay"].includes(lisEtat().via);
export type Refus = "inconnu" | "pris" | "trop" | "reseau";

let ws: WebSocket | null = null;
let salon: Salon | null = null;
let essais = 0;
let retente: ReturnType<typeof setTimeout> | undefined;
let absente: ReturnType<typeof setTimeout> | undefined;
let doute: ReturnType<typeof setTimeout> | undefined;
let base = { temps: 0, a: 0 };
let annonce: (() => void) | null = null;
let envoi: { ok: () => void; non: (e: Error) => void } | null = null;

const range = () => {
  try {
    if (salon?.compte) return;
    if (salon) localStorage.setItem(GARDE, JSON.stringify(salon));
    else localStorage.removeItem(GARDE);
  } catch {
    /* stockage refuse : pas de reprise apres un rechargement */
  }
};
const dis = (m: object) => {
  if (ws?.readyState === 1) ws.send(JSON.stringify(m));
};

export function codeEnCours(): boolean {
  try {
    return !!localStorage.getItem(GARDE);
  } catch {
    return false;
  }
}

/** Entre le code lu sur la tele. */
export function connecteCode(code: string): Promise<true | Refus> {
  return new Promise((fini) => {
    let s: WebSocket;
    try {
      s = new WebSocket(`${BASE_TELE.replace(/^http/, "ws")}/ws?role=manette&code=${encodeURIComponent(code)}`);
    } catch {
      return fini("reseau");
    }
    const trop = setTimeout(() => {
      s.close();
      fini("reseau");
    }, 10_000);
    s.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type !== "apparie") return;
      clearTimeout(trop);
      salon = { code, cle: m.cle };
      /* La tele dit ensuite si elle sait lire anizone : le choix du lecteur l'attend un peu. */
      const pret = () => {
        clearTimeout(muette);
        annonce = null;
        fini(true);
      };
      annonce = pret;
      const muette = setTimeout(pret, 1500);
      adopte(s);
      installe();
    };
    s.onclose = (e) => {
      clearTimeout(trop);
      fini(({ 4404: "inconnu", 4409: "pris", 4429: "trop" } as Record<number, Refus>)[e.code] ?? "reseau");
    };
  });
}

/** Page rechargee, ou telephone sorti de veille. */
export function reprendsCode(): void {
  if (salon) return;
  try {
    salon = JSON.parse(localStorage.getItem(GARDE) || "null");
  } catch {
    salon = null;
  }
  if (salon) relie();
}

/** Une tele du compte a repondu. Faux si cet appareil en commande deja une. */
export function adopteCompte(s: WebSocket, moi: string, ouvre: () => WebSocket): boolean {
  if (salon || lisEtat().via) return false;
  salon = { code: "", cle: "", compte: { moi, ouvre } };
  adopte(s);
  installe();
  return true;
}
/** La tele jointe par code entre dans la piece du compte : le telephone la voit (compte.ts). */
export async function donneCompteCode(): Promise<void> {
  if (!process.env.NEXT_PUBLIC_CAST_APP_ID || !salon || salon.compte) return;
  const jeton = await jetonTele();
  if (salon && !salon.compte) dis({ type: "compte", jeton, nom: lisEtat().appareil });
}
/** Sans toucher a la tele : le compte a change, ou Google a repris sa propre seance ici. */
export function lacheCompte(): void {
  if (!salon?.compte) return;
  const s = ws;
  coupe();
  s?.close();
}

function relie() {
  if (!salon) return;
  clearTimeout(retente);
  const s = salon.compte ? salon.compte.ouvre() : new WebSocket(`${BASE_TELE.replace(/^http/, "ws")}/ws?role=manette&code=${salon.code}&cle=${salon.cle}`);
  s.onopen = () => {
    essais = 0;
    if (relaye()) return;
    installe();
    clearTimeout(absente);
    absente = setTimeout(() => coupe(), REPRISE_MS);
  };
  adopte(s);
}

function adopte(s: WebSocket) {
  ws = s;
  s.onmessage = (e) => e.data !== "pong" && recois(JSON.parse(e.data));
  s.onclose = (e) => {
    if (s !== ws) return;
    if (e.code === 4404 || e.code === 4411 || e.code === 4401) return coupe();
    if (e.code === 4410) return coupe(false); // un autre onglet a pris la main
    perdue();
    retente = setTimeout(relie, Math.min(15_000, 800 * 2 ** essais++));
  };
}

const perdue = () => {
  clearTimeout(doute);
  doute = setTimeout(() => pose({ prete: false }), DOUTE_MS);
};

let tics: ReturnType<typeof setInterval> | undefined;
function installe() {
  range();
  pose({ via: salon?.compte ? "compte" : "code", appareil: "", capacites: { vitesse: true, volume: true, apparence: true, position: true, decalage: true }, media: salon?.media ?? null, piste: salon?.piste ?? -1 });
  clearInterval(tics);
  let n = 0;
  tics = setInterval(() => {
    const e = lisEtat();
    if (e.lecture && !e.charge) pose({ temps: Math.min(e.duree || Infinity, base.temps + ((performance.now() - base.a) / 1000) * e.vitesse) });
    if (++n % 40 === 0 && ws?.readyState === 1) ws.send("ping");
  }, 1000);
  document.addEventListener("visibilitychange", reveil);
}
function reveil() {
  if (!document.hidden && salon && (!ws || ws.readyState > 1)) relie();
}

function coupe(oublie = true) {
  const { media, temps, via, agrandie: _a } = lisEtat();
  clearInterval(tics);
  clearTimeout(retente);
  clearTimeout(absente);
  clearTimeout(doute);
  document.removeEventListener("visibilitychange", reveil);
  envoi?.non(new Error("coupe"));
  envoi = null;
  ws = null;
  salon = null;
  if (oublie) range();
  if (via !== "code" && via !== "compte") return;
  pose({ ...VIDE, dispo: lisEtat().dispo, capacites: SANS_CAPACITES });
  suites.coupe(media, temps);
}

function recois(m: any) {
  if (m.type === "tele-partie") {
    pose({ lecture: false });
    perdue();
    clearTimeout(absente);
    absente = setTimeout(() => coupe(), salon?.compte ? SANS_NOUVELLES_MS / 6 : SANS_NOUVELLES_MS);
  } else if (m.type === "sait") {
    clearTimeout(absente);
    pose({ natif: !!m.natif });
    annonce?.();
    void donneCompteCode();
  }
  else if (m.type === "fin" || (m.type === "bonjour" && m.tele === false)) {
    const s = ws;
    coupe();
    s?.close();
  }
  else if (m.type === "compte-refuse") void (jetonRefuse() && donneCompteCode());
  else if (m.type === "libre") pose({ appareil: String(m.nom || "") });
  else if (m.type === "pilote") pose({ pilote: salon?.compte ? m.id === salon.compte.moi : !!m.toi });
  else if (m.type === "piste") pose({ piste: Number(m.piste) });
  else if (m.type === "segments") poseMorceaux(m);
  else if (m.type === "episode") {
    if (m.nom) pose({ appareil: String(m.nom) });
    /* La tele d'un autre appareil a un episode : la telecommande se montre, meme si la video n'est pas
       encore partie (onglet cache, chargement). Attendre son etat la laissait absente (27/12/2026, Luc). */
    if (salon?.compte && m.media?.url) {
      clearTimeout(absente);
      clearTimeout(doute);
      pose({ prete: true });
    }
    // Un envoi d'ici est en route : c'est son echo, ou l'episode d'avant.
    if (!envoi && !lisEtat().charge && m.media?.url && m.media.url !== lisEtat().media?.url) {
      base = { temps: Number(m.temps) || 0, a: performance.now() };
      pose({ media: m.media, piste: Number(m.piste), temps: base.temps, duree: 0, segments: [], lecture: false });
      if (salon) Object.assign(salon, { media: m.media, piste: Number(m.piste) });
      range();
      poseMorceaux({ episode: m.media.episode, server: m.media.server, segments: m.segments });
    }
  } else if (m.type === "mesure") pose({ mesure: { perte: Number(m.perte) || 0, origine: !!m.origine } });
  else if (m.type === "bloque") {
    // Elle a bien l'episode, et attend un clic : ce n'est pas une panne, inutile d'essayer un autre lecteur.
    envoi?.ok();
    envoi = null;
    pose({ prete: true, lecture: false });
    suites.bloque();
  }
  else if (m.type === "erreur") {
    const media = lisEtat().media;
    if (envoi) {
      envoi.non(new Error("refus"));
      envoi = null;
    } else if (media && media.url === m.url) suites.echec(media);
  } else if (m.type === "etat") {
    if (m.url && m.url !== lisEtat().media?.url) return; // l'episode d'avant, qui finit de s'arreter
    clearTimeout(absente);
    clearTimeout(doute);
    if (envoi) {
      if (!(m.duree > 0)) return;
      envoi.ok();
      envoi = null;
    }
    base = { temps: m.temps, a: performance.now() };
    pose({ prete: true, lecture: m.lecture, temps: m.temps, duree: m.duree || lisEtat().duree, volume: m.volume, muet: m.muet, vitesse: m.vitesse });
    const media = lisEtat().media;
    if (m.fini && media) suites.fini(media);
  }
}

export const parCode: Transport = {
  cible: "page",
  charge: (media, temps, piste) =>
    new Promise((ok, non) => {
      envoi?.non(new Error("remplace"));
      const moi = { ok, non };
      envoi = moi;
      setTimeout(() => {
        if (envoi !== moi) return;
        envoi = null;
        non(new Error("delai"));
      }, 25_000);
      dis({ type: "charge", media, temps, piste, reglages: pourLaTele() });
      if (salon) Object.assign(salon, { media, piste });
      range();
    }),
  bascule: () => dis({ type: "bascule" }),
  va: (temps) => {
    base = { temps, a: performance.now() };
    dis({ type: "va", temps });
  },
  volume: (v) => dis({ type: "volume", volume: v }),
  muet: () => dis({ type: "muet" }),
  vitesse: async (v) => dis({ type: "vitesse", vitesse: v }),
  sousTitres: async (piste) => {
    if (salon) salon.piste = piste;
    range();
    dis({ type: "sous-titres", piste, reglages: pourLaTele() });
  },
  message: (m) => dis(m),
  arrete: () => {
    dis({ type: "quitte" });
    coupe();
  },
};
