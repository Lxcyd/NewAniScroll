/**
 * Le côté navigateur des amis (API : pages/api/v2/account/friends.ts).
 * Un seul endroit pour les appels, partagé par le bouton du profil, l'onglet
 * Amis et le widget « Affinité de goûts ».
 */

import { currentSession } from "@/lib/auth/clientSession";
import { rafraichis } from "@/lib/notifications/boite";
import type { AvatarCrop } from "@/lib/profile/dressing";

export type FriendState = "out" | "in" | "friend" | "blocked";
export type FriendAction = "request" | "accept" | "remove" | "block" | "unblock";
export type FriendCard = {
  tag: string;
  name: string;
  avatar: string | null;
  /** Le cadre et le cadrage choisis au studio, absents d'un profil qu'on ne peut pas ouvrir. */
  frame?: string | null;
  crop?: AvatarCrop | null;
  href: string;
  since: number;
};
export type Taste = Record<string, number>;

const API = "/api/v2/account/friends";

/* Une action ailleurs sur la page (le bouton du profil, l'onglet) prévient
   les autres, qui relisent. */
export const FRIENDS_EVENT = "aniscroll:friends";
const changed = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(FRIENDS_EVENT));
};

async function get<T>(qs: string): Promise<T | null> {
  try {
    const r = await fetch(`${API}${qs}`, { credentials: "same-origin" });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

/* L'onglet Amis se relit toutes les 20 s, la cloche non : une demande y apparaissait sans sonner
   (30/12/2026, Luc). Les demandes recues ont change : la cloche se relit aussitot. */
let demandesVues = "";
export async function myFriends() {
  const r = await get<{ friends: FriendCard[]; incoming: FriendCard[]; outgoing: FriendCard[]; blocked?: FriendCard[] }>("");
  if (r) {
    const la = r.incoming.map((x) => `${x.tag}:${x.since}`).sort().join();
    if (la !== demandesVues) {
      demandesVues = la;
      rafraichis(0);
    }
  }
  return r;
}

export async function friendsOf(tag: string) {
  return (await get<{ friends: FriendCard[] }>(`?of=${encodeURIComponent(tag)}`))?.friends ?? [];
}

export async function stateWith(tag: string): Promise<FriendState | "none" | "self" | "guest" | null> {
  return (await get<{ state: FriendState | "none" | "self" | "guest" }>(`?with=${encodeURIComponent(tag)}`))?.state ?? null;
}

export async function searchPeople(q: string) {
  return (await get<{ users: (FriendCard & { state: FriendState | "none" })[] }>(`?q=${encodeURIComponent(q)}`))?.users ?? [];
}

export type FriendTaste = FriendCard & { taste: Taste; fav?: string[] };

/* LE WIDGET « AFFINITÉ » S'AFFICHE TOUT DE SUITE (04/11/2026, Luc : « plutôt
   long ») : la dernière réponse est gardée sur l'appareil, PAR COMPTE (le tag
   du propriétaire), et sert pendant que la requête la rafraîchit. Une seule
   requête à la fois pour le widget, son crayon et l'onglet Amis. */
const TASTES_KEY = "aniscroll:friendTastes:";
let inflight: Promise<FriendTaste[] | null> | null = null;

export function cachedFriendTastes(owner: string | undefined): FriendTaste[] | null {
  if (!owner || typeof window === "undefined") return null;
  try {
    const v = JSON.parse(localStorage.getItem(TASTES_KEY + owner) || "null");
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

export function friendTastes(owner?: string): Promise<FriendTaste[] | null> {
  if (!inflight) {
    // Le profil d'un invite a le meme widget : sans compte, la reponse est toujours un refus.
    inflight = currentSession()
      .then((s) => (s?.user ? get<{ friends: FriendTaste[] }>("?tastes=1") : null))
      .then((r) => {
        const f = r?.friends ?? null;
        if (f && owner) {
          try {
            localStorage.setItem(TASTES_KEY + owner, JSON.stringify(f));
          } catch {
            /* trop gros ou stockage bloqué : pas de cache, rien d'autre */
          }
        }
        return f;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** « Tes amis regardent » : le dernier episode de chacun et ce qu'ils aiment, garde cinq minutes dans la page. */
export type Ami = Omit<FriendCard, "since">;
type Fiche = { id: number; title: { romaji?: string | null; english?: string | null }; cover: string | null; large: string | null; /** L'episode regarde, ou le fond de l'anime. */ image?: string | null };
export type AmiRegarde = Ami & Fiche & { ep: number; at: number; direct: boolean };
export type AmiAime = Fiche & { par: (Ami & { note: number; favori: boolean })[] };
export type VuParAmis = { amis: AmiRegarde[]; aimes: AmiAime[] };
let regardent: { qui: string; le: number; v: VuParAmis } | null = null;
export const regardentConnus = (qui: string) => (regardent?.qui === qui ? regardent.v : null);
export async function amisRegardent(qui: string): Promise<VuParAmis | null> {
  if (regardent?.qui === qui && Date.now() - regardent.le < 5 * 60_000) return regardent.v;
  const r = await get<Partial<VuParAmis>>("?watching=1");
  if (!r?.amis) return null;
  regardent = { qui, le: Date.now(), v: { amis: r.amis, aimes: r.aimes ?? [] } };
  return regardent.v;
}

/** Ou en est chaque ami, anime par anime. Une demande toutes les cinq minutes, d'une fiche a l'autre et apres un rechargement. */
export type AmiVu = Ami & { vus: [id: number, ep: number, at: number, fini: 0 | 1][] };
const VUS_KEY = "aniscroll:amisVus";
let vusEnCours: { qui: string; p: Promise<AmiVu[] | null> } | null = null;
export function amisOntVu(qui: string): Promise<AmiVu[] | null> {
  try {
    const g = JSON.parse(sessionStorage.getItem(VUS_KEY) || "null");
    if (g?.qui === qui && Date.now() - g.le < 5 * 60_000) return Promise.resolve(g.amis);
  } catch {}
  if (vusEnCours?.qui === qui) return vusEnCours.p;
  const p = get<{ amis: AmiVu[] }>("?seen=1").then((r) => {
    vusEnCours = null;
    try {
      if (r?.amis) sessionStorage.setItem(VUS_KEY, JSON.stringify({ qui, le: Date.now(), amis: r.amis }));
    } catch {}
    return r?.amis ?? null;
  });
  vusEnCours = { qui, p };
  return p;
}

/* Un refus du serveur (trop de demandes, plafond atteint) est annoncé à la
   page : FriendErrorToast l'affiche, quel que soit le bouton qui l'a causé. */
export const FRIENDS_ERROR_EVENT = "aniscroll:friends-error";
export type FriendError = "throttled" | "full" | "failed";
const failed = (why: FriendError) => {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(FRIENDS_ERROR_EVENT, { detail: why }));
};

export async function friendAction(tag: string, action: FriendAction): Promise<FriendState | "none" | null> {
  try {
    const r = await fetch(API, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tag, action }),
    });
    if (!r.ok) {
      failed(r.status === 429 ? "throttled" : r.status === 409 ? "full" : "failed");
      changed(); // l'état affiché peut être périmé : on relit
      return null;
    }
    const j = await r.json();
    changed();
    return j.state ?? null;
  } catch {
    failed("failed");
    return null;
  }
}

/**
 * PAS BESOIN DE RECHARGER (03/11/2026, Luc) : `load` est rejoué au retour sur
 * l'onglet du navigateur, à chaque action ailleurs sur la page
 * (FRIENDS_EVENT), et toutes les `everyMs` tant que la page est VISIBLE.
 * Caché, rien ne part : chaque appel est une invocation Vercel et une lecture
 * Turso, et un onglet oublié ne doit rien coûter.
 *
 * Revenir sur l'onglet émet `visibilitychange` ET `focus` : le second des deux,
 * dans la même seconde, ne relit pas.
 */
export function watchFriends(load: () => void, everyMs = 20_000): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  const start = () => {
    clearInterval(timer);
    if (everyMs > 0 && document.visibilityState === "visible") timer = setInterval(load, everyMs);
  };
  let revenu = -Infinity;
  const auRetour = () => {
    if (performance.now() - revenu < 1000) return;
    revenu = performance.now();
    load();
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") auRetour();
    start();
  };
  load();
  start();
  window.addEventListener(FRIENDS_EVENT, load);
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", auRetour);
  return () => {
    clearInterval(timer);
    window.removeEventListener(FRIENDS_EVENT, load);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", auRetour);
  };
}

/* ── Mes goûts, rangés sur le compte ──
   Envoyés quand on ouvre son propre profil, et seulement s'ils ont changé
   depuis le dernier envoi depuis cet appareil (empreinte en localStorage). */
const SENT_KEY = "aniscroll:tasteSent";
function print(t: Taste, fav: string[]): string {
  let h = 0;
  const s = JSON.stringify([Object.keys(t).sort().map((k) => [k, t[k]]), fav]);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return `${s.length}:${h}`;
}
export function sendMyTaste(taste: Taste, fav: string[] = []) {
  if (!Object.keys(taste).length) return;
  const fp = print(taste, fav);
  try {
    if (localStorage.getItem(SENT_KEY) === fp) return;
  } catch {
    /* sans stockage : on envoie, le serveur ne réécrit pas un contenu identique */
  }
  void fetch(API, {
    method: "PUT",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ taste, fav }),
  })
    .then((r) => {
      try {
        if (r.ok) localStorage.setItem(SENT_KEY, fp);
      } catch {
        /* stockage bloqué */
      }
    })
    .catch(() => {});
}
