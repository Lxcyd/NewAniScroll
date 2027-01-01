import type { AnimePlaylist } from "@/lib/playlists";
import { tire, type Curseur, type TriAnilist } from "@/lib/playlists/suite";
import { getTursoClient } from "./turso";

/**
 * LES CLASSEMENTS DES PLAYLISTS, calcules chaque nuit par tools/playlists/rangs.ts : une ligne par playlist et par ordre, lue
 * par sa cle. `data` est un `Curseur` : les animes qui attendent d'etre montres, et ou reprendre chez AniList ensuite.
 * Rien, ou trop vieux (la tache de nuit est morte) : la page demande a AniList, comme avant.
 */
const TROP_VIEUX_MS = 10 * 86_400_000;
type Rangs = Partial<Record<TriAnilist, Curseur>>;

async function lis(cle: string, tri?: TriAnilist): Promise<Rangs | null> {
  const db = getTursoClient();
  if (!db) return null;
  try {
    const r = await db.execute(
      tri
        ? { sql: "SELECT tri, maj, data FROM playlist_rangs WHERE cle = ? AND tri = ?", args: [cle, tri] }
        : { sql: "SELECT tri, maj, data FROM playlist_rangs WHERE cle = ?", args: [cle] },
    );
    return Object.fromEntries(r.rows.filter((x) => Date.now() - Number(x.maj) < TROP_VIEUX_MS).map((x) => [x.tri, JSON.parse(String(x.data))]));
  } catch (e: any) {
    console.warn("[playlist-rangs]", cle, e?.message);
    return null;
  }
}
export const rangDe = async (cle: string, tri: TriAnilist): Promise<Curseur | null> => (await lis(cle, tri))?.[tri] ?? null;

/** Ce que la page emporte. Un anime n'y est ecrit qu'une fois ; `[id, annee]` : son annee differe dans cet ordre. */
export type RangsPage = { autres: AnimePlaylist[]; tris: Partial<Record<TriAnilist, { l: (number | [number, number | null])[]; fini: boolean }>> };
/** `animes` : notre selection, rendue avec les notes et les statuts de la nuit. `null` : la base n'a pas repondu. */
export async function pourLaPage(cle: string, animes: AnimePlaylist[]): Promise<{ animes: AnimePlaylist[]; rangs: RangsPage } | null> {
  const r = await lis(cle);
  if (!r) return null;
  const frais = new Map<number, AnimePlaylist>();
  const ici = new Map(animes.map((a) => [a.id, a]));
  const rangs: RangsPage = { autres: [], tris: {} };
  for (const [tri, c] of Object.entries(r) as [TriAnilist, Curseur][]) {
    for (const { a } of c.reste) if (!frais.has(a.id)) frais.set(a.id, a);
    if (tri === "toi") {
      rangs.tris.toi = { l: [], fini: c.fini && !c.reste.length };
      continue;
    }
    const x = tire(c);
    if (!x.l.length) continue;
    const l = x.l.map((a) => {
      const connu = ici.get(a.id);
      if (!connu) {
        ici.set(a.id, a);
        rangs.autres.push(a);
      }
      return connu && connu.annee !== a.annee ? ([a.id, a.annee] as [number, number | null]) : a.id;
    });
    rangs.tris[tri] = { l, fini: x.c.fini && !x.c.reste.length };
  }
  return {
    rangs,
    animes: animes.map((a) => {
      const f = frais.get(a.id);
      return f ? { ...a, note: f.note, pop: f.pop, eps: f.eps, status: f.status } : a;
    }),
  };
}
