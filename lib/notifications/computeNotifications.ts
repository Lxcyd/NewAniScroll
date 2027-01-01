/**
 * Ce que la cloche signale, calcule dans la page depuis la liste de l'appareil et AniList. Les
 * decisions sont dans `regles.ts` ; ici, seulement la collecte. Sur le quota AniList du
 * visiteur (30 a 90 requetes/min par IP) : une requete par quart d'heure, et au plus deux de
 * 50 titres par chargement pour les suites, gardees un jour.
 */
import { ANILIST_ENDPOINT } from "@/lib/anilist/endpoint";
import { getLocalList } from "@/lib/list/localList";
import { timeoutSignal } from "@/lib/net/timeoutSignal";
import { getEpisodeAlerts } from "@/lib/prefs/episodeAlerts";
import { getNotifPrefs } from "@/lib/prefs/notifPrefs";
import { languesDe } from "@/lib/watch/languesCourtes";
import { FIN_JOURS, aVoirVf, enCoursVf, faits, suisVf, veutVf, vfDues, vfNees, vfNeuves, type Donnees, type Entree, type Fiche, type Reglages, type Suite, type Suivi, type SuiviVf } from "./regles";
import { aJour, CHAMPS, CHAMPS_SUITE, lisFiche, lisProchain, lisSuite, type Prochain } from "./anilist";
import { heureDe, lisHeure } from "./heures";
import { grandeAffiche } from "./style";
import type { Notif } from "./types";

const JOUR = 86_400_000;
const lis = (z: "localStorage" | "sessionStorage", k: string) => {
  try {
    return JSON.parse(window[z].getItem(k) || "null");
  } catch {
    return null;
  }
};
const ecris = (z: "localStorage" | "sessionStorage", k: string, v: unknown) => {
  try {
    window[z].setItem(k, JSON.stringify(v));
  } catch {
    /* stockage plein ou refuse : on redemandera */
  }
};

/** `null` = AniList n'a pas repondu : ne rien en conclure. */
async function anilist(query: string, variables: object): Promise<any | null> {
  try {
    const r = await fetch(ANILIST_ENDPOINT, {
      signal: timeoutSignal(15000),
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
    });
    return r.ok ? (await r.json())?.data ?? null : null;
  } catch {
    return null;
  }
}

/* ── Les diffusions ── */
const AIR = "aniscroll:notifCache:v4";
const AIR_MS = 15 * 60_000;
type Air = [number, Fiche, string | null, Prochain | null];
type Diffusions = { l: Air[]; /** L'heure de sortie d'un episode rappele, par anime. */ rappels: Record<number, number | null> };
const AUCUNE: Diffusions = { l: [], rappels: {} };

async function diffusions(enCours: number[], aVoir: number[], suivis: { id: number; ep: number }[]): Promise<Diffusions> {
  if (!enCours.length && !aVoir.length && !suivis.length) return AUCUNE;
  const cle = `${[...enCours].sort((a, b) => a - b)}|${[...aVoir].sort((a, b) => a - b)}|${suivis.map((s) => `${s.id}:${s.ep}`).sort()}`;
  const c = lis("sessionStorage", AIR);
  // Un episode est sorti depuis : on redemande, il a pu etre repousse.
  if (c?.cle === cle && Date.now() - c.a < AIR_MS && !(prochaine(c, c.a) <= Date.now())) return c;
  const d = new Date(Date.now() - (FIN_JOURS + 1) * JOUR);
  const bloc = (nom: string, ids: string, filtre: string) => `${nom}:Page(perPage:50){media(id_in:${ids},type:ANIME,${filtre}){${CHAMPS}}}`;
  const r = await anilist(
    `query($c:[Int],$p:[Int],$t:[Int],$d:FuzzyDateInt){${bloc("a", "$c", "status:RELEASING")} ${bloc("b", "$p", "status:RELEASING,sort:START_DATE_DESC")} ${bloc("f", "$t", "status:FINISHED,endDate_greater:$d")} ${suivis.slice(0, 40).map((s, i) => `r${i}:${heureDe(s.id, s.ep)}`).join(" ")}}`,
    { c: enCours, p: aVoir, t: [...enCours, ...aVoir], d: d.getUTCFullYear() * 10_000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate() },
  );
  if (!r) return AUCUNE;
  const l: Air[] = [...(r.a?.media ?? []), ...(r.b?.media ?? []), ...(r.f?.media ?? [])].map((m: any) => [
    Number(m.id),
    lisFiche(m),
    m.bannerImage ?? null,
    lisProchain(m),
  ]);
  const rappels = Object.fromEntries(suivis.slice(0, 40).map((s, i) => [s.id, lisHeure(r[`r${i}`])]));
  ecris("sessionStorage", AIR, { cle, a: Date.now(), l, rappels });
  return { l, rappels };
}
/** La premiere sortie attendue apres `t` ; Infinity = aucune. */
function prochaine(d: Diffusions, t: number): number {
  return Math.min(Infinity, ...[...d.l.map((x) => x[3]?.[1]), ...Object.values(d.rappels ?? {})].filter((x): x is number => x != null && x > t));
}
/** Quand regarder a nouveau, page ouverte : a la prochaine sortie. */
export let prochaineSortie = Infinity;
/** Les heures que la derniere lecture d'AniList a donnees aux rappels. */
export let heuresRappels: Record<number, number | null> = {};

/* ── Les suites ── */
const SUITES = "aniscroll:ici:suites";
type Range = { a: number; s: Suite | null };

async function suitesDe(ids: number[]): Promise<Map<number, Suite | null>> {
  const vieux: Record<string, Range> = lis("localStorage", SUITES) ?? {};
  const tout: Record<string, Range> = {};
  for (const id of ids) if (vieux[id]) tout[id] = vieux[id];
  const manque = ids.filter((id) => !(tout[id] && Date.now() - tout[id].a < JOUR)).slice(0, 100);
  for (let i = 0; i < manque.length; i += 50) {
    const lot = manque.slice(i, i + 50);
    const r = await anilist(
      `query($ids:[Int]){Page(perPage:50){media(id_in:$ids,type:ANIME){id ${CHAMPS_SUITE}}}}`,
      { ids: lot },
    );
    if (!r) break;
    for (const id of lot) tout[id] = { a: Date.now(), s: null };
    for (const m of r.Page?.media ?? []) {
      if (tout[m.id]) tout[m.id].s = lisSuite(m);
    }
  }
  if (manque.length || Object.keys(vieux).length !== Object.keys(tout).length) ecris("localStorage", SUITES, tout);
  return new Map(ids.map((id) => [id, tout[id]?.s ?? null]));
}

/* ── La VF ── */
const VF = "aniscroll:ici:vf";
/** Les VF arrivees depuis qu'on les guette : nos copies des lecteurs, 48 animes au plus a la fois. */
async function nouvellesVf(entrees: Entree[], r: Reglages, now: number): Promise<Pick<Donnees, "vf" | "vfNees">> {
  if (!veutVf(r)) return {};
  let suivi: SuiviVf = lis("localStorage", VF) ?? {};
  const dus = vfDues(enCoursVf(entrees, r, now), aVoirVf(entrees), suivi, now, 48);
  if (dus.length) {
    const lus = await languesDe(dus.map((id) => ({ id })));
    suivi = suisVf(suivi, new Map([...lus].map(([id, l]) => [id, l.der ?? 0])), now);
    ecris("localStorage", VF, suivi);
  }
  return { vf: vfNeuves(suivi, now), vfNees: vfNees(suivi, now) };
}

/** Le dernier episode vu dans le lecteur, par anime : les vieilles entrees n'ont pas de date. */
function derniersVus(): Map<number, number> {
  const out = new Map<number, number>();
  const p = lis("localStorage", "aniscroll:progress");
  for (const [k, v] of Object.entries((p ?? {}) as Record<string, { updatedAt?: number; time?: number; watched?: number }>)) {
    if (!v?.time && v?.watched === 0) continue; // retire de l'historique (lib/watch/progress)
    const id = Number(k.match(/^\d+/)?.[0]);
    const t = Number(v?.updatedAt);
    if (id && t > (out.get(id) ?? 0)) out.set(id, t);
  }
  return out;
}

export function entreesLocales(): Entree[] {
  const vus = derniersVus();
  return Object.values(getLocalList()).map((e) => ({
    statut: e.status === "REPEATING" ? "CURRENT" : e.status,
    vus: e.progress ?? 0,
    activite: Math.max(e.activityAt ?? 0, vus.get(e.mediaId) ?? 0) || null,
    oeuvre: { id: e.mediaId, titre: { english: e.title?.english, romaji: e.title?.romaji }, affiche: grandeAffiche(e.coverImage), banniere: null },
  }));
}

export async function computeNotifications(entrees = entreesLocales(), maintenant = Date.now()): Promise<Notif[]> {
  const reglages = getNotifPrefs();
  const suivis: Suivi[] = Object.values(getEpisodeAlerts()).map((a) => ({
    ep: a.fromEpisode ?? 1,
    sortLe: null,
    oeuvre: { id: a.mediaId, titre: { english: a.title?.english, romaji: a.title?.romaji }, affiche: grandeAffiche(a.coverImage), banniere: null },
  }));
  const ids = (s: string) => entrees.filter((e) => e.statut === s).map((e) => e.oeuvre.id);
  const enCours = reglages.newEpisode || reglages.complete ? ids("CURRENT") : [];
  const aVoir = reglages.planned || reglages.complete ? ids("PLANNING") : [];
  const finis = entrees.filter((e) => e.statut === "COMPLETED").sort((a, b) => (b.activite ?? 0) - (a.activite ?? 0)).map((e) => e.oeuvre.id);
  const [air, suites, vf] = await Promise.all([
    diffusions(enCours, aVoir, suivis.map((s) => ({ id: s.oeuvre.id, ep: s.ep }))),
    reglages.nextSeason || reglages.announced || reglages.oldSequel ? suitesDe(finis) : new Map<number, Suite | null>(),
    nouvellesVf(entrees, reglages, maintenant),
  ]);
  prochaineSortie = prochaine(air, maintenant);
  heuresRappels = air.rappels;
  for (const s of suivis) s.sortLe = air.rappels[s.oeuvre.id] ?? null;
  const fiches = new Map(air.l.map(([id, f, , p]) => [id, aJour(f, p, maintenant)]));
  const banniere = new Map(air.l.map(([id, , b]) => [id, b]));
  const notes = faits({ entrees, suivis, fiches, suites, ...vf, reglages, maintenant });
  for (const n of notes) if (n.oeuvre && !n.oeuvre.banniere) n.oeuvre = { ...n.oeuvre, banniere: banniere.get(n.oeuvre.id) ?? null };
  return notes;
}

/** Sans banniere chez AniList : la meilleure image large deja dans nos bases. */
export async function trouveBanniere(id: number): Promise<string | null> {
  try {
    const r = await fetch(`/api/v2/profile-banner?anime=${id}`, { signal: timeoutSignal(8000) });
    const b = r.ok ? (await r.json())?.banner : null;
    return b && !b.fallback && /^https:/.test(b.url) ? b.url : null;
  } catch {
    return null;
  }
}
