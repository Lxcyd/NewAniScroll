import { getLang } from "@/lib/i18n/languagePref";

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

type Memoire = { uid: string; id: string; adresse: string; vu: number };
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
  const ua = navigator.userAgent;
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const ios = ipad || /iPhone|iPod/.test(ua);
  const android = /Android/.test(ua);
  const app = matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
  const nav = /Edg/.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox/.test(ua) ? "Firefox" : /Chrome/.test(ua) ? "Chrome" : "Safari";
  const systeme = /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "Chromebook" : "Linux";
  const ou = ios ? (ipad ? "iPad" : "iPhone") : android ? "Android" : systeme;
  return { sorte: ios ? "ios" : android ? "android" : "pc", app, nom: ios ? ou : `${ou}, ${app ? "application" : nav}` };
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
  ecris({ uid, id: r.id, adresse: sub.endpoint, vu: Date.now() });
  return r.appareils;
}

const DEMANDEE = "aniscroll:ici:demandee";
const demandees = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(DEMANDEE) || "[]");
  } catch {
    return ["*"]; // stockage refuse : on redemanderait a chaque page
  }
};
/**
 * Chrome et Edge sur PC ouvrent leur question sans qu'on ait clique ; Firefox et Safari exigent
 * un geste. UNE FOIS PAR COMPTE : apres quelques questions ignorees, Chrome la bloque seul.
 */
export const demandeSeule = (uid: string): boolean => {
  if (cetAppareil().sorte !== "pc" || !("Notification" in window) || Notification.permission !== "default") return false;
  const marques: { brand: string }[] = (navigator as any).userAgentData?.brands ?? [];
  const l = demandees();
  return marques.some((b) => b.brand === "Chromium") && !l.includes(uid) && !l.includes("*");
};
export const retiensDemande = (uid: string) => {
  try {
    localStorage.setItem(DEMANDEE, JSON.stringify([...demandees(), uid].slice(-20)));
  } catch {}
};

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
  await reprends();
  const m = lis();
  if (!m || m.uid !== uid || !VAPID || !("PushManager" in window) || Notification.permission !== "granted") return;
  const sub = await (await pret()).pushManager.getSubscription();
  if (sub && sub.endpoint === m.adresse && memeCle(sub) && Date.now() - m.vu < JOUR) return;
  await inscrit(uid, true);
}

/** Deconnecte pour de bon ? Une panne de reseau se presente pareil : on redemande. */
export async function siDeconnecte(): Promise<void> {
  await reprends();
  if (!lis()) return;
  const r = await fetch("/api/auth/session").catch(() => null);
  if (!r?.ok) return;
  const s = await r.json().catch(() => null);
  if (s && !s.user) await eteint(false);
}
