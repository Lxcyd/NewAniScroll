import { depose } from "@/lib/db/boite";
import { STATUTS, suivis, type Suivre } from "@/lib/db/suivi";
import { notifsDb } from "@/lib/db/turso-notifs";
import { alerte } from "./alerte";
import { aJour, CHAMPS, CHAMPS_SUITE, lisFiche, lisProchain, lisSuite, type Prochain } from "./anilist";
import { derniersVf } from "@/lib/db/languesAnime";
import { aVoirVf, cleEpisode, enCoursVf, faits, sansRedite, suisVf, veutVf, vfDues, vfNees, vfNeuves, type Donnees, type Entree, type Fiche, type Suite, type SuiviVf } from "./regles";
import type { Oeuvre } from "./types";

/**
 * LES NOTIFICATIONS CALCULEES, SITE FERME (tache GitHub, toutes les 10 min). Les memes regles que la
 * cloche (`faits`) sur le resume depose par la page (lib/db/suivi.ts). Une nouveaute entre dans la
 * boite puis part aux appareils (alerte.ts) ; ce que la page a deja range ne repart pas.
 *
 * AniList : un anime n'est demande qu'une fois pour tout le monde, puis garde (`etat`, cle `fiches`)
 * jusqu'a sa prochaine sortie. Au plus REQUETES par passage : une longue liste neuve se remplit en
 * quelques passages.
 */
const LOT = 50;
const REQUETES = 8;
const PAUSE_MS = 2100; // AniList : 30 requetes par minute
const H = 3_600_000;
const CLE = "fiches";
/** La VF : nos copies des lecteurs (base du cache), 60 animes par passage (regles.vfDues). */
const CLE_VF = "vf";
const VF_LOT = 60;
/** a = quand, f = la fiche, p = la prochaine sortie, o = de quoi dessiner, s = sa suite. */
type Garde = { a: number; f: Fiche; p: Prochain | null; o: Oeuvre; s: Suite | null };
type Gardees = Record<string, Garde>;
type Demande = (ids: number[]) => Promise<any[] | null>;

const demande: Demande = async (ids) => {
  try {
    const r = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: `query($ids:[Int]){Page(perPage:${LOT}){media(id_in:$ids,type:ANIME){${CHAMPS} title{english romaji} coverImage{extraLarge} ${CHAMPS_SUITE}}}}`, variables: { ids } }),
      signal: AbortSignal.timeout(20_000),
    });
    return r.ok ? ((await r.json())?.data?.Page?.media ?? null) : null;
  } catch {
    return null;
  }
};

/** 0 = pas maintenant ; plus grand = plus presse. */
function presse(g: Garde | undefined, now: number): number {
  if (!g) return 2;
  if (g.p && g.p[1] <= now && g.a < g.p[1]) return 3; // un episode vient de sortir
  return now - g.a > (g.f.statut === "RELEASING" ? 6 : 24) * H ? 1 : 0;
}

export async function envoieSuivis(o: { maintenant?: number; anilist?: Demande; vf?: typeof derniersVf; envoie?: NonNullable<Parameters<typeof alerte>[2]>["envoie"]; pause?: number } = {}) {
  const now = o.maintenant ?? Date.now();
  const bilan = { comptes: 0, animes: 0, lus: 0, muets: 0, vf: 0, nouvelles: 0, alertes: 0, echecs: 0 };
  const db = await notifsDb();
  if (!db) throw new Error("base absente");
  const tous = await suivis();
  bilan.comptes = tous.length;
  if (!tous.length) return bilan;

  const ids = [...new Set(tous.flatMap(({ s }) => Object.keys(s.liste)))];
  bilan.animes = ids.length;
  const lu = (await db.execute({ sql: "SELECT v FROM etat WHERE k = ?", args: [CLE] })).rows[0];
  const avant: Gardees = lu ? JSON.parse(String(lu.v)) : {};
  const g: Gardees = Object.fromEntries(ids.filter((id) => avant[id]).map((id) => [id, avant[id]]));
  const aLire = ids.map((id) => ({ id, u: presse(g[id], now), a: g[id]?.a ?? 0 })).filter((x) => x.u).sort((x, y) => y.u - x.u || x.a - y.a).slice(0, LOT * REQUETES);
  for (let i = 0; i < aLire.length; i += LOT) {
    if (i) await new Promise((ok) => setTimeout(ok, o.pause ?? PAUSE_MS));
    const lot = aLire.slice(i, i + LOT).map((x) => Number(x.id));
    const r = await (o.anilist ?? demande)(lot);
    if (!r) {
      bilan.muets++;
      break;
    }
    const vus = new Set<number>();
    for (const m of r) {
      const vieux = g[m.id];
      vus.add(m.id);
      const f = lisFiche(m);
      const p = lisProchain(m);
      /* Le dernier d'une saison : plus de prochain episode, et encore « en cours » quelque temps.
         On sait par la lecture d'avant qu'il est sorti. Un autre sans date est en pause. */
      if (f.statut === "RELEASING" && f.sortis == null && vieux) f.sortis = vieux.p?.[0] === f.episodes ? aJour(vieux.f, vieux.p, now).sortis : vieux.f.sortis;
      g[m.id] = { a: now, f, p, o: { id: m.id, titre: { english: m.title?.english, romaji: m.title?.romaji }, affiche: m.coverImage?.extraLarge ?? null, banniere: m.bannerImage ?? null }, s: lisSuite(m) };
    }
    // Retire d'AniList : ne pas le redemander a chaque passage.
    for (const id of lot) if (!vus.has(id)) g[id] = { a: now, f: { statut: null, episodes: null, sortis: null, debut: null }, p: null, o: { id, titre: {} }, s: null };
    bilan.lus += lot.length;
  }
  if (bilan.lus || Object.keys(g).length !== Object.keys(avant).length)
    await db.execute({ sql: "INSERT INTO etat (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", args: [CLE, JSON.stringify(g)] });

  let vf: Pick<Donnees, "vf" | "vfNees"> = {};
  try {
    const x = await litVf(db, tous, now, o.vf ?? derniersVf);
    bilan.vf = x.lus;
    vf = x.vf;
  } catch (e: any) {
    console.error("vf :", e?.code ?? e?.name ?? "erreur"); // les autres alertes partent quand meme
  }

  for (const { userId, s } of tous) {
    try {
      const r = await unCompte(userId, s, g, vf, now, o.envoie);
      bilan.nouvelles += r.nouvelles;
      bilan.alertes += r.alertes;
    } catch (e: any) {
      bilan.echecs++; // un compte en panne n'arrete pas les autres
      console.error("suivi :", e?.code ?? e?.name ?? "erreur");
    }
  }
  return bilan;
}

const entreesDe = (s: Suivre, g?: Gardees): Entree[] =>
  Object.entries(s.liste).map(([id, [st, vus, t]]) => ({ statut: STATUTS[st] ?? null, vus, activite: t ? t * 1000 : null, oeuvre: g?.[id]?.o ?? { id: Number(id), titre: {} } }));

/** Les episodes VF arrives depuis peu. Ne lit rien si personne ne demande la VF. */
async function litVf(db: NonNullable<Awaited<ReturnType<typeof notifsDb>>>, tous: { s: Suivre }[], now: number, lis: typeof derniersVf) {
  const vf = tous.filter(({ s }) => veutVf(s.reglages));
  const enCours = vf.flatMap(({ s }) => enCoursVf(entreesDe(s), s.reglages, now));
  const aVoir = vf.flatMap(({ s }) => aVoirVf(entreesDe(s)));
  if (!enCours.length && !aVoir.length) return { lus: 0, vf: {} };
  const garde = (await db.execute({ sql: "SELECT v FROM etat WHERE k = ?", args: [CLE_VF] })).rows[0];
  let suivi: SuiviVf = garde ? JSON.parse(String(garde.v)) : {};
  const dus = vfDues(enCours, aVoir, suivi, now, VF_LOT);
  if (dus.length) {
    const lus = await lis(dus);
    if (lus.size) {
      suivi = suisVf(suivi, lus, now);
      await db.execute({ sql: "INSERT INTO etat (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", args: [CLE_VF, JSON.stringify(suivi)] });
    }
  }
  return { lus: dus.length, vf: { vf: vfNeuves(suivi, now), vfNees: vfNees(suivi, now) } };
}

async function unCompte(userId: string, s: Suivre, g: Gardees, vf: Pick<Donnees, "vf" | "vfNees">, now: number, envoie: any) {
  const db = (await notifsDb())!;
  const entrees = entreesDe(s, g);
  const suites = new Map<number, Suite | null>();
  const fiches = new Map<number, Fiche>();
  for (const id of Object.keys(s.liste)) {
    if (!g[id]) continue;
    const { a, f, p } = g[id];
    // L'heure est passee mais AniList n'a pas confirme (muet) : au prochain passage.
    fiches.set(Number(id), p && a < p[1] ? f : aJour(f, p, now));
    suites.set(Number(id), g[id].s);
  }
  const notes = faits({ entrees, suivis: [], fiches, suites, ...vf, reglages: s.reglages, maintenant: now }).filter((n) => n.oeuvre?.titre.english || n.oeuvre?.titre.romaji);
  if (!notes.length) return { nouvelles: 0, alertes: 0 };
  const cles = [...new Set(notes.flatMap((n) => (n.genre === "episode" ? [n.cle, cleEpisode(n.oeuvre!.id, n.ep!)] : [n.cle])))];
  const connues = new Set<string>();
  for (let i = 0; i < cles.length; i += 200) {
    const lot = cles.slice(i, i + 200);
    for (const x of (await db.execute({ sql: `SELECT cle FROM boite WHERE user_id = ? AND cle IN (${lot.map(() => "?").join(",")})`, args: [userId, ...lot] })).rows) connues.add(String(x.cle));
  }
  const neuves = sansRedite(notes, connues).filter((n) => !connues.has(n.cle));
  for (const n of neuves) await depose(userId, n, { siAbsente: true });
  return { nouvelles: neuves.length, alertes: await alerte(userId, neuves.map((n) => n.cle), { suivi: s, maintenant: now, envoie }) };
}
