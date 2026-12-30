/** Les langues de plusieurs animes, sans rien du lecteur : la cloche est sur toutes les pages, et
 *  ./useLangues lui amenait tout le code de lecture. */
export type LanguesCourtes = { vf: boolean; vo: boolean | null; der: number | null };
const courtes = new Map<number, LanguesCourtes>();
/** Plusieurs animes d'un coup (16 par demande) ; absent : inconnu. L'ordre est fixe : la meme
    recherche retombe sur la meme reponse gardee au bord. */
export async function languesDe(l: { id: number; mal?: number | null }[]): Promise<Map<number, LanguesCourtes>> {
  const manque = l.filter((x) => !courtes.has(x.id)).sort((a, b) => a.id - b.id);
  for (let i = 0; i < manque.length; i += 16) {
    const ids = manque.slice(i, i + 16).map((x) => (x.mal ? `${x.id}.${x.mal}` : x.id)).join(",");
    const j = await fetch(`/api/v2/langues?ids=${ids}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    for (const [id, x] of Object.entries<any>(j ?? {})) if (typeof x?.vf === "boolean") courtes.set(Number(id), x);
  }
  return new Map(l.flatMap((x) => (courtes.has(x.id) ? [[x.id, courtes.get(x.id)!] as const] : [])));
}
