/**
 * COUVERTURE DES LECTEURS (19/12/2026, demande de Luc) : de quels animes est-on
 * CERTAIN de connaitre tous les lecteurs ? Sert aux affiches grises de l'admin
 * (/api/v2/admin/couverture, components/admin/AffichesGrises).
 *
 *   npx tsx tools/sondes/couverture.mts [--dry] [--json=fichier] [--si-vieux=20]
 *
 * --si-vieux=H : ne refait rien si la ligne a moins de H heures. La veille des
 * lecteurs (veille-lecteurs.yml, toutes les 2 h) l'appelle ainsi : un calcul par
 * jour, sans tache de plus a planifier. ~400 000 lignes lues (19/12/2026).
 *
 * Un anime est COMPLET si chaque lecteur du site a une reponse sure pour chaque
 * episode sorti :
 *   - un verdict de ep_hosts encore valable (meme regle que la page, `fusionne`) ;
 *   - une copie qui tranche (`lisCopies` : ok ou absent, jamais « probable ») ;
 *   - ou une impossibilite prouvee : frembed hors de sa liste, VF d'un titre que
 *     MyDubList ne donne pas double, titre hors de l'index complet d'anizone.
 * Tout le reste manque, correspondance non verifiee comprise.
 *
 * Aucun hote interroge. Les tables sont lues en entier, par tranches de cle
 * primaire (le nombre de lignes est affiche a la fin), et UNE ligne est ecrite.
 */
import { writeFileSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { loadEnv } from "../turso/lib.mjs";

loadEnv();
const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const SORTIE = args.find((a) => a.startsWith("--json="))?.slice(7);

const { getTursoClient } = await import("../../lib/db/turso");
const { lisCopies } = await import("../../lib/db/carteLecteurs");
const { ABSENT_TRUST_S } = await import("../../lib/db/epHosts");
const { DISPO_VERSION } = await import("../../lib/watch/dispo");
const { getFrembedAnilistIds } = await import("../../lib/db/frembedCatalog");
const { getDubbedMalIds } = await import("../../lib/db/dubCatalog");
const SERVERS = (await import("../../lib/servers")).default as any[];
const { apparie, base, norm } = (await import("../../lib/anizone/core.mjs")) as any;

const db = getTursoClient()!;
if (!db) throw new Error("TURSO_DATABASE_URL absent");
const SI_VIEUX = Number(args.find((a) => a.startsWith("--si-vieux="))?.slice(11) || 0);
if (SI_VIEUX) {
  const r = await db.execute("SELECT maj FROM couverture_lecteurs WHERE k = 'tout'").catch(() => null);
  const age = Date.now() / 3.6e6 - Number(r?.rows[0]?.maj || 0) / 3600;
  if (age < SI_VIEUX) {
    console.log(`couverture : calculee il y a ${age.toFixed(1)} h, rien a refaire`);
    process.exit(0);
  }
}
const IDS = SERVERS.map((s) => String(s.id));
const VF = new Set(SERVERS.filter((s) => s.lang === "vf").map((s) => String(s.id)));
const maintenant = Math.floor(Date.now() / 1000);
let lignes = 0;
const tout = async (sql: string, a: any[] = []) => {
  const r = await db.execute({ sql, args: a });
  lignes += r.rows.length;
  return r.rows as any[];
};
/** Une table entiere, par tranches de rowid (les colonnes JSON pesent lourd). */
async function parRowid(table: string, cols: string, pas: number): Promise<any[]> {
  const out: any[] = [];
  for (let d = 0; ; ) {
    const r = await tout(`SELECT rowid AS _r, ${cols} FROM ${table} WHERE rowid > ? ORDER BY rowid LIMIT ${pas}`, [d]);
    out.push(...r);
    if (r.length < pas) return out;
    d = Number(r[r.length - 1]._r);
  }
}
const json = (x: any) => {
  try {
    return JSON.parse(String(x));
  } catch {
    return null;
  }
};
const groupe = <T,>(l: T[], cle: (x: T) => any) => {
  const m = new Map<any, T[]>();
  for (const x of l) (m.get(cle(x)) || m.set(cle(x), []).get(cle(x))!).push(x);
  return m;
};

/* ── Les copies ─────────────────────────────────────────────────────────── */
const animes = await parRowid(
  "anime",
  `id, status, type, json_extract(data, '$.episodes') eps, json_extract(data, '$.nextAiringEpisode.episode') prochain,
   json_extract(data, '$.idMal') mal, json_extract(data, '$.title') t, json_extract(data, '$.synonyms') s,
   json_extract(data, '$.seasonYear') y, json_extract(data, '$.startDate.year') sy, json_extract(data, '$.format') f`,
  2000,
);
const pm = groupe(
  await tout("SELECT ani_id, source, lang, slug, season_dir dir, ep_offset off, note FROM player_map WHERE +status = 'verified'"),
  (x) => Number(x.ani_id),
);
const panneaux = new Map<string, any>();
const languesAs = new Map<string, string[]>();
for (const a of await parRowid("as_panneau", "slug, dossier, langue, anilist_fiche, nb_ep, liens", 200)) {
  panneaux.set(`${a.slug}|${a.dossier}|${a.langue}`, { ...a, liens: json(a.liens) || {} });
  languesAs.set(a.slug, [...(languesAs.get(a.slug) || []), String(a.langue)]);
}
const pages = new Map((await parRowid("va_page", "slug, episodes", 300)).map((v) => [String(v.slug), json(v.episodes) || {}]));
const azMap = new Map((await tout("SELECT ani_id, slug, expires_at FROM anizone_map")).map((x) => [Number(x.ani_id), x]));
const azEps = new Set((await tout("SELECT slug, ep FROM anizone_ep")).map((x) => `${x.slug}|${x.ep}`));
const frembed = await getFrembedAnilistIds();
const doubles = await getDubbedMalIds("french");
if (!frembed.size || !doubles.size) throw new Error("liste frembed ou MyDubList vide : on ne conclut rien");

/** Les verdicts valables d'ep_hosts : `ani` → « ep|lecteur ». */
const verdicts = new Map<number, Set<string>>();
for (let d = -1; ; ) {
  // Une page finit au milieu d'un titre : on reprend CE titre en entier.
  const r = await tout(
    "SELECT ani_id, ep, server, ok, ver, checked_at FROM ep_hosts WHERE ani_id > ? AND sub = 'sub' ORDER BY ani_id LIMIT 20000",
    [d],
  );
  const fin = r.length < 20000;
  const dernier = Number(r[r.length - 1]?.ani_id);
  for (const x of r) {
    const ani = Number(x.ani_id);
    if (!fin && ani === dernier) continue;
    if (Number(x.ok) !== 1 && !(x.ver === DISPO_VERSION && maintenant - Number(x.checked_at) < ABSENT_TRUST_S)) continue;
    (verdicts.get(ani) || verdicts.set(ani, new Set()).get(ani)!).add(`${x.ep}|${x.server}`);
  }
  if (fin) break;
  d = dernier - 1;
}

/** Un titre que l'index complet d'anizone n'a pas (meme appariement que seed.mjs). */
const ligneIndex = (await tout("SELECT br FROM anizone_index WHERE k = 'tout'"))[0];
const index: any[] = ligneIndex ? JSON.parse(brotliDecompressSync(Buffer.from(ligneIndex.br)).toString("utf8")) : [];
const parCle = new Map<string, Set<any>>();
for (const it of index)
  for (const t of [it.main_title, ...Object.values(it.title_list || {})])
    for (const k of [norm(t), base(t)]) if (k) (parCle.get(k) || parCle.set(k, new Set()).get(k)!).add(it);
function horsAnizone(x: any): boolean {
  if (!index.length) return false;
  const title = json(x.t) || {};
  const synonyms = json(x.s) || [];
  const cand = new Set<any>();
  for (const t of [title.romaji, title.english, title.native, ...synonyms])
    for (const k of [norm(t), base(t)]) for (const it of parCle.get(k) || []) cand.add(it);
  return !cand.size || !apparie({ id: x.id, title, synonyms, seasonYear: x.y, startDate: { year: x.sy }, format: x.f, episodes: x.eps, status: x.status }, [...cand]);
}

/* ── Le verdict par anime ───────────────────────────────────────────────── */
const complets: number[] = [];
const manque: Record<string, string> = {};
const parLecteur: Record<string, number> = {};
for (const x of animes) {
  const id = Number(x.id);
  if (x.type != null && x.type !== "ANIME") continue;
  if (x.status === "NOT_YET_RELEASED") {
    complets.push(id); // rien n'est sorti : rien a connaitre
    continue;
  }
  const dernier = x.prochain ? Number(x.prochain) - 1 : Number(x.eps) || 0;
  if (dernier < 1) {
    if (x.prochain) complets.push(id); // l'episode 1 n'est pas sorti
    else manque[id] = "?"; // nombre d'episodes inconnu : la veille ne le sonde pas
    continue;
  }
  const surs = verdicts.get(id);
  const lm = pm.get(id) || [];
  const as = lm.filter((p) => p.source === "animesama").map((p) => ({ p, a: panneaux.get(`${p.slug}|${p.dir}|${p.lang}`) })).filter((z) => z.a);
  const va = lm.filter((p) => p.source === "voiranime" && pages.has(String(p.slug)));
  const langues = lm.filter((p) => p.source === "animesama").flatMap((p) => languesAs.get(p.slug) || []);
  const sansVf = langues.length > 0 && !langues.some((l) => /^vf/i.test(l));
  const jamaisDouble = Number(x.mal) > 0 && !doubles.has(Number(x.mal));
  const az = azMap.get(id);
  const azAbsent = az ? !az.slug && Number(az.expires_at) > maintenant : horsAnizone(x);
  const trous = new Map<string, number>();
  for (let ep = 1; ep <= dernier; ep++) {
    const copies = lisCopies(
      id,
      ep,
      as.map(({ p, a }) => ({ lang: p.lang, off: p.off, note: p.note, dir: p.dir, slug: p.slug, fiche: a.anilist_fiche, nb_ep: a.nb_ep, l: JSON.stringify(a.liens[ep + Number(p.off)] ?? null) })),
      va.map((p) => ({ lang: p.lang, off: p.off, note: p.note, slug: p.slug, l: JSON.stringify(pages.get(String(p.slug))[ep + Number(p.off)] ?? null) })),
      null,
      false,
      sansVf,
      [],
      new Map(),
      !frembed.has(id),
    ).verdicts;
    // Un episode anizone range dit toutes ses pistes : les trois chips ont leur reponse.
    const azSu = azAbsent || (!!az?.slug && azEps.has(`${az.slug}|${ep}`));
    for (const s of IDS) {
      const c = copies.get(s)?.v;
      const su =
        c === "ok" || c === "absent" || surs?.has(`${ep}|${s}`) || (jamaisDouble && VF.has(s)) || (azSu && s.startsWith("anizone"));
      if (!su) trous.set(s, (trous.get(s) || 0) + 1);
    }
  }
  if (!trous.size) complets.push(id);
  else {
    // « 3 » : tous les episodes du lecteur n° 3 ; « 3:2 » : deux episodes.
    manque[id] = [...trous].map(([s, n]) => (n === dernier ? `${IDS.indexOf(s)}` : `${IDS.indexOf(s)}:${n}`)).join(",");
    for (const s of trous.keys()) parLecteur[s] = (parLecteur[s] || 0) + 1;
  }
}

const data = JSON.stringify({ maj: Date.now(), lecteurs: IDS, complets, manque });
console.log(`${complets.length} complets, ${Object.keys(manque).length} gris, ${(data.length / 1024).toFixed(0)} Ko`);
console.log("animes ou il manque au moins une reponse, par lecteur :", parLecteur, "| episodes inconnus :", Object.values(manque).filter((m) => m === "?").length);
console.log(`~${lignes} lignes lues (plus les listes frembed et MyDubList)`);
if (SORTIE) writeFileSync(SORTIE, data);
if (!DRY) {
  await db.execute("CREATE TABLE IF NOT EXISTS couverture_lecteurs (k TEXT PRIMARY KEY, data TEXT NOT NULL, maj INTEGER NOT NULL)");
  await db.execute({ sql: "INSERT OR REPLACE INTO couverture_lecteurs (k, data, maj) VALUES ('tout', ?, ?)", args: [data, maintenant] });
  console.log("ecrit");
}
