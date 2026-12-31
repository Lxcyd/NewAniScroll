import { currentSession } from "@/lib/auth/clientSession";
import { getLang } from "@/lib/i18n/languagePref";
import { lisAppareil } from "@/lib/ui/nomAppareil";
import { APPLE_DEPUIS } from "./types";

/**
 * L'ABONNEMENT DE CET APPAREIL, cote navigateur (docs/NOTIFICATIONS.md).
 *
 * `aniscroll:ici:push` retient pour QUEL compte l'appareil a ete allume : a la deconnexion on
 * coupe, et a la reconnexion du meme compte on rallume sans rien redemander. Un autre compte
 * sur le meme appareil repart de zero. `ici:` = jamais recopie par la synchro du compte.
 */
const CLE = "aniscroll:ici:push";
/** Jusqu'au 24/12/2026 : recopie d'un appareil a l'autre avec les reglages. */
const VIEILLE = "aniscroll:push";
const VAPID = process.env.NEXT_PUBLIC_VAPID_KEY || "";
export const PUSH_EVENT = "aniscroll:push:change";

const PROPOSE = "aniscroll:push:propose";
/** Ouvre la fenetre « activer les notifications » (components/notifications/PropositionPush). */
export const proposePush = () => window.dispatchEvent(new Event(PROPOSE));
export const PROPOSE_EVENT = PROPOSE;
/** « Activer » touche sans compte : la fenetre reprend des la connexion. */
export const VEUT = "aniscroll:ici:veut";

/** `sid` : la connexion a laquelle le serveur a relie cet appareil, pour les couper ensemble. */
type Memoire = { uid: string; id: string; adresse: string; vu: number; sid?: string };
const sidIci = async (): Promise<string | undefined> => (await currentSession())?.user?.sid;
export type AppareilVu = { id: string; nom: string; sorte: "ios" | "android" | "pc"; actif: boolean; creeLe: number; vuLe: number };

const lis = (): Memoire | null => {
  try {
    return JSON.parse(localStorage.getItem(CLE) || "null");
  } catch {
    return null;
  }
};
const ecris = (m: Memoire | null) => {
  try {
    if (m) localStorage.setItem(CLE, JSON.stringify(m));
    else localStorage.removeItem(CLE);
  } catch {}
  window.dispatchEvent(new Event(PUSH_EVENT));
};

let reprise: Promise<void> | null = null;
/** Reprend l'ancienne memoire, si l'abonnement est bien celui de CET appareil. */
export const reprends = () =>
  (reprise ??= (async () => {
    const v = localStorage.getItem(VIEILLE);
    if (!v) return;
    localStorage.removeItem(VIEILLE);
    const m = JSON.parse(v) as Memoire | null;
    const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
    // Venue d'un autre appareil : son identifiant n'est pas le notre, `verifie` en refera un.
    if (sub && m?.uid && !lis()) ecris(sub.endpoint === m.adresse ? m : { uid: m.uid, id: "", adresse: "", vu: 0 });
  })().catch(() => {}));

export type Appareil = { sorte: "ios" | "android" | "pc"; nom: string; app: boolean };

/** iPadOS se presente comme un Mac : l'ecran tactile le trahit. */
export function cetAppareil(): Appareil {
  const app = matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
  return { app, ...lisAppareil(navigator.userAgent, navigator.maxTouchPoints > 1, app) };
}

export type EtatPush =
  /** iPhone dans Safari : Apple n'autorise que l'app de l'ecran d'accueil. */
  | "a-installer"
  | "impossible"
  | "refuse"
  | "eteint"
  | "allume";

export function etatPush(uid?: string | null): EtatPush {
  const la = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!la) return cetAppareil().sorte === "ios" && !cetAppareil().app ? "a-installer" : "impossible";
  if (!VAPID) return "impossible";
  if (Notification.permission === "denied") return "refuse";
  const m = lis();
  return Notification.permission === "granted" && m && (!uid || m.uid === uid) ? "allume" : "eteint";
}

export const idIci = () => lis()?.id || null;

const octets = (b64: string) => {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(b64.length / 4) * 4, "="));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};
const memeCle = (s: PushSubscription) => {
  const k = s.options?.applicationServerKey;
  if (!k) return true;
  const a = new Uint8Array(k);
  const b = octets(VAPID);
  return a.length === b.length && a.every((x, i) => x === b[i]);
};

/** `ready` n'aboutit jamais sans service worker (developpement, navigation privee). */
const pret = () =>
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, non) => setTimeout(() => non(new Error("sw")), 10_000)),
  ]);

export async function appel(corps?: Record<string, unknown>): Promise<any> {
  const r = await fetch("/api/v2/account/push", corps ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) } : undefined);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d?.error || String(r.status));
  return d;
}

async function inscrit(uid: string, auto: boolean): Promise<AppareilVu[] | null> {
  const reg = await pret();
  let sub = await reg.pushManager.getSubscription();
  if (sub && !memeCle(sub)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets(VAPID) });
  const a = cetAppareil();
  const r = await appel({
    action: "abonne",
    auto,
    ancien: lis()?.id || undefined,
    sub: sub.toJSON(),
    nom: a.nom,
    sorte: a.sorte,
    langue: getLang(),
    fuseau: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  if (r.retire) {
    // Retire depuis un autre appareil : on obeit au lieu de se reinscrire.
    await sub.unsubscribe();
    ecris(null);
    return null;
  }
  ecris({ uid, id: r.id, adresse: sub.endpoint, vu: Date.now(), sid: await sidIci() });
  return r.appareils;
}

/** A appeler DANS l'appui : Safari refuse la demande d'autorisation hors d'un geste. */
export async function allume(uid: string): Promise<AppareilVu[] | null> {
  const p = await Notification.requestPermission();
  if (p !== "granted") {
    window.dispatchEvent(new Event(PUSH_EVENT));
    throw new Error(p === "denied" ? "refuse" : "ignore");
  }
  return inscrit(uid, false);
}

/** Previent des que l'autorisation est donnee, d'ou qu'elle vienne : la question du navigateur,
    ou ses reglages pendant que la page est ouverte. */
export function guetteAutorisation(f: () => void): () => void {
  let la = true;
  let etat: PermissionStatus | null = null;
  const lis = () => {
    if (!la || Notification.permission !== "granted") return;
    fin();
    f();
  };
  const fin = () => {
    la = false;
    etat?.removeEventListener("change", lis);
    document.removeEventListener("visibilitychange", lis);
    window.removeEventListener("focus", lis);
  };
  navigator.permissions
    ?.query({ name: "notifications" })
    .then((e) => {
      if (!la) return;
      etat = e;
      e.addEventListener("change", lis);
    })
    .catch(() => {});
  document.addEventListener("visibilitychange", lis);
  window.addEventListener("focus", lis);
  return fin;
}

/** Coupe cet appareil. L'adresse d'envoi meurt chez Apple ou Google, meme sans reseau ici. */
export async function eteint(oublie = true): Promise<void> {
  const reg = await navigator.serviceWorker?.getRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  await sub?.unsubscribe();
  if (oublie) ecris(null);
}

const JOUR = 86_400_000;

/** A chaque ouverture : iOS peut perdre un abonnement sans prevenir, on le refait. */
export async function verifie(uid: string): Promise<void> {
  sessionStorage.removeItem(COUPE);
  await reprends();
  const m = lis();
  if (!m || m.uid !== uid || !VAPID || !("PushManager" in window) || Notification.permission !== "granted") return;
  const sub = await (await pret()).pushManager.getSubscription();
  if (sub && sub.endpoint === m.adresse && memeCle(sub) && m.sid === (await sidIci()) && Date.now() - m.vu < JOUR && (m.vu >= APPLE_DEPUIS || cetAppareil().sorte !== "ios")) return;
  await inscrit(uid, true);
}

/** Deja coupe depuis que ce navigateur est ouvert : rien a redemander a chaque page. */
const COUPE = "aniscroll:pushCoupe";

/** Deconnecte pour de bon ? Une panne de reseau se presente pareil : on redemande. */
export async function siDeconnecte(): Promise<void> {
  await reprends();
  if (!lis() || sessionStorage.getItem(COUPE)) return;
  const r = await fetch("/api/auth/session").catch(() => null);
  if (!r?.ok) return;
  const s = await r.json().catch(() => null);
  if (!s || s.user) return;
  await eteint(false);
  sessionStorage.setItem(COUPE, "1");
}
