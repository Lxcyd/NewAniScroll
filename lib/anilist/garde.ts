/**
 * LA GARDE DES APPELS A ANILIST DEPUIS LE NAVIGATEUR (01/01/2027, Luc : « on arrive aux limites »).
 *
 * AniList laisse 30 demandes par minute a chaque visiteur. Mesure ce jour-la : pendant un blocage (429), chaque fiche
 * ouverte redemandait toute la liste et tous les favoris, ce qui prolongeait le blocage. Une seule regle, posee sur
 * `fetch` comme writeGuard.ts, donc vraie pour tous les appels presents et a venir :
 *
 *  1. AniList dit stop, ou ne repond plus : PAUSE, partagee entre les onglets. Une lecture recoit tout de suite un 429
 *     sans toucher au reseau ; chaque appelant a deja son secours (derniere copie, ou notre base par /api).
 *  2. La meme lecture deja en route : une seule demande, la reponse est partagee.
 *  3. Une lecture sans compte deja faite : la reponse est reprise pendant 10 minutes.
 *  4. Une page quittee n'annule plus la demande : elle est deja comptee, autant garder la reponse.
 *
 * Les ecritures (mutations) passent toujours : c'est un geste du visiteur, et sa file d'envoi sait attendre.
 */
import { timeoutSignal } from "@/lib/net/timeoutSignal";

const HOTE = "graphql.anilist.co";
const CLE = "aniscroll.anilistPause";
/** Sans duree donnee par AniList : sa fenetre est d'une minute. */
const STOP_MS = 60_000;
/** Plus de reponse du tout (panne, bloqueur) : on reessaie plus vite. */
const MUET_MS = 30_000;
const COPIE_MS = 10 * 60_000;
const COPIES = 60;

type Recu = { texte: string; statut: number };
const enRoute = new Map<string, Promise<Recu>>();
const copies = new Map<string, Recu & { at: number }>();
let muets = 0;
let pause = 0;

/** Jusqu'a quand ne rien demander (0 : rien ne l'empeche). */
export function pauseAnilist(): number {
  try {
    pause = Math.max(pause, Number(localStorage.getItem(CLE)) || 0);
  } catch {}
  // Une horloge reculee ne doit pas couper AniList pour des heures.
  return pause > Date.now() && pause < Date.now() + 10 * 60_000 ? pause : 0;
}
function arrete(ms: number): void {
  pause = Date.now() + ms;
  try {
    localStorage.setItem(CLE, String(pause));
  } catch {}
}

const reponse = ({ texte, statut }: Recu) => new Response(texte, { status: statut, headers: { "Content-Type": "application/json" } });
const STOP: Recu = { texte: JSON.stringify({ data: null, errors: [{ message: "Too Many Requests.", status: 429 }] }), statut: 429 };

/** L'appelant peut cesser d'attendre ; la demande, elle, va au bout. */
function patiente<T>(p: Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (!signal) return p;
  return new Promise((ok, non) => {
    const fin = () => non(signal.reason ?? new DOMException("Aborted", "AbortError"));
    if (signal.aborted) return fin();
    signal.addEventListener("abort", fin, { once: true });
    p.then(ok, non).finally(() => signal.removeEventListener("abort", fin));
  });
}

export function poseGardeAnilist(): void {
  if (typeof window === "undefined") return;
  const w = window as Window & { __gardeAnilist?: boolean };
  if (w.__gardeAnilist) return;
  w.__gardeAnilist = true;
  const reseau = window.fetch.bind(window);

  const demande = async (url: string, init: RequestInit): Promise<Recu> => {
    try {
      const r = await reseau(url, { ...init, signal: timeoutSignal(20_000) });
      const recu = { texte: await r.text(), statut: r.status };
      muets = 0;
      if (r.status === 429) arrete(Math.min(5 * 60_000, (Number(r.headers.get("retry-after")) || 0) * 1000 || STOP_MS));
      else if (r.status === 403 || r.status >= 500) arrete(MUET_MS);
      return recu;
    } catch (e) {
      // Un seul echec peut etre un trou du reseau ; deux de suite, AniList ne repond pas.
      if (navigator.onLine !== false && ++muets >= 2) arrete(MUET_MS);
      throw e;
    }
  };

  window.fetch = ((entree: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof entree === "string" ? entree : entree instanceof URL ? entree.href : "";
    const corps = init?.body;
    if (!url.includes(HOTE) || typeof corps !== "string") return reseau(entree as RequestInfo, init);
    // Meme lecture du JSON que writeGuard.ts : les retours a la ligne y sont des `\n` litteraux.
    if (/"query"\s*:\s*"(?:\\[nrt]|\s)*mutation\b/.test(corps)) {
      enRoute.clear(); // une liste demandee avant l'ecriture ne vaut plus pour qui la demande apres
      return reseau(entree as RequestInfo, init);
    }
    const jeton = new Headers(init?.headers).get("authorization") ?? "";
    const cle = jeton + corps;
    const copie = copies.get(cle);
    if (copie && Date.now() - copie.at < COPIE_MS) return Promise.resolve(reponse(copie));
    let p = enRoute.get(cle);
    if (!p) {
      if (pauseAnilist()) return Promise.resolve(reponse(STOP));
      p = demande(url, init!);
      enRoute.set(cle, p);
      p.then(
        (r) => {
          if (jeton || r.statut !== 200 || r.texte.includes('"errors"')) return;
          if (copies.size >= COPIES) copies.delete(copies.keys().next().value!);
          copies.set(cle, { ...r, at: Date.now() });
        },
        () => {},
      ).finally(() => enRoute.get(cle) === p && enRoute.delete(cle));
    }
    return patiente(p, init?.signal).then(reponse);
  }) as typeof window.fetch;
}
