/**
 * EN LOCAL SEULEMENT (next dev) : les generiques du detecteur OP/ED v2 lus
 * directement dans ses resultats, tools/opening-detector-v2/out/catalogue/<mal>.jsonl,
 * au lieu de la table oped_host_skips (remplie par .github/workflows/oped-base.yml).
 *
 * Rend des lignes au format de SEASON_SKIPS_SQL, pour passer par la meme
 * conversion (seasonSkipsFromRows) que la base. Bornes ecrites comme
 * l'importeur (tools/oped/import-oped-host-skips.mjs) : horloge du FICHIER,
 * soit borne + clock_offset. Le fichier est en ajout seul : la derniere ligne
 * d'un episode fait foi.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

type Iv = { start?: number; end?: number; serve?: boolean } | null | undefined;

const keep = (h: Iv) =>
  h && typeof h.start === "number" && typeof h.end === "number" && h.end > h.start && h.serve !== false
    ? h
    : null;

export async function localSeasonSkipRows(
  malId: number,
  lang: string,
  host: string,
): Promise<Record<string, unknown>[] | null> {
  const file = path.join(process.cwd(), "tools", "opening-detector-v2", "out", "catalogue", `${malId}.jsonl`);
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch {
    return null; // anime pas encore traite
  }
  const last = new Map<number, any>();
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const d = JSON.parse(line);
      if (d.lang === lang && d.per_host?.[host]) last.set(Number(d.episode), d.per_host[host]);
    } catch {
      /* ligne en cours d'ecriture */
    }
  }
  const rows: Record<string, unknown>[] = [];
  for (const [episode, hd] of last) {
    const op = keep(hd.op);
    const ed = keep(hd.ed);
    if (!op && !ed) continue;
    const co = typeof hd.clock_offset === "number" ? hd.clock_offset : null;
    const pts = (t: number | undefined) => (t == null ? null : t + (co ?? 0));
    rows.push({
      episode,
      op_start: op ? pts(op.start) : null,
      op_end: op ? pts(op.end) : null,
      ed_start: ed ? pts(ed.start) : null,
      ed_end: ed ? pts(ed.end) : null,
      duration: hd.duration ?? null,
      clock_offset: co,
    });
  }
  return rows;
}
