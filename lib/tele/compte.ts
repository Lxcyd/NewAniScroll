import { BASE_TELE } from "./adresse";
import { getLang } from "@/lib/i18n/languagePref";
import { notify } from "@/lib/notifications/noticeStore";
import { idIci } from "@/lib/notifications/push";
import { getNotifPrefs } from "@/lib/prefs/notifPrefs";
import { diffusionAttendue, ecoute, lisEtat, pose } from "./etat";
import type { Jetons } from "./jeton";

/**
 * LA TELECOMMANDE DU COMPTE (Luc, 26/12/2026) : la tele lancee par un ordinateur ou un Android se
 * commande depuis tout appareil connecte au meme compte, iPhone compris. Ce fichier est charge
 * sur chaque page : il garde une ligne vers la piece du compte, ou la tele s'annonce. Le reste
 * (code.ts, seance.ts) n'arrive qu'a ce moment.
 */
/** `2` : l'ancienne note pouvait retenir six heures un simple refus passager (27/12/2026). */
const GARDE = "aniscroll.tele.compte2";
/** Le site n'a pas de cle : la fonction n'existe pas ici. Tout autre refus est passager. */
const RIEN_MS = 6 * 3600_000;
const REFUS_MS = 60_000;
const REFRAIS_MS = 2 * 3600_000;
const ESSAI_MS = 5000;
/** Page rechargee sur l'ordinateur qui diffuse : Google reprend sa seance d'abord. */
const GOOGLE_MS = 10_000;

type Garde = { uid: string; rien?: number } & Partial<Jetons>;
let uid: string | null | undefined;
let essaye = 0;
let enCours: Promise<Garde | null> | null = null;
const moi = Array.from(crypto.getRandomValues(new Uint8Array(12)), (o) => o.toString(16).padStart(2, "0")).join("");

function lis(): Garde | null {
  try {
    const g = JSON.parse(localStorage.getItem(GARDE) || "null") as Garde | null;
    return g?.uid === uid ? g : null;
  } catch {
    return null;
  }
}
function range(g: Garde | null) {
  try {
    if (g) localStorage.setItem(GARDE, JSON.stringify(g));
    else localStorage.removeItem(GARDE);
  } catch {
    /* stockage refuse : un appel par page */
  }
}

/** Les jetons de ce compte, gardes un jour sur l'appareil : chaque demande est facturee par Vercel. */
async function jetons(): Promise<Garde | null> {
  const la = lis();
  if (la?.finit && la.finit - Date.now() > REFRAIS_MS) return la;
  if (la?.rien && la.rien > Date.now()) return null;
  if (!uid) return null;
  const pour = uid;
  return (enCours ??= fetch("/api/v2/tele-jeton")
    .then(async (r): Promise<Garde> => (r.ok ? { uid: pour, ...((await r.json()) as Jetons) } : { uid: pour, rien: Date.now() + (r.status === 404 ? RIEN_MS : REFUS_MS) }))
    .then((g) => {
      if (uid !== pour) return null;
      range(g);
      return g.rien ? null : g;
    })
    .catch(() => null)
    .finally(() => {
      enCours = null;
    }));
}

let renouvele = 0;
/** Le relais a refuse le jeton (fini, cle changee) : le suivant sera neuf. Une fois par minute au plus. */
export function jetonRefuse(): boolean {
  if (Date.now() - renouvele < REFUS_MS) return false;
  renouvele = Date.now();
  range(null);
  return true;
}

/** Pour la tele que cet appareil vient de lancer ; vide = sans compte, elle quitte la piece. */
export const jetonTele = async (): Promise<string> => (await jetons())?.tele ?? "";

const ouvre = (jeton: string) => new WebSocket(`${BASE_TELE.replace(/^http/, "ws")}/compte?moi=${moi}`, ["aniscroll", jeton]);

/** La ligne ouverte vers la piece du compte, tant qu'aucune tele n'y est. Elle dort : elle ne coute rien. */
let ligne: WebSocket | null = null;
let cacheeA = 0;
const raccroche = () => {
  const s = ligne;
  ligne = null;
  s?.close();
};

/** Attend une tele de ce compte ; des qu'elle est la, la telecommande arrive. */
export async function tente(): Promise<void> {
  if (document.hidden) return void (cacheeA ||= Date.now());
  // Un telephone sorti de veille croit parfois sa ligne encore ouverte.
  if (cacheeA && Date.now() - cacheeA > 20_000) raccroche();
  cacheeA = 0;
  if (!uid || ligne || lisEtat().via || Date.now() - essaye < ESSAI_MS) return;
  essaye = Date.now();
  if (diffusionAttendue()) await new Promise((r) => setTimeout(r, GOOGLE_MS));
  const pour = uid;
  const g = await jetons();
  if (!g && uid === pour) {
    pose({ ligneCompte: "refus" });
    if (!lis()?.rien || lis()!.rien! - Date.now() <= REFUS_MS) setTimeout(() => void tente(), REFUS_MS + 1000);
  }
  if (!g?.manette || ligne || lisEtat().via || uid !== pour) return;
  const jeton = g.manette;
  const s = (ligne = ouvre(jeton));
  const avance: MessageEvent[] = [];
  s.onclose = (e) => {
    if (ligne !== s) return;
    ligne = null;
    if (e.code === 4401 && jetonRefuse()) {
      essaye = 0;
      return void tente();
    }
    pose({ ligneCompte: e.code === 4401 ? "refus" : "panne" });
    setTimeout(() => void tente(), 60_000);
  };
  s.onmessage = async (e) => {
    if (e.data === "pong") return;
    const m = JSON.parse(e.data);
    pose({ ligneCompte: "attente" });
    if (!avance.length && !(m.type === "tele-la" || (m.type === "bonjour" && m.tele))) return;
    avance.push(e);
    if (avance.length > 1) return;
    const { adopteCompte } = await import("./seance");
    if (ligne !== s) return;
    ligne = null;
    if (s.readyState !== 1 || uid !== pour || !adopteCompte(s, moi, () => ouvre(jeton))) return s.close();
    avance.forEach((x) => s.onmessage?.(x));
  };
}
/* Cet appareil lance lui-meme une tele : il raccroche. Elle s'arrete : il attend la suivante. */
let via = lisEtat().via;
ecoute(() => {
  const v = lisEtat().via;
  if (v === via) return;
  via = v;
  if (v) raccroche();
  else setTimeout(() => void tente(), ESSAI_MS);
});

/** La session du site, donnee par TeleGate : `null` = personne. */
export function poseCompte(qui: string | null): void {
  if (qui === uid) return;
  const avant = uid;
  uid = qui;
  essaye = 0;
  raccroche();
  if (!qui) range(null);
  pose({ ligneCompte: qui ? null : "sans" });
  // Deconnecte, ou autre compte : cet appareil lache la tele de l'ancien.
  // Et la tele lancee d'ici avant que la session soit connue entre dans la piece.
  if (avant || lisEtat().via) void import("./seance").then((m) => m.changeCompte());
  void tente();
}

/* ── La notification « AniScroll joue sur la tele » (docs/NOTIFICATIONS.md) ── */

/** La tele joue, lancee d'ici : les autres appareils du compte sont prevenus. Une fois par diffusion. */
export function previens(): void {
  const { media, appareil } = lisEtat();
  if (!process.env.NEXT_PUBLIC_CAST_APP_ID || !uid || !media || !getNotifPrefs().tele) return;
  void fetch("/api/v2/tele-jeton", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tele: appareil, titre: media.titre, episode: media.episode, sauf: idIci() }),
  }).catch(() => {});
}

const OUVRE_MS = 8000;
/** L'alerte touchee : la telecommande en grand, des que la tele repond. */
export function ouvreTele(): void {
  const la = () => {
    const e = lisEtat();
    if (!e.via || !e.prete) return false;
    pose({ agrandie: true });
    return true;
  };
  if (la()) return;
  const stop = ecoute(() => {
    if (!la()) return;
    clearTimeout(trop);
    stop();
  });
  const trop = setTimeout(() => {
    stop();
    const fr = getLang() === "fr";
    if (lisEtat().via) notify(fr ? "La télé est allumée, mais aucun épisode n'est lancé." : "The TV is on, but no episode is playing.", { id: "tele" });
    else notify(fr ? "Aucune télé ne joue en ce moment." : "No TV is playing right now.", { id: "tele" });
  }, OUVRE_MS);
  essaye = 0;
  void tente();
}
