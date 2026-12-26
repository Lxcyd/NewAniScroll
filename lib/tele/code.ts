import { lisEtat, pose, SANS_CAPACITES, VIDE, type Media } from "./etat";
import { pourLaTele } from "./reglages";
import { suites, type Transport } from "./transport";
import { BASE_TELE } from "./adresse";

/**
 * TOUTE AUTRE TELE : elle ouvre tv.aniscroll.com, affiche un code, et le Worker relaie nos
 * messages (worker-tele/). La tele ne donne son heure qu'aux changements et toutes les 15 s ;
 * entre deux, on la prolonge ici.
 */
const GARDE = "aniscroll.tele.code";
const SANS_NOUVELLES_MS = 60_000;
/** Une courte coupure de Wi-Fi ne fait pas clignoter la telecommande. */
const DOUTE_MS = 5000;
/** Page rechargee : la tele repond aussitot, ou elle est eteinte. */
const REPRISE_MS = 20_000;

type Salon = { code: string; cle: string; media?: Media | null; piste?: number };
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

function relie() {
  if (!salon) return;
  clearTimeout(retente);
  const s = new WebSocket(`${BASE_TELE.replace(/^http/, "ws")}/ws?role=manette&code=${salon.code}&cle=${salon.cle}`);
  s.onopen = () => {
    essais = 0;
    if (lisEtat().via === "code") return;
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
    if (e.code === 4404 || e.code === 4411) return coupe();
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
  pose({ via: "code", appareil: "", capacites: { vitesse: true, volume: true, apparence: true, position: true, decalage: true }, media: salon?.media ?? null, piste: salon?.piste ?? -1 });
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
  if (via !== "code") return;
  pose({ ...VIDE, dispo: lisEtat().dispo, capacites: SANS_CAPACITES });
  suites.coupe(media, temps);
}

function recois(m: any) {
  if (m.type === "tele-partie") {
    pose({ lecture: false });
    perdue();
    clearTimeout(absente);
    absente = setTimeout(() => coupe(), SANS_NOUVELLES_MS);
  } else if (m.type === "sait") {
    clearTimeout(absente);
    pose({ natif: !!m.natif });
    annonce?.();
  }
  else if (m.type === "mesure") pose({ mesure: { perte: Number(m.perte) || 0, origine: !!m.origine } });
  else if (m.type === "erreur") {
    const media = lisEtat().media;
    if (envoi) {
      envoi.non(new Error("refus"));
      envoi = null;
    } else if (media && media.url === m.url) suites.echec(media);
  } else if (m.type === "etat") {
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
  sousTitres: async (piste, exemple) => {
    if (salon) salon.piste = piste;
    range();
    dis({ type: "sous-titres", piste, exemple, reglages: pourLaTele() });
  },
  message: (m) => dis(m),
  arrete: () => {
    dis({ type: "quitte" });
    coupe();
  },
};
