/**
 * LES GOUTS DE CELUI QUI REGARDE, pour « Pour toi » dans une playlist (Luc, 01/01/2027). Meme moteur que le panneau « Pour toi »
 * de Decouvrir (lib/recommend/engine.ts), mais dans le navigateur : rien pour Vercel. Une demande a AniList par jour, gardee
 * sur l'appareil ; la liste vient de sa copie (compte AniList) ou de celle du site (invite).
 */
import { ANILIST_ENDPOINT } from "@/lib/anilist/endpoint";
import { getUserList } from "@/lib/anilist/userListCache";
import { timeoutSignal } from "@/lib/net/timeoutSignal";
import { getLocalList } from "@/lib/list/localList";
import { buildProfile, scoreCandidate } from "@/lib/recommend/engine";
import type { AnimeMeta, ListEntry, TasteProfile } from "@/lib/recommend/types";

export type Gouts = { profil: TasteProfile; vus: Set<number> };
type Compte = { name?: string | null; token?: string | null } | null | undefined;

export async function anilist(query: string): Promise<any> {
  const r = await fetch(ANILIST_ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query }), signal: timeoutSignal(12_000) });
  const { data } = await r.json();
  if (!r.ok || !data) throw new Error("AniList muet");
  return data;
}

const meta = (m: any): AnimeMeta => ({
  id: m.id, title: m.title ?? {}, genres: m.genres ?? [], tags: m.tags ?? [], studios: (m.studios?.nodes ?? []).map((s: any) => s.name), format: m.format, episodes: m.episodes,
  duration: null, averageScore: m.averageScore, popularity: m.popularity, seasonYear: m.seasonYear, season: null, status: m.status, recommendations: [],
});
/** Plus c'est haut, plus il devrait plaire. */
export const plairait = (g: Gouts, m: any) => scoreCandidate(g.profil, meta(m)).score;

const CLE = "aniscroll.gouts";
const JOUR = 86_400_000;
/** Assez d'animes pour connaitre quelqu'un, en une seule demande. */
const MAX = 50;
/** En dessous, ce serait deviner. */
const MIN = 3;

/** Les plus parlants : les notes les plus eloignees de sa moyenne, ce qu'il a revu ou laisse tomber. */
function parlants(l: ListEntry[]): ListEntry[] {
  const vus = l.filter((e) => ["COMPLETED", "CURRENT", "REPEATING", "DROPPED"].includes(e.status ?? ""));
  const notes = vus.filter((e) => e.score);
  // Jamais de note : avoir fini un anime dit deja qu'il a plu.
  if (notes.length < MIN) return vus.map((e) => (!e.score && e.status === "COMPLETED" ? { ...e, score: 8 } : e)).slice(-MAX);
  const moyenne = notes.reduce((s, e) => s + e.score!, 0) / notes.length;
  const poids = (e: ListEntry) => (e.score ? Math.abs(e.score - moyenne) : 0) + (e.repeat ? 1 : 0) + (e.status === "DROPPED" ? 1 : 0) + ((e.score ?? 0) >= 9 ? 1 : 0);
  return vus.filter((e) => poids(e) > 0).sort((a, b) => poids(b) - poids(a)).slice(0, MAX);
}

/** Il y a sans doute une liste : la page attend les gouts au lieu de changer sous les yeux. */
export function listeProbable(): boolean {
  try {
    return !!localStorage.getItem("aniscroll.home") || Object.keys(getLocalList()).length >= MIN;
  } catch {
    return false;
  }
}

/** `null` : ni compte ni liste, ou trop peu vu. Leve si AniList ne repond pas. */
export async function gouts(compte: Compte): Promise<Gouts | null> {
  const entrees = new Map<number, ListEntry>();
  if (compte?.name && compte.token) for (const e of (await getUserList(compte.name, compte.token)).values()) entrees.set(e.mediaId, e);
  // La liste du site est plus fraiche : l'editeur y ecrit d'abord (useListStatus.ts).
  for (const e of Object.values(getLocalList())) if (e.status) entrees.set(e.mediaId, { mediaId: e.mediaId, status: e.status, score: e.score ?? null, progress: e.progress || 0, repeat: e.repeat || 0, startedAt: null, completedAt: null });
  const liste = [...entrees.values()];
  const vus = new Set(liste.filter((e) => e.status !== "PLANNING").map((e) => e.mediaId));
  const choix = parlants(liste);
  if (choix.length < MIN) return null;
  const qui = compte?.name ?? "";
  try {
    const g = JSON.parse(localStorage.getItem(CLE) || "null");
    if (g?.qui === qui && Date.now() - g.at < JOUR) return { profil: g.profil, vus };
  } catch {}
  const d = await anilist(`{Page(perPage:50){media(type:ANIME,id_in:[${choix.map((e) => e.mediaId).join()}]){id genres tags{name rank isMediaSpoiler}studios(isMain:true){nodes{name}}format episodes averageScore popularity seasonYear status}}}`);
  const profil = buildProfile(choix, new Map(d.Page.media.map((m: any) => [m.id, meta(m)])));
  if (profil.sampleSize < MIN) return null;
  try {
    localStorage.setItem(CLE, JSON.stringify({ qui, at: Date.now(), profil }));
  } catch {}
  return { profil, vus };
}
